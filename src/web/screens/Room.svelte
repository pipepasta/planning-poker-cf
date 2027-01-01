<script lang="ts">
	import Check from "@lucide/svelte/icons/check";
	import Copy from "@lucide/svelte/icons/copy";
	import { onMount, untrack } from "svelte";
	import { prefersReducedMotion } from "svelte/motion";
	import { DECKS } from "../../shared/deck.ts";
	import type { RoomId } from "../../shared/protocol.ts";
	import type { Identity } from "../identity.svelte.ts";
	import { celebrate } from "../confetti.ts";
	import { flyToSeat } from "../fly.ts";
	import { copyLink } from "../invite.ts";
	import { METRIC_LABELS } from "../labels.ts";
	import Hand from "../parts/Hand.svelte";
	import Header from "../parts/Header.svelte";
	import Participants from "../parts/Participants.svelte";
	import ReactionBar from "../parts/ReactionBar.svelte";
	import Results from "../parts/Results.svelte";
	import Settings from "../parts/Settings.svelte";
	import ThemePicker from "../parts/ThemePicker.svelte";
	import Timer from "../parts/Timer.svelte";
	import { Reveal } from "../reveal.svelte.ts";
	import { RoomStore, roomSocket } from "../room.svelte.ts";
	import { toasts } from "../toasts.svelte.ts";
	import Notice from "./Notice.svelte";

	let { identity, roomId }: { identity: Identity; roomId: RoomId } = $props();

	const RELOADED = "poker.reloaded";

	// svelte-ignore state_referenced_locally (App remounts this screen for another room)
	const store = new RoomStore(identity, roomSocket(roomId));
	const room = $derived(store.room);
	const status = $derived(store.status);
	const disabled = $derived(status.state !== "open");
	const deck = $derived(room?.deck);
	const metric = $derived(room?.metric);
	const revealed = $derived(room?.round.revealed === true);
	const hasVotes = $derived(room?.seats.some(({ voted }) => voted) === true);
	let copied = $state(false);
	let celebrating = $state(false);

	const reveal = new Reveal({
		reducedMotion: () => prefersReducedMotion.current,
		onCelebrate: () => {
			celebrating = true;
			void celebrate(identity.theme);
		},
	});
	$effect(() => {
		if (disabled) {
			reveal.interrupt();
		}
	});
	// Runs before the cards render, so they start turning with the right delays.
	$effect.pre(() => {
		if (room) {
			untrack(() => reveal.update(room));
		}
	});
	$effect(() => {
		if (!revealed) {
			celebrating = false;
		}
	});

	onMount(() => {
		store.start();
		return () => store.leave();
	});

	$effect(() => {
		if (status.state === "open") {
			sessionStorage.removeItem(RELOADED);
		} else if (
			status.state === "stopped" &&
			status.reason === "outdated" &&
			sessionStorage.getItem(RELOADED) === null
		) {
			sessionStorage.setItem(RELOADED, "yes");
			location.reload();
		}
	});

	let shown: { deck: typeof deck; metric: typeof metric } | undefined;
	$effect(() => {
		const next = { deck, metric };
		untrack(() => {
			if (next.deck && shown?.deck && shown.deck !== next.deck) {
				toasts.show(`Deck changed to ${DECKS[next.deck].label}`);
			} else if (next.metric && shown?.metric && shown.metric !== next.metric) {
				toasts.show(`Showing ${METRIC_LABELS[next.metric]}`);
			}
			shown = next;
		});
	});

	const copy = async () => {
		if (await copyLink()) {
			copied = true;
			setTimeout(() => (copied = false), 2000);
		}
	};
</script>

<svelte:head>
	<title>{roomId} | macaroni poker</title>
</svelte:head>
<svelte:window ononline={() => store.wake()} />
<svelte:document
	onvisibilitychange={() => {
		if (document.visibilityState === "visible") {
			store.wake();
		}
	}}
/>

{#if status.state === "stopped"}
	{#if status.reason === "full"}
		<Notice title="This table is full">
			Ask someone to leave, then try again.
			{#snippet action()}
				<button class="btn btn-primary" onclick={() => store.start()}>Try again</button>
			{/snippet}
		</Notice>
	{:else}
		<Notice title="Something went wrong">
			Reload the page to continue.
			{#snippet action()}
				<button class="btn btn-primary" onclick={() => location.reload()}>Reload</button>
			{/snippet}
		</Notice>
	{/if}
{:else}
	<Header>
		<button
			class="inline-flex h-9 items-center gap-2 rounded-lg px-2 font-semibold transition-colors hover:bg-accent hover:text-accent-foreground sm:h-10"
			aria-label="Copy room link"
			onclick={copy}
		>
			<span class="max-w-32 truncate max-md:hidden">{roomId}</span>
			{#if copied}<Check size={18} />{:else}<Copy size={18} />{/if}
		</button>
		<div class="ml-auto flex items-center sm:gap-x-2">
			<Timer {store} {disabled} />
			<Settings {identity} {store} />
			<div class="ml-2 flex items-center gap-4 max-lg:hidden">
				<span class="max-w-32 truncate font-semibold">{identity.name}</span>
				<ThemePicker {identity} />
			</div>
		</div>
	</Header>
	<div role="status">
		{#if room && disabled}
			<div class="flex items-center justify-center gap-3 border-b bg-accent px-4 py-1 text-sm">
				Reconnecting…
				<button class="font-semibold underline" onclick={() => store.wake()}>Try now</button>
			</div>
		{/if}
	</div>
	<main class="mx-auto flex max-w-5xl flex-col items-center gap-4 px-3 py-4 sm:gap-5">
		<h1 class="sr-only">Table {roomId}</h1>
		{#if room}
			<Results {room} shown={reveal.stage === "shown"} />
			<Participants {room} reactions={store.reactions} stage={reveal.stage} {celebrating} />
			<div class="flex flex-wrap justify-center gap-3 sm:gap-4">
				<button
					class={["btn w-40", revealed ? "btn-quiet" : "btn-primary"]}
					disabled={disabled || revealed || !hasVotes}
					onclick={() => store.reveal()}
				>
					Reveal cards
				</button>
				<button
					class={["btn w-40", revealed ? "btn-primary" : "btn-quiet"]}
					{disabled}
					onclick={() => store.nextRound()}
				>
					Next round
				</button>
			</div>
			{#if store.spectating}
				<section
					aria-label="Spectating"
					class="flex flex-col items-center gap-3 px-3 py-6 text-center"
				>
					<p class="text-muted-foreground">You are spectating. Nobody waits for your vote.</p>
					<button class="btn btn-quiet" {disabled} onclick={() => store.setSpectating(false)}>
						Start voting
					</button>
				</section>
			{:else}
				{#key room.deck}
					<Hand
						deck={room.deck}
						selected={store.myCard}
						{disabled}
						{revealed}
						onclear={() => store.vote(null)}
						onselect={(card, element) => {
							flyToSeat(element);
							store.vote(card);
						}}
					/>
				{/key}
			{/if}
			<ReactionBar {disabled} onreact={(emoji) => store.react(emoji)} />
		{:else}
			<p class="py-24 text-muted-foreground">Joining the table…</p>
		{/if}
	</main>
{/if}
