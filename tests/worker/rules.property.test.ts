import type { Arbitrary } from "fast-check";
import {
	array,
	assert,
	constant,
	constantFrom,
	nat,
	oneof,
	property,
	record,
	sample,
} from "fast-check";
import { expect, it } from "vite-plus/test";
import { ALL_CARDS, canPlay, DECK_IDS, SKIP } from "../../src/shared/deck.ts";
import { LIMITS } from "../../src/shared/limits.ts";
import type { RoomCommand } from "../../src/shared/protocol.ts";
import { METRIC_IDS, metricsFor } from "../../src/shared/results.ts";
import type { RoomState, SeatKey } from "../../src/worker/rules.ts";
import { nextDeadline, settle, view } from "../../src/worker/rules.ts";
import { ann, bob, cat, TestRoom } from "./test-room.ts";

type Event =
	| { readonly type: "join" | "drop"; readonly who: SeatKey }
	| { readonly type: "alarm" }
	| { readonly type: "wait"; readonly ms: number }
	| {
			readonly type: "send";
			readonly who: SeatKey;
			readonly isLate: boolean;
			readonly command: Build;
	  };

type Build = (round: number) => RoomCommand;

const who = constantFrom(ann, bob, cat);
const fixed = (command: RoomCommand) => constant<Build>(() => command);
const forRound = (t: "reveal" | "nextRound") => constant<Build>((round) => ({ t, round }));

const command: Arbitrary<Build> = oneof(
	{
		weight: 6,
		arbitrary: constantFrom(...ALL_CARDS, null).map((card): Build => (round) => ({
			t: "vote",
			round,
			card,
		})),
	},
	{ weight: 1, arbitrary: forRound("reveal") },
	{ weight: 1, arbitrary: forRound("nextRound") },
	{
		weight: 1,
		arbitrary: constantFrom(...DECK_IDS).map((deck): Build => (round) => ({
			t: "setDeck",
			round,
			deck,
		})),
	},
	{
		weight: 1,
		arbitrary: constantFrom(...METRIC_IDS).map((metric): Build => () => ({
			t: "setMetric",
			metric,
		})),
	},
	{
		weight: 1,
		arbitrary: constantFrom("pause" as const, "resume" as const, "reset" as const).map(
			(action): Build =>
				() => ({ t: "timer", action }),
		),
	},
	{ weight: 1, arbitrary: fixed({ t: "rename", name: "x" }) },
	{
		weight: 1,
		arbitrary: constantFrom(true, false).map((spectating): Build => () => ({
			t: "setSpectating",
			spectating,
		})),
	},
	{ weight: 1, arbitrary: fixed({ t: "leave" }) },
);

const event: Arbitrary<Event> = oneof(
	{ weight: 3, arbitrary: record({ type: constant("join" as const), who }) },
	{ weight: 2, arbitrary: record({ type: constant("drop" as const), who }) },
	{ weight: 3, arbitrary: record({ type: constant("alarm" as const) }) },
	{
		weight: 2,
		arbitrary: record({ type: constant("wait" as const), ms: nat({ max: 20_000 }) }),
	},
	{
		weight: 10,
		arbitrary: record({
			type: constant("send" as const),
			who,
			isLate: nat(9).map((n) => n === 9),
			command,
		}),
	},
);
const events = array(event, { maxLength: 60, size: "max" });

/** Returns false when the event could not happen, such as a message from someone offline. */
const play = (room: TestRoom, next: Event): boolean => {
	switch (next.type) {
		case "join":
			room.join(next.who);
			return true;
		case "drop":
			room.drop(next.who);
			return true;
		case "wait":
			room.wait(next.ms);
			return true;
		case "alarm": {
			const deadline = nextDeadline(room.room, room.now);
			room.wait(deadline === null ? 0 : deadline - room.now);
			return deadline !== null;
		}
		case "send": {
			const { number } = room.room.round;
			const sent = next.command(next.isLate ? Math.max(1, number - 1) : number);
			if (
				!room.online.has(next.who) ||
				(sent.t === "vote" && sent.card !== null && !canPlay(room.room.deck, sent.card))
			) {
				return false;
			}
			const before = room.room;
			room.send(next.who, sent);
			if ("round" in sent && sent.round !== number) {
				expect(room.state, "a late command changes nothing").toBe(before);
			}
			if (sent.t === "leave") {
				room.drop(next.who);
			}
			return true;
		}
	}
};

const withOtherVotesHidden = (state: RoomState, me: SeatKey): RoomState => ({
	...state,
	round: {
		...state.round,
		votes: new Map(
			[...state.round.votes].map(([voter, card]) => [voter, voter === me ? card : SKIP]),
		),
	},
});

const expectRulesToHold = ({ room, online, now }: TestRoom) => {
	expect(settle(room, online, now), "settling twice changes nothing").toBe(room);
	const deadline = nextDeadline(room, now);
	if (deadline === null) {
		expect(online.size, "an empty room always has a deadline").toBeGreaterThan(0);
	} else {
		expect(deadline, "a deadline is in the future").toBeGreaterThan(now);
		expect(settle(room, online, deadline - 1), "nothing changes before the deadline").toBe(room);
		expect(settle(room, online, deadline), "something changes at the deadline").not.toBe(room);
	}
	for (const voter of room.round.votes.keys()) {
		expect(room.seats.has(voter), "every vote has a seat").toBe(true);
		expect(room.seats.get(voter)?.spectating ?? false, "spectators have no vote").toBe(false);
	}
	expect(metricsFor(room.deck), "the deck can show the result").toContain(room.metric);
	for (const me of room.seats.keys()) {
		const seen = JSON.stringify(view(room, me));
		expect(seen, "keys stay secret").not.toContain('"key-');
		if (room.round.revealedAt === null) {
			expect(seen, "what others voted makes no difference before the reveal").toBe(
				JSON.stringify(view(withOtherVotesHidden(room, me), me)),
			);
		}
	}
};

it("keeps the rules through any sequence of events", async () => {
	await assert(
		property(events, (sequence) => {
			const room = new TestRoom();
			room.join(ann, bob, cat);
			for (const next of sequence) {
				const wasRevealed = room.revealed;
				play(room, next);
				if (room.state === null) {
					expect(room.online.size, "only an empty room is deleted").toBe(0);
					return;
				}
				const isByHand = next.type === "send" && next.command(1).t === "reveal";
				if (room.revealed && !wasRevealed && !isByHand) {
					expect(room.room.round.votes.size, "one vote reveals nothing").toBeGreaterThan(1);
					expect(room.online.size, "nothing is revealed to an empty room").toBeGreaterThan(0);
					for (const [member, { awaySince, spectating }] of room.room.seats) {
						const awayMs = awaySince === null ? 0 : room.now - awaySince;
						expect(
							spectating || room.room.round.votes.has(member) || awayMs >= LIMITS.graceMs,
							"the reveal waits for everyone who may come back",
						).toBe(true);
					}
				}
				expectRulesToHold(room);
			}
		}),
		{ numRuns: 1000 },
	);
});

it("generates sequences that reach the rare cases", async () => {
	const seen = { revealByVote: 0, revealByAlarm: 0, deleted: 0 };
	for (const sequence of await sample(events, { numRuns: 1000, seed: 1 })) {
		const room = new TestRoom();
		room.join(ann, bob, cat);
		for (const next of sequence) {
			const wasRevealed = room.revealed;
			play(room, next);
			if (room.state === null) {
				seen.deleted++;
				break;
			}
			if (!wasRevealed && room.revealed) {
				seen.revealByAlarm += next.type === "alarm" ? 1 : 0;
				seen.revealByVote += next.type === "send" ? 1 : 0;
			}
		}
	}
	expect(seen.revealByVote).toBeGreaterThan(50);
	expect(seen.revealByAlarm).toBeGreaterThan(20);
	expect(seen.deleted).toBeGreaterThan(50);
});
