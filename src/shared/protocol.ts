import type { InferOutput } from "valibot";
import {
	brand,
	integer,
	literal,
	maxGraphemes,
	minValue,
	normalize,
	number,
	object,
	parseJson,
	picklist,
	pipe,
	regex,
	safeParse,
	string,
	trim,
	variant,
} from "valibot";
import type { Card } from "./deck.ts";
import { ALL_CARDS, DECK_IDS } from "./deck.ts";
import type { DeckId } from "./deck.ts";
import { LIMITS } from "./limits.ts";
import type { MetricId } from "./results.ts";
import { METRIC_IDS } from "./results.ts";

const RoomId = pipe(string(), normalize("NFC"), regex(/^[\p{L}\p{N}_-]{1,12}$/u), brand("RoomId"));
export type RoomId = InferOutput<typeof RoomId>;

/** Takes a decoded path segment. Returns null when it cannot name a room. */
export const parseRoomId = (raw: string): RoomId | null => {
	const result = safeParse(RoomId, raw);
	return result.success ? result.output : null;
};

// Some letters, such as U+3164, draw nothing. A name needs at least one character people can see.
const VISIBLE = /[[\p{L}\p{N}\p{P}\p{S}]--\p{Default_Ignorable_Code_Point}]/v;
const Name = pipe(string(), trim(), maxGraphemes(LIMITS.nameLength), regex(VISIBLE));

// 128 random bits in base64url.
const Secret = pipe(string(), regex(/^[\w-]{22}$/));
const Round = pipe(number(), integer(), minValue(1));
// Pickers often add a variation selector to emoji that do not need one.
const Emoji = pipe(string(), regex(/^\p{RGI_Emoji}\uFE0F?$/v));

const Command = variant("t", [
	object({ t: literal("hello"), secret: Secret, name: Name }),
	object({ t: literal("sync") }),
	object({ t: literal("react"), emoji: Emoji }),
	object({ t: literal("rename"), name: Name }),
	object({ t: literal("leave") }),
	object({ t: literal("vote"), round: Round, card: picklist(ALL_CARDS) }),
	object({ t: literal("reveal"), round: Round }),
	object({ t: literal("nextRound"), round: Round }),
	object({ t: literal("setDeck"), round: Round, deck: picklist(DECK_IDS) }),
	object({ t: literal("setMetric"), metric: picklist(METRIC_IDS) }),
	object({ t: literal("timer"), action: picklist(["pause", "resume", "reset"]) }),
]);
export type Command = InferOutput<typeof Command>;

/** Commands that change the room. The others only concern the connection. */
export type RoomCommand = Exclude<Command, { t: "hello" | "sync" | "react" }>;

const RawCommand = pipe(string(), parseJson(), Command);

export const parseCommand = (raw: string): Command | null => {
	const result = safeParse(RawCommand, raw);
	return result.success ? result.output : null;
};

/** The name other people in the room see for a seat. Never the key that proves who owns it. */
export const SeatId = pipe(string(), brand("SeatId"));
export type SeatId = InferOutput<typeof SeatId>;

export interface Timer {
	readonly runningSince: number | null;
	readonly accumulatedMs: number;
}

export interface SeatView {
	readonly id: SeatId;
	readonly name: string;
	readonly away: boolean;
	readonly voted: boolean;
	/** Present after the reveal, and always on the recipient's own seat once they voted. */
	readonly card?: Card;
}

/** The room as one person may see it. */
export interface Snapshot {
	readonly deck: DeckId;
	readonly metric: MetricId;
	readonly timer: Timer;
	readonly round: { readonly number: number; readonly revealed: boolean };
	readonly me: SeatId;
	readonly seats: ReadonlyArray<SeatView>;
}

export interface ServerMessage {
	t: "online";
	count: number;
}

export const PING = "ping";
export const PONG = "pong";
