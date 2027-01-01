import { defineConfig, devices } from "@playwright/test";

const deployed = process.env["E2E_BASE_URL"];

export default defineConfig({
	testDir: "e2e",
	fullyParallel: true,
	use: { baseURL: deployed ?? "http://localhost:5173", ...devices["Desktop Chrome"] },
	...(deployed === undefined && {
		webServer: {
			// `cf dev` detaches its server, so Playwright could not stop it.
			command: "node_modules/.bin/vp dev --port 5173 --strictPort",
			gracefulShutdown: { signal: "SIGTERM", timeout: 2000 },
			url: "http://localhost:5173",
			reuseExistingServer: false,
			timeout: 30_000,
		},
	}),
});
