import type { InferOutput } from "valibot";
import {
	boolean,
	brand,
	integer,
	literal,
	maxGraphemes,
	minValue,
	normalize,
	nullable,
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

export const parseRoomId = (raw: string): RoomId | null => {
	const result = safeParse(RoomId, raw);
	return result.success ? result.output : null;
};

// Some letters, such as U+3164, are invisible.
const VISIBLE = /[[\p{L}\p{N}\p{P}\p{S}]--\p{Default_Ignorable_Code_Point}]/v;
const Name = pipe(string(), trim(), maxGraphemes(LIMITS.nameLength), regex(VISIBLE));

/** Returns the trimmed name, or null when it is not allowed. */
export const parseName = (raw: string): string | null => {
	const result = safeParse(Name, raw);
	return result.success ? result.output : null;
};

export const Secret = pipe(string(), regex(/^[\w-]{22}$/));
const Round = pipe(number(), integer(), minValue(1));
// Pickers may add a redundant variation selector.
const Emoji = pipe(string(), regex(/^\p{RGI_Emoji}\uFE0F?$/v));

const Command = variant("t", [
	object({ t: literal("hello"), secret: Secret, name: Name, spectating: boolean() }),
	object({ t: literal("sync") }),
	object({ t: literal("react"), emoji: Emoji }),
	object({ t: literal("rename"), name: Name }),
	object({ t: literal("setSpectating"), spectating: boolean() }),
	object({ t: literal("leave") }),
	object({ t: literal("vote"), round: Round, card: nullable(picklist(ALL_CARDS)) }),
	object({ t: literal("reveal"), round: Round }),
	object({ t: literal("nextRound"), round: Round }),
	object({ t: literal("setDeck"), round: Round, deck: picklist(DECK_IDS) }),
	object({ t: literal("setMetric"), metric: picklist(METRIC_IDS) }),
	object({ t: literal("timer"), action: picklist(["pause", "resume", "reset"]) }),
]);
export type Command = InferOutput<typeof Command>;

export type RoomCommand = Exclude<Command, { t: "hello" | "sync" | "react" }>;

const RawCommand = pipe(string(), parseJson(), Command);

export const parseCommand = (raw: string): Command | null => {
	const result = safeParse(RawCommand, raw);
	return result.success ? result.output : null;
};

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
	readonly spectating: boolean;
	readonly voted: boolean;
	readonly card?: Card;
}

export interface Snapshot {
	readonly deck: DeckId;
	readonly metric: MetricId;
	readonly timer: Timer;
	readonly round: { readonly number: number; readonly revealed: boolean };
	readonly me: SeatId;
	readonly seats: ReadonlyArray<SeatView>;
}

export type ServerMessage =
	| { readonly t: "state"; readonly now: number; readonly room: Snapshot }
	| { readonly t: "reaction"; readonly id: string; readonly from: SeatId; readonly emoji: string }
	| { readonly t: "rejected"; readonly reason: "invalid_card" };

export const PROTOCOL_VERSION = 3;

export const CLOSE = {
	pageOutdated: 4000,
	serverOutdated: 4001,
	badMessage: 4002,
	roomFull: 4003,
	idle: 4004,
	tooMany: 4029,
} as const;

export const PING = "ping";
export const PONG = "pong";
