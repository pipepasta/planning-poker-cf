<script lang="ts">
	import type { Card, DeckId } from "../../shared/deck.ts";
	import { cardsOf, SKIP } from "../../shared/deck.ts";
	import { cardLabel, cardName } from "../labels.ts";

	interface Props {
		deck: DeckId;
		selected: Card | undefined;
		disabled: boolean;
		revealed: boolean;
		onclear: () => void;
		onselect: (card: Card, element: HTMLElement) => void;
	}
	let { deck, selected, disabled, revealed, onclear, onselect }: Props = $props();

	const cards: ReadonlyArray<Card> = $derived([...cardsOf(deck), SKIP]);
	const buttons: Array<HTMLButtonElement> = $state([]);
	const tabStop = $derived(Math.max(0, selected ? cards.indexOf(selected) : 0));

	const choose = (
		card: Card,
		{ currentTarget, detail }: MouseEvent & { currentTarget: HTMLElement },
	) => {
		if (card !== selected) {
			onselect(card, currentTarget);
		} else if (!revealed && detail < 2) {
			// The second click of a double click must not undo the first.
			onclear();
		}
	};

	const STEPS: Partial<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };
	const moveFocus = (event: KeyboardEvent, from: number) => {
		const step = STEPS[event.key];
		if (step !== undefined) {
			event.preventDefault();
			buttons[(from + step + cards.length) % cards.length]?.focus();
		}
	};
</script>

<div class="w-full px-3">
	<div role="group" aria-label="Your hand" class="hand" style:--count={cards.length}>
		{#each cards as card, i (card)}
			<button
				bind:this={buttons[i]}
				class={[
					"card rounded-lg border",
					card === selected
						? "selected bg-primary text-primary-foreground shadow-md"
						: "bg-card shadow-sm",
				]}
				style:--index={i}
				aria-label={cardName(card)}
				aria-pressed={card === selected}
				tabindex={i === tabStop ? 0 : -1}
				{disabled}
				title={card === selected && !revealed ? "Press again to take back your vote" : undefined}
				onclick={(event) => choose(card, event)}
				data-label={cardLabel(card)}
				onkeydown={(event) => moveFocus(event, i)}
			>
				<span class="absolute top-1 left-1.5 text-xs font-semibold">{cardLabel(card)}</span>
				<span class="text-2xl font-semibold sm:text-3xl">{cardLabel(card)}</span>
			</button>
		{/each}
	</div>
</div>

<style>
	/* The cards span the box whatever its width, so the overlap adapts and nothing overflows. */
	.hand {
		--card-w: clamp(3.5rem, 12vw, 5rem);
		--card-h: calc(var(--card-w) * 1.4);
		--tilt: 12deg;
		--pivot: 48rem;
		--rise: 1.75rem;
		position: relative;
		isolation: isolate;
		margin-inline: auto;
		max-width: min(30rem, var(--card-w) * (1 + 0.8 * (var(--count) - 1)));
		height: calc(var(--rise) + var(--card-h) + var(--pivot) * (1 - cos(var(--tilt))) + 1rem);
	}
	.card {
		--place: calc(var(--index) / (var(--count) - 1));
		--lean: calc((2 * var(--place) - 1) * var(--tilt));
		/* Leaning lifts a card's outer corner. Cancel that, then follow the arc of the hand. */
		--corner: calc(
			max(sin(var(--lean)), sin(-1 * var(--lean))) * var(--card-w) / 2 - (1 - cos(var(--lean))) *
				var(--card-h)
		);
		--sink: calc(var(--pivot) * (1 - cos(var(--lean))) + var(--corner));
		--lift: 0rem;
		position: absolute;
		z-index: var(--index);
		top: var(--rise);
		left: calc((100% - var(--card-w)) * var(--place));
		display: flex;
		align-items: center;
		justify-content: center;
		width: var(--card-w);
		height: var(--card-h);
		transform-origin: bottom;
		transform: translateY(calc(var(--sink) - var(--lift))) rotate(var(--lean));
		transition: transform 150ms;
		animation: deal 400ms cubic-bezier(0.2, 0.8, 0.2, 1) backwards;
		animation-delay: calc(var(--index) * 15ms);
	}
	@keyframes deal {
		from {
			left: calc((100% - var(--card-w)) / 2);
			opacity: 0;
			transform: translateY(2rem);
		}
	}
	.card:disabled {
		opacity: 0.6;
	}
	.card:is(:hover, :focus-visible):enabled {
		--lift: 0.5rem;
		z-index: 30;
	}
	.card.selected {
		--lift: 1rem;
		z-index: 20;
	}
	.card.selected:is(:hover, :focus-visible):enabled {
		--lift: 1.5rem;
	}
	@media (prefers-reduced-motion: reduce) {
		.card {
			animation: none;
			transition: none;
		}
	}
</style>
