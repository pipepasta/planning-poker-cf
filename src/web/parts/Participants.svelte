<script lang="ts">
	import Eye from "@lucide/svelte/icons/eye";
	import UserPlus from "@lucide/svelte/icons/user-plus";
	import { flip } from "svelte/animate";
	import { prefersReducedMotion } from "svelte/motion";
	import { scale } from "svelte/transition";
	import type { Snapshot } from "../../shared/protocol.ts";
	import { extremesOf } from "../../shared/results.ts";
	import { invite } from "../invite.ts";
	import type { Reveal } from "../reveal.svelte.ts";
	import { flipDelay } from "../reveal.svelte.ts";
	import type { Reaction } from "../room.svelte.ts";
	import Seat from "./Seat.svelte";

	interface Props {
		room: Snapshot;
		reactions: ReadonlyArray<Reaction>;
		stage: Reveal["stage"];
		celebrating: boolean;
	}
	let { room, reactions, stage, celebrating }: Props = $props();

	const duration = $derived(prefersReducedMotion.current ? 0 : 250);

	const voters = $derived(room.seats.filter(({ spectating }) => !spectating));
	const spectators = $derived(room.seats.filter(({ spectating }) => spectating));
	const voted = $derived(voters.filter((seat) => seat.voted).length);
	const extremes = $derived(
		extremesOf(
			room.deck,
			voters.flatMap(({ card }) => card ?? []),
		),
	);
	const nameOf = (reaction: Reaction) =>
		room.seats.find(({ id }) => id === reaction.from)?.name ?? "";
	// Spreads reactions by their random ID, so repeats do not pile up on one spot.
	const leftOf = ({ id }: Reaction) => 15 + (Number.parseInt(id.slice(0, 2), 16) / 255) * 70;
</script>

<section class="panel relative flex min-h-56 w-full flex-col p-4 sm:min-h-64 sm:p-5">
	<div class="mb-4 flex items-center justify-between gap-3">
		<h2 class="font-semibold">Participants</h2>
		<span class="text-sm text-muted-foreground tabular-nums">
			{voted} / {voters.length} voted
		</span>
	</div>
	<ul
		aria-label="Participants"
		class="flex flex-1 flex-wrap content-center justify-center gap-x-4 gap-y-5"
	>
		{#each voters as seat, i (seat.id)}
			<li animate:flip={{ duration }} transition:scale={{ start: 0.8, duration }}>
				<Seat
					{seat}
					isMe={seat.id === room.me}
					revealed={room.round.revealed}
					extreme={stage === "shown" && seat.card ? extremes.get(seat.card) : undefined}
					flipDelayMs={stage === "flipping" ? flipDelay(i, voters.length) : 0}
					hopDelayMs={celebrating ? i * 60 : null}
					reactionId={reactions.findLast(({ from }) => from === seat.id)?.id}
				/>
			</li>
		{/each}
	</ul>
	{#if spectators.length > 0}
		<div class="mt-4 flex items-start justify-center gap-2 text-sm text-muted-foreground">
			<Eye size={16} class="mt-0.5 shrink-0" aria-hidden="true" />
			<ul aria-label="Spectators" class="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
				{#each spectators as { id, name, away } (id)}
					<li
						class={[
							"relative max-w-full truncate transition-opacity",
							away && "opacity-40 delay-[5s]",
						]}
						title={name}
					>
						{name}{id === room.me ? " (you)" : ""}{#if away}<span class="sr-only">, away</span>{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/if}
	{#if room.seats.length === 1}
		<button class="btn btn-quiet mt-4 self-center" onclick={invite}>
			<UserPlus size={18} /> Invite people
		</button>
	{/if}
	<div aria-hidden="true" class="pointer-events-none">
		{#each reactions as reaction (reaction.id)}
			<div
				class="reaction absolute bottom-6 z-10 flex flex-col items-center gap-1"
				style:left="{leftOf(reaction)}%"
			>
				<span
					class="flex size-12 items-center justify-center rounded-full border bg-card text-2xl shadow-md"
				>
					{reaction.emoji}
				</span>
				<span
					class="max-w-24 truncate rounded-md bg-card px-1.5 text-[10px] font-semibold text-muted-foreground shadow-sm"
				>
					{nameOf(reaction)}
				</span>
			</div>
		{/each}
	</div>
</section>

<style>
	.reaction {
		animation: float 2.5s ease-out forwards;
	}
	@keyframes float {
		from {
			opacity: 0;
			transform: translate(-50%, 0) scale(0.6);
		}
		15% {
			opacity: 1;
			transform: translate(-50%, -12px) scale(1.05);
		}
		80% {
			opacity: 1;
		}
		to {
			opacity: 0;
			transform: translate(-50%, -180px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.reaction {
			animation: none;
			transform: translateX(-50%);
		}
	}
</style>
