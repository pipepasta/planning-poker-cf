import workersLint from "@cloudflare/oxlint-config/vite-plus";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [svelte(), tailwindcss(), cloudflare()],
	fmt: { useTabs: true, svelte: true, ignorePatterns: ["**/*.md"] },
	lint: {
		extends: [workersLint],
		env: workersLint.env,
		globals: { $state: "readonly", $props: "readonly", $derived: "readonly", $effect: "readonly" },
		ignorePatterns: workersLint.ignorePatterns,
		options: { typeAware: true, typeCheck: true },
		overrides: [
			{
				files: ["cloudflare.config.ts"],
				rules: { "import/no-namespace": "off" },
			},
			{
				files: ["src/**"],
				rules: {
					"no-console": ["error", { allow: ["log", "warn", "error"] }],
				},
			},
		],
	},
});
