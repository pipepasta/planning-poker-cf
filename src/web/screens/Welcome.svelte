<script lang="ts">
	import type { RoomId } from "../../shared/protocol.ts";
	import type { Identity } from "../identity.svelte.ts";
	import Header from "../parts/Header.svelte";
	import NameForm from "../parts/NameForm.svelte";

	let { identity, roomId }: { identity: Identity; roomId: RoomId } = $props();
</script>

<Header />
<main class="mx-auto flex max-w-sm flex-col px-3 py-16">
	<div class="panel p-5 sm:p-6">
		<h1 class="text-center text-2xl font-semibold">Pull up a chair</h1>
		<p class="mt-1 mb-5 text-center text-sm break-all text-muted-foreground">
			Joining table <strong class="text-foreground">{roomId}</strong>
		</p>
		<NameForm name={null} action="Join" onsave={(name) => identity.rename(name)} />
	</div>
</main>
