import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => ({
	worker: {
		name: "planning-poker-cf",
		compatibilityDate: "2026-12-17",
		entrypoint,
		assets: {
			notFoundHandling: "single-page-application",
			// Without this, room links answer 404 to link previews and other non-browsers.
			runWorkerFirst: ["/api/*"],
		},
		exports: { Room: exports.durableObject({ storage: "sqlite" }) },
		env: {
			CREATE_LIMIT: bindings.rateLimit({
				namespace: "1002",
				// Repeated browser test runs would use up the real limit.
				simple: { limit: mode === "e2e" ? 1000 : 30, period: 60 },
			}),
			JOIN_LIMIT: bindings.rateLimit({
				namespace: "1001",
				simple: { limit: 120, period: 60 },
			}),
		},
		domains: ["poker.pipepasta.com"],
		workersDev: false,
		previewUrls: true,
		observability: { enabled: true },
	},
}));
