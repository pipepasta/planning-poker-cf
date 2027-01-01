<script lang="ts">
	import Check from "@lucide/svelte/icons/check";
	import { prefersReducedMotion } from "svelte/motion";
	import { scale } from "svelte/transition";
	import type { Card } from "../../shared/deck.ts";
	import type { SeatView } from "../../shared/protocol.ts";
	import type { Extreme } from "../../shared/results.ts";
	import { cardLabel, cardName } from "../labels.ts";

	interface Props {
		seat: SeatView;
		isMe: boolean;
		revealed: boolean;
		extreme: Extreme | undefined;
		flipDelayMs: number;
		hopDelayMs: number | null;
		/** Changes each time this person reacts. */
		reactionId: string | undefined;
	}
	let { seat, isMe, revealed, extreme, flipDelayMs, hopDelayMs, reactionId }: Props = $props();

	const shown = $derived(revealed ? seat.card : undefined);
	const description = $derived(
		[
			isMe ? `${seat.name} (you)` : seat.name,
			shown ? cardName(shown) : seat.voted ? "voted" : revealed ? "no vote" : "choosing",
			...(extreme ? [extreme] : []),
			...(seat.away ? ["away"] : []),
		].join(", "),
	);

	let element: HTMLDivElement;
	let face: Card | undefined = $state();

	// Keeps the last card on the face while it turns back over.
	$effect.pre(() => {
		if (shown) {
			face = shown;
		}
	});
	$effect(() => {
		if (reactionId !== undefined && !prefersReducedMotion.current) {
			element.animate({ rotate: ["0deg", "-8deg", "7deg", "-4deg", "0deg"] }, 450);
		}
	});
	$effect(() => {
		if (hopDelayMs !== null && !prefersReducedMotion.current) {
			element.animate(
				{ translate: ["0 0", "0 -14px", "0 0", "0 -5px", "0 0"] },
				{ duration: 600, delay: hopDelayMs, easing: "ease-out" },
			);
		}
	});
</script>

<div
	class={[
		"flex w-20 flex-col items-center gap-1.5 transition-opacity",
		seat.away && "opacity-40 delay-[5s]",
	]}
>
	<span class="sr-only">{description}</span>
	<div
		bind:this={element}
		aria-hidden="true"
		data-my-card={isMe ? "" : undefined}
		class={[
			"relative h-24 w-16 rounded-lg perspective-midrange",
			isMe && "ring-2 ring-ring/60 ring-offset-2",
		]}
	>
		<div
			class={[
				"relative size-full transition-transform duration-500 transform-3d motion-reduce:transition-none",
				shown && "rotate-y-180",
			]}
			style:transition-delay="{flipDelayMs}ms"
		>
			<div
				class="absolute inset-0 flex items-center justify-center rounded-lg border border-dashed border-muted-foreground/40 bg-muted/20 text-muted-foreground backface-hidden"
			>
				{revealed ? "–" : "···"}
				{#if seat.voted}
					<div
						class="absolute -inset-px flex items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm"
						transition:scale={{ start: 0.7, duration: prefersReducedMotion.current ? 0 : 200 }}
					>
						<Check size={20} strokeWidth={3} />
					</div>
				{/if}
			</div>
			<div
				class="absolute inset-0 flex rotate-y-180 items-center justify-center rounded-lg border bg-card text-2xl font-semibold shadow-sm backface-hidden"
			>
				{face ? cardLabel(face) : ""}
			</div>
		</div>
		{#if extreme}
			<span
				class="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground shadow-sm"
				in:scale={{ start: 0.5, duration: prefersReducedMotion.current ? 0 : 200 }}
			>
				{extreme === "lowest" ? "Low" : "High"}
			</span>
		{/if}
	</div>
	<span
		aria-hidden="true"
		class="w-full truncate text-center text-xs font-medium"
		title={seat.name}
	>
		{seat.name}
	</span>
</div>
