<script lang="ts">
	import Check from "@lucide/svelte/icons/check";
	import type { SeatView } from "../../shared/protocol.ts";
	import { cardLabel, cardName } from "../labels.ts";

	interface Props {
		seat: SeatView;
		isMe: boolean;
		revealed: boolean;
	}
	let { seat, isMe, revealed }: Props = $props();

	const shown = $derived(revealed ? seat.card : undefined);
	const description = $derived(
		[
			isMe ? `${seat.name} (you)` : seat.name,
			shown ? cardName(shown) : seat.voted ? "voted" : revealed ? "no vote" : "choosing",
			...(seat.away ? ["away"] : []),
		].join(", "),
	);
</script>

<li
	class={[
		"flex w-20 flex-col items-center gap-1.5 transition-opacity",
		seat.away && "opacity-40 delay-[5s]",
	]}
>
	<span class="sr-only">{description}</span>
	<div
		aria-hidden="true"
		class={[
			"h-24 w-16 rounded-lg perspective-midrange",
			isMe && "ring-2 ring-ring/60 ring-offset-2",
		]}
	>
		<div
			class={[
				"relative size-full transition-transform duration-500 transform-3d motion-reduce:transition-none",
				shown && "rotate-y-180",
			]}
		>
			<div
				class={[
					"absolute inset-0 flex items-center justify-center rounded-lg border backface-hidden",
					seat.voted
						? "border-transparent bg-primary text-primary-foreground shadow-sm"
						: "border-dashed border-muted-foreground/40 bg-muted/20 text-muted-foreground",
				]}
			>
				{#if seat.voted}
					<Check size={20} strokeWidth={3} />
				{:else}
					{revealed ? "–" : "···"}
				{/if}
			</div>
			<div
				class="absolute inset-0 flex rotate-y-180 items-center justify-center rounded-lg border bg-card text-2xl font-semibold shadow-sm backface-hidden"
			>
				{shown ? cardLabel(shown) : ""}
			</div>
		</div>
	</div>
	<span
		aria-hidden="true"
		class="w-full truncate text-center text-xs font-medium"
		title={seat.name}
	>
		{seat.name}
	</span>
</li>
