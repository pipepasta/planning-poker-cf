<script lang="ts">
	import type { Snippet } from "svelte";
	import icon from "../icon.png";
	import { followInPage } from "../route.svelte.ts";

	let { children }: { children?: Snippet } = $props();
</script>

<header class="header sticky top-0 z-30">
	<div class="mx-auto flex min-h-14 max-w-5xl flex-wrap items-center gap-x-1 px-3 py-2 sm:gap-x-3">
		<a
			href="/"
			aria-label="macaroni poker, home"
			class="flex shrink-0 items-center gap-1.5 rounded-lg transition-opacity hover:opacity-80 sm:gap-2"
			onclick={(event) => followInPage(event, "/")}
		>
			<img src={icon} alt="" class="size-5 rounded sm:size-6" />
			<span class="text-sm font-semibold whitespace-nowrap sm:text-lg">macaroni poker</span>
		</a>
		{@render children?.()}
	</div>
</header>
