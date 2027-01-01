<script lang="ts">
	import { prefersReducedMotion } from "svelte/motion";
	import { fly } from "svelte/transition";
	import { Identity } from "./identity.svelte.ts";
	import { getRouter } from "./route.svelte.ts";
	import Home from "./screens/Home.svelte";
	import Notice from "./screens/Notice.svelte";
	import Room from "./screens/Room.svelte";
	import Welcome from "./screens/Welcome.svelte";
	import { toasts } from "./toasts.svelte.ts";

	const identity = new Identity(() => localStorage);
	const router = getRouter();
	const route = $derived(router.route);

	$effect(() => {
		document.documentElement.dataset["theme"] = identity.theme;
	});
</script>

{#if route.page === "home"}
	<Home {identity} />
{:else if route.page === "not-found"}
	<Notice title="No table here">Check the link. Table IDs have up to 12 letters or numbers.</Notice>
{:else if identity.name === null}
	<Welcome {identity} roomId={route.roomId} />
{:else}
	{#key route.roomId}
		<Room {identity} roomId={route.roomId} />
	{/key}
{/if}

<div
	aria-live="polite"
	class="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex flex-col items-center gap-2 px-4"
>
	{#each toasts.list as toast (toast.id)}
		<button
			transition:fly={{ y: 16, duration: prefersReducedMotion.current ? 0 : 200 }}
			class="pointer-events-auto rounded-lg border bg-card px-4 py-2 text-sm font-semibold shadow-lg"
			onclick={() => toasts.dismiss(toast.id)}
		>
			{toast.message}
		</button>
	{/each}
</div>
