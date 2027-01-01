<script lang="ts">
	import type { Identity } from "../identity.svelte.ts";
	import { THEMES } from "../identity.svelte.ts";

	let { identity }: { identity: Identity } = $props();
	const name = $props.id();
</script>

<fieldset>
	<legend class="sr-only">Theme color</legend>
	<div class="flex items-center gap-2">
		{#each THEMES as theme (theme)}
			<label
				data-theme={theme}
				class="relative size-5 rounded-full border bg-[hsl(var(--hue)_100%_85%)] transition-transform after:absolute after:-inset-1 hover:scale-110 has-checked:ring-2 has-checked:ring-current has-checked:ring-offset-2 has-checked:ring-offset-transparent"
			>
				<input
					type="radio"
					class="sr-only"
					{name}
					value={theme}
					aria-label={theme}
					checked={identity.theme === theme}
					onchange={() => (identity.theme = theme)}
				/>
			</label>
		{/each}
	</div>
</fieldset>
