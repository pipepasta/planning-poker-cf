<script lang="ts">
	import { backOut } from "svelte/easing";
	import { prefersReducedMotion } from "svelte/motion";
	import { scale } from "svelte/transition";
	import type { Snapshot } from "../../shared/protocol.ts";
	import { isConsensus, resultOf } from "../../shared/results.ts";
	import { METRIC_LABELS } from "../labels.ts";

	let { room, shown }: { room: Snapshot; shown: boolean } = $props();
	const pop = $derived({
		start: 0.5,
		duration: prefersReducedMotion.current ? 0 : 250,
		easing: backOut,
	});
	const votes = $derived(room.seats.flatMap(({ card }) => card ?? []));
</script>

<!-- The value row has a fixed height, so a result never moves the page. -->
<section
	aria-label="Result"
	class="flex items-center gap-3 rounded-xl border bg-card px-5 py-2.5 shadow-sm"
>
	<div class="flex flex-col items-center gap-0.5">
		<span class="caption">{METRIC_LABELS[room.metric]}</span>
		<span aria-live="polite" class="flex h-9 items-center text-3xl font-semibold">
			{#if shown}
				<span in:scale={pop}>{resultOf(room.metric, room.deck, votes)}</span>
			{:else}
				<span class="text-muted-foreground" aria-label="Voting">···</span>
			{/if}
		</span>
	</div>
	{#if shown && isConsensus(votes)}
		<span
			in:scale={pop}
			class="rounded-full bg-primary px-3 py-0.5 text-sm font-semibold text-primary-foreground"
		>
			Consensus!
		</span>
	{/if}
</section>
