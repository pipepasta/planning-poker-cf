export const SKIP = "skip";

export const DECKS = {
	fibonacci: {
		label: "Fibonacci",
		numeric: true,
		cards: ["0.5", "1", "2", "3", "5", "8", "13", "20", "40", "100"],
	},
	tshirt: { label: "T-shirt", numeric: false, cards: ["S", "M", "L", "XL"] },
} as const;

export const DECK_IDS = ["fibonacci", "tshirt"] as const satisfies ReadonlyArray<
	keyof typeof DECKS
>;
export type DeckId = (typeof DECK_IDS)[number];

export const ALL_CARDS = [...DECKS.fibonacci.cards, ...DECKS.tshirt.cards, SKIP] as const;
export type Card = (typeof ALL_CARDS)[number];

/** The deck's cards from smallest to largest, without Skip. */
export const cardsOf = (deck: DeckId): ReadonlyArray<Card> => DECKS[deck].cards;

export const canPlay = (deck: DeckId, card: Card): boolean =>
	card === SKIP || cardsOf(deck).includes(card);
