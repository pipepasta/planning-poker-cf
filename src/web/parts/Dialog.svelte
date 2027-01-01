<script lang="ts">
	import X from "@lucide/svelte/icons/x";
	import type { Snippet } from "svelte";

	interface Props {
		title: string;
		open: boolean;
		children: Snippet;
	}
	let { title, open = $bindable(), children }: Props = $props();

	let dialog: HTMLDialogElement;
	const id = $props.id();

	$effect(() => {
		if (open) {
			dialog.showModal();
		} else {
			dialog.close();
		}
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (Escape already closes it) -->
<dialog
	bind:this={dialog}
	aria-labelledby={id}
	class="panel m-auto w-[min(92vw,26rem)] backdrop:bg-black/40"
	onclose={() => (open = false)}
	onclick={({ target }) => {
		if (target === dialog) {
			open = false;
		}
	}}
>
	{#if open}
		<div class="p-5">
			<div class="mb-4 flex items-start justify-between gap-3">
				<h2 {id} class="text-xl font-semibold">{title}</h2>
				<button class="btn-icon -m-2" aria-label="Close" onclick={() => (open = false)}>
					<X size={18} />
				</button>
			</div>
			{@render children()}
		</div>
	{/if}
</dialog>
