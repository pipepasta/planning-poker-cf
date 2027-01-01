<script lang="ts" generics="T extends string">
	interface Props {
		label: string;
		options: ReadonlyArray<{ value: T; label: string; disabled?: boolean }>;
		value: T;
		onchange: (value: T) => void;
	}
	let { label, options, value, onchange }: Props = $props();
	const name = $props.id();
</script>

<fieldset class="flex flex-col items-start gap-2">
	<legend class="caption mb-2">{label}</legend>
	<div class="inline-flex rounded-full border bg-card p-0.5 shadow-sm">
		{#each options as option (option.value)}
			<label
				class="rounded-full px-3 py-1 text-sm font-semibold text-muted-foreground transition-colors has-checked:bg-primary has-checked:text-primary-foreground has-disabled:opacity-40 has-enabled:hover:bg-accent"
			>
				<input
					type="radio"
					class="sr-only"
					{name}
					value={option.value}
					disabled={option.disabled}
					checked={option.value === value}
					onchange={() => onchange(option.value)}
				/>
				{option.label}
			</label>
		{/each}
	</div>
</fieldset>
