// Oxlint cannot read .svelte files as modules. svelte-check uses the real types.
declare module "*.svelte" {
	import type { Component } from "svelte";

	const component: Component;
	export default component;
}
