<script lang="ts">
	import Pause from "@lucide/svelte/icons/pause";
	import Play from "@lucide/svelte/icons/play";
	import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
	import { elapsedMs, formatDuration } from "../duration.ts";
	import type { RoomStore } from "../room.svelte.ts";

	let { store, disabled }: { store: RoomStore; disabled: boolean } = $props();

	const timer = $derived(store.room?.timer);
	const paused = $derived(timer?.runningSince === null);
	let now = $derived(timer ? store.serverNow() : 0);

	$effect(() => {
		if (!timer || paused) {
			return;
		}
		const tick = setInterval(() => (now = store.serverNow()), 1000);
		return () => clearInterval(tick);
	});
</script>

<div class="flex items-center">
	<span role="timer" aria-label="Round time" class="px-1 font-semibold tabular-nums sm:text-lg">
		{timer ? formatDuration(elapsedMs(timer, now)) : "00:00"}
	</span>
	<button
		class="btn-icon"
		aria-label={paused ? "Resume timer" : "Pause timer"}
		{disabled}
		onclick={() => store.timer(paused ? "resume" : "pause")}
	>
		{#if paused}<Play size={18} />{:else}<Pause size={18} />{/if}
	</button>
	<button class="btn-icon" aria-label="Reset timer" {disabled} onclick={() => store.timer("reset")}>
		<RotateCcw size={18} />
	</button>
</div>
