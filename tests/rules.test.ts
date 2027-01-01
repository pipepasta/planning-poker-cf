import { parse } from "valibot";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import type { Card, DeckId } from "../src/shared/deck.ts";
import { ALL_CARDS, DECK_IDS } from "../src/shared/deck.ts";
import { LIMITS } from "../src/shared/limits.ts";
import type { RoomCommand } from "../src/shared/protocol.ts";
import { SeatId } from "../src/shared/protocol.ts";
import { METRIC_IDS, metricsFor } from "../src/shared/results.ts";
import type { Outcome, RoomState } from "../src/worker/rules.ts";
import {
	apply,
	createRoom,
	join,
	nextDeadline,
	SeatKey,
	settle,
	view,
} from "../src/worker/rules.ts";

const key = (name: string) => parse(SeatKey, `key-${name}`);
const ann = key("ann");
const bob = key("bob");
const cat = key("cat");

const accepted = (outcome: Outcome): RoomState => {
	if (!outcome.ok) {
		throw new Error(`Refused: ${outcome.reason}`);
	}
	return outcome.state;
};

/** A room driven the way the Durable Object drives it: every event is followed by settle. */
class TestRoom {
	now = 1_000_000;
	online = new Set<SeatKey>();
	state: RoomState | null = createRoom(this.now);

	get room(): RoomState {
		if (!this.state) {
			throw new Error("The room was deleted");
		}
		return this.state;
	}
	join(...keys: Array<SeatKey>) {
		for (const who of keys) {
			this.online.add(who);
			this.state = accepted(
				join(this.room, who, { id: parse(SeatId, `id-${who}`), name: who.slice(4) }, this.now),
			);
			this.settle();
		}
	}
	drop(...keys: Array<SeatKey>) {
		for (const who of keys) {
			this.online.delete(who);
		}
		this.settle();
	}
	send(who: SeatKey, command: RoomCommand) {
		this.state = accepted(apply(this.room, who, command, this.now));
		this.settle();
	}
	vote(who: SeatKey, card: Card) {
		this.send(who, { t: "vote", round: this.room.round.number, card });
	}
	wait(ms: number) {
		this.now += ms;
		this.settle();
	}
	settle() {
		this.state = settle(this.room, this.online, this.now);
	}
	get revealed() {
		return this.room.round.revealedAt !== null;
	}
}

let t: TestRoom;
beforeEach(() => {
	t = new TestRoom();
});

describe("joining", () => {
	it("gives a returning person the same seat and vote, with their new name", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		t.drop(ann);
		t.state = accepted(join(t.room, ann, { id: parse(SeatId, "other"), name: "Anna" }, t.now));
		expect(t.room.seats.get(ann)).toMatchObject({ id: "id-key-ann", name: "Anna" });
		expect(t.room.round.votes.get(ann)).toBe("5");
	});

	it("refuses a new person when the room is full, but lets a member back in", () => {
		const everyone = Array.from({ length: LIMITS.seats }, (_, i) => key(`p${i}`));
		t.join(...everyone);
		const who = { id: parse(SeatId, "late"), name: "late" };
		expect(join(t.room, key("late"), who, t.now)).toEqual({ ok: false, reason: "room_full" });
		expect(join(t.room, key("p0"), who, t.now).ok).toBe(true);
	});
});

describe("revealing", () => {
	it("happens by itself once everyone has voted", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		expect(t.revealed).toBe(false);
		t.vote(bob, "skip");
		expect(t.revealed).toBe(true);
	});

	it("does not happen by itself for one person, but the button works", () => {
		t.join(ann);
		t.vote(ann, "5");
		expect(t.revealed).toBe(false);
		t.send(ann, { t: "reveal", round: 1 });
		expect(t.revealed).toBe(true);
	});

	it("leaves people who have not voted without a vote", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		t.send(bob, { t: "reveal", round: 1 });
		expect(t.room.round.votes).toEqual(new Map([[ann, "5"]]));
	});

	it("waits 15 seconds for someone who lost their connection", () => {
		t.join(ann, bob, cat);
		t.vote(ann, "5");
		t.vote(bob, "5");
		t.drop(cat);
		expect(nextDeadline(t.room, t.now)).toBe(t.now + 15_000);
		t.wait(14_999);
		expect(t.revealed).toBe(false);
		t.wait(1);
		expect(t.revealed).toBe(true);
	});

	it("happens when the last person without a vote leaves", () => {
		t.join(ann, bob, cat);
		t.vote(ann, "5");
		t.vote(bob, "5");
		t.send(cat, { t: "leave" });
		expect(t.revealed).toBe(true);
	});

	it("does not happen while nobody is there to see it", () => {
		t.join(ann, bob, cat);
		t.vote(ann, "5");
		t.vote(bob, "5");
		t.drop(ann, bob, cat);
		t.wait(60_000);
		expect(t.revealed).toBe(false);
	});

	it("lets people change their vote afterwards", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		t.vote(bob, "8");
		t.vote(bob, "5");
		expect(t.revealed).toBe(true);
		expect(t.room.round.votes.get(bob)).toBe("5");
	});
});

describe("rounds", () => {
	it("start empty, with the timer running from zero", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		t.send(ann, { t: "timer", action: "pause" });
		t.now += 5000;
		t.send(ann, { t: "nextRound", round: 1 });
		expect(t.room.round).toEqual({ number: 2, votes: new Map(), revealedAt: null });
		expect(t.room.timer).toEqual({ runningSince: t.now, accumulatedMs: 0 });
	});

	it("ignore commands meant for another round", () => {
		t.join(ann, bob);
		t.send(ann, { t: "nextRound", round: 1 });
		const before = t.room;
		t.send(bob, { t: "nextRound", round: 1 });
		t.send(bob, { t: "vote", round: 1, card: "5" });
		t.send(bob, { t: "reveal", round: 1 });
		t.send(bob, { t: "setDeck", round: 1, deck: "tshirt" });
		expect(t.room).toBe(before);
	});

	it("refuse a card from another deck", () => {
		t.join(ann);
		expect(apply(t.room, ann, { t: "vote", round: 1, card: "XL" }, t.now)).toEqual({
			ok: false,
			reason: "invalid_card",
		});
	});

	it("start over when the deck changes, and replace a result the deck cannot show", () => {
		t.join(ann, bob);
		t.send(ann, { t: "setMetric", metric: "average" });
		t.vote(ann, "5");
		t.send(bob, { t: "setDeck", round: 1, deck: "tshirt" });
		expect(t.room).toMatchObject({ deck: "tshirt", metric: "scrum" });
		expect(t.room.round).toEqual({ number: 2, votes: new Map(), revealedAt: null });
		const before = t.room;
		t.send(bob, { t: "setMetric", metric: "average" });
		expect(t.room).toBe(before);
	});

	it("keep the votes when only the result changes", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		t.send(bob, { t: "setMetric", metric: "mode" });
		expect(t.room.metric).toBe("mode");
		expect(t.room.round.votes.get(ann)).toBe("5");
	});
});

it("pauses and resumes the timer without losing time", () => {
	t.join(ann);
	const startedAt = t.now;
	t.now += 3000;
	t.send(ann, { t: "timer", action: "pause" });
	t.now += 60_000;
	t.send(ann, { t: "timer", action: "pause" });
	expect(t.room.timer).toEqual({ runningSince: null, accumulatedMs: t.now - 60_000 - startedAt });
	t.send(ann, { t: "timer", action: "resume" });
	const { timer } = t.room;
	t.now += 1000;
	t.send(ann, { t: "timer", action: "resume" });
	expect(t.room.timer).toBe(timer);
	t.send(ann, { t: "timer", action: "reset" });
	expect(t.room.timer).toEqual({ runningSince: t.now, accumulatedMs: 0 });
});

describe("leaving", () => {
	it("frees the seat of someone away for 10 minutes", () => {
		t.join(ann, bob);
		t.drop(bob);
		t.wait(599_999);
		expect(t.room.seats.has(bob)).toBe(true);
		t.wait(1);
		expect(t.room.seats.has(bob)).toBe(false);
	});

	it("keeps the seat of someone who voted until the round ends", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		t.vote(bob, "8");
		t.drop(bob);
		t.wait(3_600_000);
		expect(t.room.round.votes.get(bob)).toBe("8");
		t.send(ann, { t: "nextRound", round: 1 });
		expect(t.room.seats.has(bob)).toBe(false);
	});

	it("deletes the room 8 hours after the last person is gone", () => {
		t.join(ann);
		t.drop(ann);
		t.wait(28_799_999);
		expect(t.state).not.toBeNull();
		t.wait(1);
		expect(t.state).toBeNull();
	});

	it("keeps the room when someone returns in time", () => {
		t.join(ann);
		t.drop(ann);
		t.wait(28_000_000);
		t.join(bob);
		t.wait(28_000_000);
		expect(t.state).not.toBeNull();
	});
});

describe("view", () => {
	it("shows only the recipient's own card until the reveal", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		const cardSeenBy = (who: SeatKey) =>
			view(t.room, who)?.seats.find(({ name }) => name === "ann");
		expect(cardSeenBy(bob)).toEqual({ id: "id-key-ann", name: "ann", away: false, voted: true });
		expect(cardSeenBy(ann)).toMatchObject({ card: "5" });
		t.vote(bob, "8");
		expect(cardSeenBy(bob)).toMatchObject({ card: "5" });
	});

	it("lists people in the order they joined", () => {
		t.join(bob);
		t.now += 1;
		t.join(ann);
		expect(view(t.room, ann)?.seats.map(({ name }) => name)).toEqual(["bob", "ann"]);
	});

	it("is null for someone without a seat", () => {
		expect(view(t.room, ann)).toBeNull();
	});
});

const mulberry32 = (seed: number) => () => {
	seed = (seed + 0x6d_2b_79_f5) | 0;
	let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
	return ((x ^ (x >>> 14)) >>> 0) / 4_294_967_296;
};
const must = (condition: boolean, rule: string) => {
	if (!condition) {
		throw new Error(rule);
	}
};

const checkRules = ({ room, online, now }: TestRoom) => {
	must(settle(room, online, now) === room, "settling twice changes nothing");
	const deadline = nextDeadline(room, now);
	if (deadline === null) {
		must(online.size > 0, "an empty room always has a deadline");
	} else {
		must(deadline > now, "a deadline is in the future");
		must(settle(room, online, deadline - 1) === room, "nothing changes before the deadline");
		must(settle(room, online, deadline) !== room, "something changes at the deadline");
	}
	for (const voter of room.round.votes.keys()) {
		must(room.seats.has(voter), "every vote has a seat");
	}
	must(metricsFor(room.deck).includes(room.metric), "the deck can show the result");
	for (const me of room.seats.keys()) {
		const snapshot = view(room, me);
		must(!JSON.stringify(snapshot).includes('"key-'), "keys stay secret");
		for (const seat of snapshot?.seats ?? []) {
			const mayShow = snapshot?.round.revealed === true || seat.id === snapshot?.me;
			must(mayShow || !("card" in seat), "cards stay hidden until the reveal");
		}
	}
};

describe("any sequence of events", () => {
	it.each([1, 22, 333, 4444])("keeps the rules, seed %i", (seed) => {
		const random = mulberry32(seed);
		const pick = <T>(items: ReadonlyArray<T>): T => {
			const item = items[Math.floor(random() * items.length)];
			if (item === undefined) {
				throw new Error("Nothing to pick from");
			}
			return item;
		};
		const seen = { autoReveal: 0, revealByAlarm: 0, deleted: 0 };
		for (let game = 0; game < 400; game++) {
			const room = new TestRoom();
			room.join(ann);
			const people = [ann, bob, cat, key("dan"), key("eve")].slice(0, 1 + Math.floor(random() * 5));
			const calm = random() < 0.5;
			for (let step = 0; step < 60; step++) {
				const who = pick(people);
				const wasRevealed = room.revealed;
				const dice = random();
				const deadline = nextDeadline(room.room, room.now);
				let command: RoomCommand | undefined;
				if (dice < 0.15) {
					room.join(who);
				} else if (dice < 0.3) {
					room.drop(who);
				} else if (dice < 0.45 && deadline !== null) {
					room.wait(deadline - room.now);
				} else if (room.online.has(who)) {
					room.now += Math.floor(random() * (random() < 0.8 ? 3000 : 20_000));
					const round = Math.max(1, room.room.round.number - (random() < 0.15 ? 1 : 0));
					const deck: DeckId = pick(DECK_IDS);
					const vote = { t: "vote", round, card: pick(ALL_CARDS) } as const;
					command =
						calm && random() < 0.9
							? vote
							: pick<RoomCommand>([
									vote,
									{ t: "reveal", round },
									{ t: "nextRound", round },
									{ t: "setDeck", round, deck },
									{ t: "setMetric", metric: pick(METRIC_IDS) },
									{ t: "timer", action: pick(["pause", "resume", "reset"]) },
									{ t: "rename", name: pick(["x", "y"]) },
									{ t: "leave" },
								]);
					const outcome = apply(room.room, who, command, room.now);
					if (outcome.ok) {
						room.state = outcome.state;
					}
					if (command.t === "leave") {
						room.online.delete(who);
					}
					room.settle();
				}
				if (room.state === null) {
					must(room.online.size === 0, "only an empty room is deleted");
					seen.deleted++;
					break;
				}
				if (!wasRevealed && room.revealed && command?.t !== "reveal") {
					seen[dice >= 0.3 && dice < 0.45 && !command ? "revealByAlarm" : "autoReveal"]++;
				}
				checkRules(room);
			}
		}
		// Guards the test itself: the rare paths must really be exercised.
		expect(seen.autoReveal).toBeGreaterThan(20);
		expect(seen.revealByAlarm).toBeGreaterThan(0);
		expect(seen.deleted).toBeGreaterThan(20);
	});
});
