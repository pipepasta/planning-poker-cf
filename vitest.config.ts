import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite-plus";

export default defineConfig({
	test: {
		projects: [
			{
				plugins: [cloudflareTest({ config: true })],
				test: { name: "worker", include: ["tests/worker/**/*.test.ts"] },
			},
			{
				plugins: [svelte()],
				resolve: { conditions: ["browser"] },
				test: { name: "web", include: ["tests/web/**/*.test.ts"] },
			},
		],
	},
});
