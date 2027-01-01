<script lang="ts">
	import type { Snippet } from "svelte";
	import Header from "../parts/Header.svelte";
	import { followInPage } from "../route.svelte.ts";

	let { title, children, action }: { title: string; children: Snippet; action?: Snippet } =
		$props();
</script>

<Header />
<main class="mx-auto flex max-w-sm flex-col px-3 py-16">
	<div class="panel flex flex-col items-start gap-4 p-6">
		<h1 class="text-2xl font-semibold">{title}</h1>
		<p role="alert" class="text-muted-foreground">{@render children()}</p>
		<div class="flex flex-wrap gap-3">
			{@render action?.()}
			<a href="/" class="btn btn-quiet" onclick={(event) => followInPage(event, "/")}>Go home</a>
		</div>
	</div>
</main>
