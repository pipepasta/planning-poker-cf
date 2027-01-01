import { defineConfig, devices } from "@playwright/test";

const deployed = process.env["E2E_BASE_URL"];

export default defineConfig({
	testDir: "e2e",
	fullyParallel: true,
	use: { baseURL: deployed ?? "http://localhost:5173", ...devices["Desktop Chrome"] },
	...(deployed === undefined && {
		webServer: {
			// Tests what ships. `cf` commands detach their server, so Playwright could not stop them.
			command: "pnpm build --mode e2e && node_modules/.bin/vp preview --port 5173 --strictPort",
			gracefulShutdown: { signal: "SIGTERM", timeout: 2000 },
			url: "http://localhost:5173",
			reuseExistingServer: false,
			timeout: 30_000,
		},
	}),
});
