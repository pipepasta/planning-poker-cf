<script lang="ts">
	import { onMount } from "svelte";
	import type { Card } from "../shared/deck.ts";
	import { cardsOf, SKIP } from "../shared/deck.ts";
	import { parseRoomId } from "../shared/protocol.ts";
	import { resultOf } from "../shared/results.ts";
	import { Identity } from "./identity.ts";
	import { RoomStore, roomSocket } from "./room.svelte.ts";

	const RELOADED = "poker.reloaded";

	const roomIdFromPath = () => {
		const segment = /^\/rooms\/([^/]+)\/?$/.exec(location.pathname)?.[1];
		try {
			return segment === undefined ? null : parseRoomId(decodeURIComponent(segment));
		} catch {
			return null;
		}
	};

	const roomId = roomIdFromPath();
	const identity = new Identity(() => localStorage);
	const store = roomId === null ? null : new RoomStore(identity, roomSocket(roomId));

	const room = $derived(store?.room);
	const cards: ReadonlyArray<Card> = $derived(room ? [...cardsOf(room.deck), SKIP] : []);
	const votes = $derived(room?.seats.flatMap(({ card }) => card ?? []) ?? []);
	const offline = $derived(store?.status.state !== "open");

	const wakeWhenVisible = () => {
		if (document.visibilityState === "visible") {
			store?.wake();
		}
	};

	onMount(() => {
		store?.start();
		return () => store?.stop();
	});

	$effect(() => {
		const status = store?.status;
		if (status?.state === "open") {
			sessionStorage.removeItem(RELOADED);
		} else if (
			status?.state === "stopped" &&
			status.reason === "outdated" &&
			sessionStorage.getItem(RELOADED) === null
		) {
			sessionStorage.setItem(RELOADED, "yes");
			location.reload();
		}
	});
</script>

<svelte:window ononline={() => store?.wake()} />
<svelte:document onvisibilitychange={wakeWhenVisible} />

<main class="mx-auto flex max-w-xl flex-col gap-4 p-6">
	<h1 class="text-xl font-semibold">macaroni poker</h1>
	{#if !store}
		<p>Open a room URL, such as /rooms/test.</p>
	{:else if store.status.state === "stopped"}
		<p role="alert">
			{#if store.status.reason === "full"}
				This room is full.
			{:else}
				Something went wrong. Reload the page.
			{/if}
		</p>
	{:else}
		<p role="status">
			{#if store.status.state === "open"}
				Connected
			{:else if room}
				Reconnecting…
			{:else}
				Connecting…
			{/if}
		</p>
		{#if room}
			<p>
				Round {room.round.number}:
				<strong data-testid="result">
					{room.round.revealed ? resultOf(room.metric, room.deck, votes) : "voting"}
				</strong>
			</p>
			<ul aria-label="Participants">
				{#each room.seats as seat (seat.id)}
					<li class:opacity-50={seat.away}>
						{seat.name}{seat.id === room.me ? " (you)" : ""}:
						{seat.card ?? (seat.voted ? "voted" : "thinking")}{seat.away ? ", away" : ""}
					</li>
				{/each}
			</ul>
			<div role="group" aria-label="Your hand" class="flex flex-wrap gap-2">
				{#each cards as card (card)}
					<button
						class="rounded border px-3 py-2 disabled:opacity-50 aria-pressed:bg-pink-200"
						aria-pressed={store.myCard === card}
						disabled={offline}
						onclick={() => store.vote(card)}>{card}</button
					>
				{/each}
			</div>
			<div class="flex gap-4">
				<button class="underline" disabled={offline} onclick={() => store.reveal()}>
					Reveal cards
				</button>
				<button class="underline" disabled={offline} onclick={() => store.nextRound()}>
					Next round
				</button>
			</div>
		{/if}
	{/if}
</main>
