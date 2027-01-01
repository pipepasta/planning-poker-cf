<script lang="ts">
	import SmilePlus from "@lucide/svelte/icons/smile-plus";
	import Dialog from "./Dialog.svelte";

	interface Props {
		disabled: boolean;
		onreact: (emoji: string) => void;
	}
	let { disabled, onreact }: Props = $props();

	const QUICK = ["👍", "❤️", "😤", "😁", "❓", "🤯", "☕️"];
	let open = $state(false);
</script>

<div
	role="group"
	aria-label="Reactions"
	class="flex flex-wrap items-center justify-center gap-1 rounded-full border bg-card px-2 py-1 shadow-sm"
>
	{#each QUICK as emoji (emoji)}
		<button
			class="size-9 rounded-full text-xl transition-transform hover:scale-125 active:scale-90 disabled:opacity-50"
			aria-label="React {emoji}"
			{disabled}
			onclick={() => onreact(emoji)}
		>
			{emoji}
		</button>
	{/each}
	<button
		class="btn-icon size-9 rounded-full text-muted-foreground"
		aria-label="More emoji"
		{disabled}
		onclick={() => (open = true)}
	>
		<SmilePlus size={20} />
	</button>
</div>

<Dialog title="Pick an emoji" bind:open>
	{#await import("./EmojiPicker.svelte")}
		<p class="text-muted-foreground">Loading…</p>
	{:then { default: EmojiPicker }}
		<EmojiPicker
			onpick={(emoji) => {
				onreact(emoji);
				open = false;
			}}
		/>
	{:catch}
		<p role="alert">Could not load the emoji. Close this and try again.</p>
	{/await}
</Dialog>
