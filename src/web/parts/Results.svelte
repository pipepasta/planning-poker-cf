<script lang="ts">
	import type { Snapshot } from "../../shared/protocol.ts";
	import { isConsensus, resultOf } from "../../shared/results.ts";
	import { METRIC_LABELS } from "../labels.ts";

	let { room }: { room: Snapshot } = $props();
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
			{#if room.round.revealed}
				{resultOf(room.metric, room.deck, votes)}
			{:else}
				<span class="text-muted-foreground" aria-label="Voting">···</span>
			{/if}
		</span>
	</div>
	{#if room.round.revealed && isConsensus(votes)}
		<span class="rounded-full bg-primary px-3 py-0.5 text-sm font-semibold text-primary-foreground">
			Consensus!
		</span>
	{/if}
</section>
