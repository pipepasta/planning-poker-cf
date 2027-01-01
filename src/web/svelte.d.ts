// For Oxlint only. svelte-check uses the real types.
declare module "*.svelte" {
	import type { Component } from "svelte";

	const component: Component;
	export default component;
}
