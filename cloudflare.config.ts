import { defineConfig } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "planning-poker-cf",
		compatibilityDate: "2026-12-17",
		entrypoint,
		assets: { notFoundHandling: "single-page-application" },
		workersDev: true,
		previewUrls: true,
		observability: { enabled: true },
	},
});
