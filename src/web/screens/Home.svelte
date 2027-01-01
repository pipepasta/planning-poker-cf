<script lang="ts">
	import { parseRoomId } from "../../shared/protocol.ts";
	import type { Identity } from "../identity.svelte.ts";
	import Header from "../parts/Header.svelte";
	import Settings from "../parts/Settings.svelte";
	import { createRoomId } from "../room-id.ts";
	import { roomPath, getRouter } from "../route.svelte.ts";

	let { identity }: { identity: Identity } = $props();

	let draft = $state("");
	const roomId = $derived(parseRoomId(draft.trim()));
	const invalid = $derived(draft.trim() !== "" && roomId === null);
	const router = getRouter();
</script>

<svelte:head>
	<title>macaroni poker</title>
</svelte:head>

<Header>
	<div class="ml-auto"><Settings {identity} /></div>
</Header>
<main class="mx-auto flex max-w-sm flex-col px-3 py-16">
	<div class="panel p-5 sm:p-6">
		<h1 class="mb-5 text-center text-2xl font-semibold">Join a table</h1>
		<form
			class="flex flex-wrap gap-x-3 gap-y-2"
			onsubmit={(event) => {
				event.preventDefault();
				if (roomId !== null) {
					router.go(roomPath(roomId));
				}
			}}
		>
			<input
				class="input w-0 flex-1"
				aria-label="Room ID"
				placeholder="Room ID"
				autocapitalize="off"
				autocomplete="off"
				spellcheck="false"
				aria-invalid={invalid || undefined}
				bind:value={draft}
			/>
			<button class="btn btn-primary" disabled={roomId === null}>Join</button>
			{#if invalid}
				<p role="alert" class="w-full text-sm text-destructive">
					Use up to 12 letters, numbers, hyphens or underscores.
				</p>
			{/if}
		</form>
		<div class="my-5 flex items-center gap-3 text-sm text-muted-foreground">
			<span class="h-px flex-1 bg-border"></span>
			or
			<span class="h-px flex-1 bg-border"></span>
		</div>
		<button class="btn btn-primary w-full" onclick={() => router.go(roomPath(createRoomId()))}>
			Deal a new table
		</button>
	</div>
</main>
