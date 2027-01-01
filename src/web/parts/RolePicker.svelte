<script lang="ts">
	import Segmented from "./Segmented.svelte";

	interface Props {
		spectating: boolean;
		onchange: (spectating: boolean) => void;
	}
	let { spectating, onchange }: Props = $props();
</script>

<Segmented
	label="Role"
	options={[
		{ value: "voter", label: "Voter" },
		{ value: "spectator", label: "Spectator" },
	]}
	value={spectating ? "spectator" : "voter"}
	onchange={(role) => onchange(role === "spectator")}
/>
