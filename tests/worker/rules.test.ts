import { parse } from "valibot";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { LIMITS } from "../../src/shared/limits.ts";
import { SeatId } from "../../src/shared/protocol.ts";
import type { SeatKey } from "../../src/worker/rules.ts";
import { apply, join, nextDeadline, view } from "../../src/worker/rules.ts";
import { accepted, ann, bob, cat, key, TestRoom } from "./test-room.ts";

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

	it("waits for someone who took back their vote", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		t.vote(ann, null);
		expect(t.room.round.votes.has(ann)).toBe(false);
		t.vote(bob, "8");
		expect(t.revealed).toBe(false);
		t.vote(ann, "3");
		expect(t.revealed).toBe(true);
	});

	it("keeps a vote that someone tries to take back afterwards", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		t.vote(bob, "8");
		const before = t.room;
		t.vote(ann, null);
		expect(t.room).toBe(before);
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

const spectate = (who: SeatKey, spectating = true) =>
	t.send(who, { t: "setSpectating", spectating });

describe("spectating", () => {
	it("does not hold up the reveal", () => {
		t.join(ann, bob, cat);
		spectate(cat);
		t.vote(ann, "5");
		expect(t.revealed).toBe(false);
		t.vote(bob, "8");
		expect(t.revealed).toBe(true);
	});

	it("reveals when the last person without a vote starts spectating", () => {
		t.join(ann, bob, cat);
		t.vote(ann, "5");
		t.vote(bob, "8");
		spectate(cat);
		expect(t.revealed).toBe(true);
	});

	it("does not reveal the only vote by itself", () => {
		t.join(ann, bob);
		spectate(bob);
		t.vote(ann, "5");
		expect(t.revealed).toBe(false);
		t.send(bob, { t: "reveal", round: 1 });
		expect(t.revealed).toBe(true);
	});

	it("takes back the vote and accepts none until the person votes again", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		spectate(ann);
		t.vote(ann, "8");
		expect(t.room.round.votes.has(ann)).toBe(false);
		spectate(ann, false);
		t.vote(ann, "8");
		expect(t.room.round.votes.get(ann)).toBe("8");
	});

	it("keeps the vote when the role does not change", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		const before = t.room;
		spectate(ann, false);
		expect(t.room).toBe(before);
	});

	it("is decided by the seat when a person returns", () => {
		t.join(ann, bob);
		t.vote(ann, "5");
		const who = { id: parse(SeatId, "other"), name: "ann", spectating: true };
		t.state = accepted(join(t.room, ann, who, t.now));
		expect(view(t.room, ann)?.seats[0]).toMatchObject({ spectating: false, card: "5" });
	});

	it("counts a stored seat without a role as a voter", () => {
		t.join(ann, bob);
		expect(t.room.seats.get(ann)?.spectating).toBeUndefined();
		expect(view(t.room, ann)?.seats[0]?.spectating).toBe(false);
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
		expect(cardSeenBy(bob)).toEqual({
			id: "id-key-ann",
			name: "ann",
			away: false,
			spectating: false,
			voted: true,
		});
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
