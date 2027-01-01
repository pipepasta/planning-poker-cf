import type { Card, DeckId } from "./deck.ts";
import { cardsOf, DECKS, SKIP } from "./deck.ts";

export const METRIC_IDS = ["average", "mode", "scrum"] as const;
export type MetricId = (typeof METRIC_IDS)[number];

const NO_RESULT = "-";

export const metricsFor = (deck: DeckId): ReadonlyArray<MetricId> =>
	METRIC_IDS.filter((metric) => metric !== "average" || DECKS[deck].numeric);

/** How many votes each card got, in deck order. Skip and cards nobody played are left out. */
const tally = (deck: DeckId, votes: ReadonlyArray<Card>) =>
	cardsOf(deck)
		.map((card, position) => ({
			card,
			position,
			count: votes.filter((vote) => vote === card).length,
		}))
		.filter(({ count }) => count > 0);

type Tally = ReturnType<typeof tally>;

const average = (played: Tally): string => {
	const total = played.reduce((sum, { card, count }) => sum + Number(card) * count, 0);
	const mean = total / played.reduce((sum, { count }) => sum + count, 0);
	return Number.isInteger(mean) ? String(mean) : mean.toFixed(1);
};

const mode = (played: Tally): string => {
	const most = Math.max(...played.map(({ count }) => count));
	return played
		.filter(({ count }) => count === most)
		.map(({ card }) => card)
		.join(", ");
};

const scrum = (played: Tally): string => {
	const [lowest, second] = played;
	if (!lowest || !second) {
		return lowest?.card ?? NO_RESULT;
	}
	const neighbours = played.every(({ position }, i) => position === lowest.position + i);
	return neighbours && played.length <= 3 ? second.card : "discuss";
};

const CALCULATE = { average, mode, scrum };

export const resultOf = (metric: MetricId, deck: DeckId, votes: ReadonlyArray<Card>): string => {
	const played = tally(deck, votes);
	if (played.length === 0 || !metricsFor(deck).includes(metric)) {
		return NO_RESULT;
	}
	return CALCULATE[metric](played);
};

/** Everyone who voted agrees. Someone who has not voted does not count, but a Skip does. */
export const isConsensus = (votes: ReadonlyArray<Card>): boolean =>
	votes.length >= 2 && votes[0] !== SKIP && votes.every((vote) => vote === votes[0]);
