import type { InferOutput } from "valibot";
import { brand, pipe, string } from "valibot";
import type { Card, DeckId } from "../shared/deck.ts";
import { canPlay } from "../shared/deck.ts";
import { LIMITS } from "../shared/limits.ts";
import type { RoomCommand, SeatId, SeatView, Snapshot, Timer } from "../shared/protocol.ts";
import type { MetricId } from "../shared/results.ts";
import { metricsFor } from "../shared/results.ts";

/** Never send this to clients. */
export const SeatKey = pipe(string(), brand("SeatKey"));
export type SeatKey = InferOutput<typeof SeatKey>;

export interface Seat {
	readonly id: SeatId;
	readonly name: string;
	/** Optional because rooms are loaded from storage as they were saved. */
	readonly spectating?: boolean;
	readonly joinedAt: number;
	readonly awaySince: number | null;
}

export interface Round {
	readonly number: number;
	readonly votes: ReadonlyMap<SeatKey, Card>;
	readonly revealedAt: number | null;
}

export interface RoomState {
	readonly schema: 1;
	readonly deck: DeckId;
	readonly metric: MetricId;
	readonly timer: Timer;
	readonly round: Round;
	readonly seats: ReadonlyMap<SeatKey, Seat>;
	readonly idleSince: number | null;
}

export type Outcome =
	| { readonly ok: true; readonly state: RoomState }
	| { readonly ok: false; readonly reason: "room_full" | "invalid_card" };

// Functions return the given state itself when nothing changes. Callers compare identity to skip writes.

const DEFAULT_METRIC: MetricId = "scrum";

const ok = (state: RoomState): Outcome => ({ ok: true, state });

const withEntry = <K, V>(map: ReadonlyMap<K, V>, key: K, value: V): ReadonlyMap<K, V> =>
	new Map(map).set(key, value);

const withoutEntry = <K, V>(map: ReadonlyMap<K, V>, key: K): ReadonlyMap<K, V> => {
	const rest = new Map(map);
	rest.delete(key);
	return rest;
};

const startTimer = (now: number): Timer => ({ runningSince: now, accumulatedMs: 0 });

export const createRoom = (now: number): RoomState => ({
	schema: 1,
	deck: "fibonacci",
	metric: DEFAULT_METRIC,
	timer: startTimer(now),
	round: { number: 1, votes: new Map(), revealedAt: null },
	seats: new Map(),
	idleSince: null,
});

const startNextRound = (state: RoomState, now: number): RoomState => ({
	...state,
	timer: startTimer(now),
	round: { number: state.round.number + 1, votes: new Map(), revealedAt: null },
});

export const join = (
	state: RoomState,
	key: SeatKey,
	{ id, name, spectating }: Pick<Seat, "id" | "name" | "spectating">,
	now: number,
): Outcome => {
	const seat = state.seats.get(key);
	if (seat) {
		return rename(state, key, seat, name);
	}
	if (state.seats.size >= LIMITS.seats) {
		return { ok: false, reason: "room_full" };
	}
	return ok({
		...state,
		seats: withEntry(state.seats, key, { id, name, spectating, joinedAt: now, awaySince: null }),
	});
};

const rename = (state: RoomState, key: SeatKey, seat: Seat, name: string): Outcome =>
	ok(
		seat.name === name
			? state
			: { ...state, seats: withEntry(state.seats, key, { ...seat, name }) },
	);

const changeTimer = (
	timer: Timer,
	action: Extract<RoomCommand, { t: "timer" }>["action"],
	now: number,
): Timer => {
	const { runningSince, accumulatedMs } = timer;
	switch (action) {
		case "reset":
			return startTimer(now);
		case "resume":
			return runningSince === null ? { runningSince: now, accumulatedMs } : timer;
		case "pause":
			return runningSince === null
				? timer
				: {
						runningSince: null,
						accumulatedMs: accumulatedMs + Math.max(0, now - runningSince),
					};
	}
};

export const apply = (
	state: RoomState,
	key: SeatKey,
	command: RoomCommand,
	now: number,
): Outcome => {
	const { round, seats } = state;
	const seat = seats.get(key);
	if (!seat || ("round" in command && command.round !== round.number)) {
		return ok(state);
	}
	switch (command.t) {
		case "rename":
			return rename(state, key, seat, command.name);
		case "setSpectating": {
			const { spectating } = command;
			if (spectating === (seat.spectating ?? false)) {
				return ok(state);
			}
			return ok({
				...state,
				seats: withEntry(seats, key, { ...seat, spectating }),
				round: { ...round, votes: withoutEntry(round.votes, key) },
			});
		}
		case "leave":
			return ok({
				...state,
				seats: withoutEntry(seats, key),
				round: { ...round, votes: withoutEntry(round.votes, key) },
			});
		case "vote":
			if (seat.spectating) {
				return ok(state);
			}
			if (command.card === null) {
				// Taking back a vote would change a revealed result.
				return ok(
					round.revealedAt === null && round.votes.has(key)
						? { ...state, round: { ...round, votes: withoutEntry(round.votes, key) } }
						: state,
				);
			}
			if (!canPlay(state.deck, command.card)) {
				return { ok: false, reason: "invalid_card" };
			}
			return ok(
				round.votes.get(key) === command.card
					? state
					: { ...state, round: { ...round, votes: withEntry(round.votes, key, command.card) } },
			);
		case "reveal":
			return ok(
				round.revealedAt === null ? { ...state, round: { ...round, revealedAt: now } } : state,
			);
		case "nextRound":
			return ok(startNextRound(state, now));
		case "setDeck": {
			const { deck } = command;
			if (deck === state.deck) {
				return ok(state);
			}
			const metric = metricsFor(deck).includes(state.metric) ? state.metric : DEFAULT_METRIC;
			return ok({ ...startNextRound(state, now), deck, metric });
		}
		case "setMetric": {
			const { metric } = command;
			const allowed = metric !== state.metric && metricsFor(state.deck).includes(metric);
			return ok(allowed ? { ...state, metric } : state);
		}
		case "timer": {
			const timer = changeTimer(state.timer, command.action, now);
			return ok(timer === state.timer ? state : { ...state, timer });
		}
	}
};

const settleSeats = (
	{ seats, round }: RoomState,
	online: ReadonlySet<SeatKey>,
	now: number,
): RoomState["seats"] => {
	const settled = new Map<SeatKey, Seat>();
	let changed = false;
	for (const [key, seat] of seats) {
		const awaySince = online.has(key) ? null : (seat.awaySince ?? now);
		// Dropping a voter would change a revealed result.
		if (awaySince !== null && now - awaySince >= LIMITS.seatMs && !round.votes.has(key)) {
			changed = true;
			continue;
		}
		changed ||= awaySince !== seat.awaySince;
		settled.set(key, awaySince === seat.awaySince ? seat : { ...seat, awaySince });
	}
	return changed ? settled : seats;
};

const shouldReveal = (
	{ votes, revealedAt }: Round,
	seats: RoomState["seats"],
	someoneHere: boolean,
	now: number,
): boolean =>
	revealedAt === null &&
	someoneHere &&
	votes.size >= 2 &&
	[...seats].every(
		([key, { awaySince, spectating }]) =>
			spectating || votes.has(key) || (awaySince !== null && now - awaySince >= LIMITS.graceMs),
	);

/** Call after every event. Null means delete the room. */
export const settle = (
	state: RoomState,
	online: ReadonlySet<SeatKey>,
	now: number,
): RoomState | null => {
	const seats = settleSeats(state, online, now);
	const someoneHere = [...seats.values()].some(({ awaySince }) => awaySince === null);
	const idleSince = someoneHere ? null : (state.idleSince ?? now);
	if (idleSince !== null && now - idleSince >= LIMITS.roomMs) {
		return null;
	}
	const round = shouldReveal(state.round, seats, someoneHere, now)
		? { ...state.round, revealedAt: now }
		: state.round;
	return seats === state.seats && idleSince === state.idleSince && round === state.round
		? state
		: { ...state, seats, idleSince, round };
};

export const nextDeadline = (state: RoomState, now: number): number | null => {
	const online = new Set<SeatKey>();
	const candidates = state.idleSince === null ? [] : [state.idleSince + LIMITS.roomMs];
	for (const [key, { awaySince }] of state.seats) {
		if (awaySince === null) {
			online.add(key);
		} else {
			candidates.push(awaySince + LIMITS.graceMs, awaySince + LIMITS.seatMs);
		}
	}
	return (
		candidates
			.filter((at) => at > now)
			.toSorted((a, b) => a - b)
			.find((at) => settle(state, online, at) !== state) ?? null
	);
};

export const view = (state: RoomState, key: SeatKey): Snapshot | null => {
	const me = state.seats.get(key)?.id;
	if (me === undefined) {
		return null;
	}
	const { number, votes, revealedAt } = state.round;
	const revealed = revealedAt !== null;
	const seats = [...state.seats]
		.toSorted(([, a], [, b]) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id))
		.map(([owner, { id, name, awaySince, spectating = false }]): SeatView => {
			const card = votes.get(owner);
			const seat = { id, name, away: awaySince !== null, spectating, voted: card !== undefined };
			return card !== undefined && (revealed || owner === key) ? { ...seat, card } : seat;
		});
	const { deck, metric, timer } = state;
	return { deck, metric, timer, round: { number, revealed }, me, seats };
};
