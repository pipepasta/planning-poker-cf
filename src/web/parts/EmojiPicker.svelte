<script lang="ts">
	import dataSource from "emoji-picker-element-data/en/emojibase/data.json?url";
	import Picker from "emoji-picker-element/picker";

	let { onpick }: { onpick: (emoji: string) => void } = $props();

	const attach = (node: HTMLElement) => {
		const picker = new Picker({ dataSource });
		picker.classList.add("light");
		picker.addEventListener("emoji-click", ({ detail }) => {
			if (detail.unicode) {
				onpick(detail.unicode);
			}
		});
		node.append(picker);
		return () => picker.remove();
	};
</script>

<div class="picker" {@attach attach}></div>

<style>
	.picker :global(emoji-picker) {
		--border-size: 0;
		--background: transparent;
		--num-columns: 8;
		--indicator-color: var(--ring);
		--outline-color: var(--ring);
		width: 100%;
		height: 20rem;
	}
</style>
