<script lang="ts">
	import { LIMITS } from "../../shared/limits.ts";
	import { parseName } from "../../shared/protocol.ts";

	interface Props {
		name: string | null;
		action: string;
		onsave: (name: string) => void;
	}
	let { name, action, onsave }: Props = $props();

	// svelte-ignore state_referenced_locally (only the starting value matters)
	let draft = $state(name ?? "");
	const valid = $derived(parseName(draft) !== null);
	const tooLong = $derived(draft.trim() !== "" && !valid);
	const id = $props.id();
</script>

<form
	class="flex flex-col gap-2"
	onsubmit={(event) => {
		event.preventDefault();
		if (valid) {
			onsave(draft);
		}
	}}
>
	<label for={id} class="caption">Your name</label>
	<div class="flex gap-3">
		<input
			{id}
			class="input"
			autocomplete="nickname"
			placeholder="Ravioli"
			aria-invalid={tooLong || undefined}
			bind:value={draft}
		/>
		<button class="btn btn-primary shrink-0" disabled={!valid}>{action}</button>
	</div>
	{#if tooLong}
		<p role="alert" class="text-sm text-destructive">
			Use up to {LIMITS.nameLength} visible characters.
		</p>
	{/if}
</form>
