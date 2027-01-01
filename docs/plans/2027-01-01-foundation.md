# Foundation and deployment implementation plan

> Completed on 2027-01-01. This is a record of the first pull request. File names and behavior have changed since. See the [detailed design](../detailed-design.md) for the current state.

**Goal:** Two people can connect to an empty room on `workers.dev` and see each other's connection on the page.

**Architecture:** One Worker serves the static assets and the WebSocket route, and forwards each connection to the Durable Object of its room. In this pull request, a room only reports the number of connections. It has no votes and stores nothing. The third pull request replaces it.

**Tech stack:** Vite+ 1.12, `cf` 1.4, `@cloudflare/vite-plugin` 2.2, Svelte 5.64, Tailwind CSS 4.3, TypeScript 7.1, Vitest 5.1, `@cloudflare/vitest-plugin` 1.13, Playwright 1.66

**Spec:** [architecture](../architecture.md), [detailed design](../detailed-design.md)

## Global constraints

- Use no service other than Cloudflare at run time.
- Put the configuration in `cloudflare.config.ts`. Do not create a Wrangler configuration file.
- Normalize room IDs to NFC and accept only those that match `^[\p{L}\p{N}_-]{1,12}$`.
- Reach the Durable Object through `exports.Room` with `locationHint: "apac-ne"`. Do not use a named binding, because previews would reach production rooms.
- Write the interface text in English.
- Use pnpm.
- Do not touch the old app, `poker.pipepasta.com`, or DNS.
- Get the user's approval before deploying or changing Cloudflare settings.

## Review focus

- A Japanese room ID arrives URL-encoded. It should reach the same room (task 2).
- A room ID has a broken `%` sequence. The answer should be 404, not an exception (task 2).
- Someone joins a hibernating room. The people already there should be counted (task 2).
- Someone opens or reloads `/rooms/abc` directly. The room's page should appear, not a 404 (task 3).
- Someone closes their tab. The others should see one person fewer (task 3).

## Files

| File | Role |
|---|---|
| `cloudflare.config.ts` | Worker configuration |
| `vite.config.ts` | Build, lint, and formatting |
| `vitest.config.ts` | Tests in the Workers runtime |
| `tsconfig.json`, `src/web/tsconfig.json` | Type settings for the Worker and the page |
| `src/shared/protocol.ts` | Room ID check, and the message type of this pull request |
| `src/worker/index.ts` | The route and the connection limit |
| `src/worker/room.ts` | The Durable Object that counts connections |
| `src/web/main.ts`, `App.svelte`, `app.css` | A page that shows the connection |
| `tests/worker.test.ts` | Tests of the Worker and the Durable Object |
| `e2e/connect.spec.ts`, `playwright.config.ts` | Checks with two browsers |

---

### Task 1: Development setup

**Files:**
- Create: the configuration files above, `package.json`, `index.html`, `.gitignore`, `src/web/*`, `src/worker/index.ts`

**Interfaces:**
- Produces: the commands `pnpm dev`, `pnpm check`, `pnpm test`, and `pnpm build`

- [x] **Step 1: Create the scaffold**

Run `npx cf@1.4.0 init planning-poker-cf --package-manager pnpm` in a temporary folder and move the generated configuration over. Keep the existing `README.md` and `docs/`. Remove the `WORLD` binding and the sample test.

- [x] **Step 2: Add the tools for the page**

Dependencies: `svelte`, `valibot`. Development dependencies: `@sveltejs/vite-plugin-svelte`, `@sveltejs/ts-content-mapper`, `svelte-check`, `tailwindcss`, `@tailwindcss/vite`, `@playwright/test`.

The standard tools need these settings to handle Svelte:

- `vite.config.ts`: `plugins: [svelte(), tailwindcss(), cloudflare()]`
- `fmt` in `vite.config.ts`: `{ useTabs: true, svelte: true }`. Without it, `.svelte` files are not formatted.
- `lint.globals` in `vite.config.ts`: `$state`, `$props`, `$derived`, and `$effect` as `"readonly"`. Without them, lint reports `no-undef`.
- `src/web/tsconfig.json`: `"contentMappers": [{ "package": "@sveltejs/ts-content-mapper" }]` at the top level. Without it, type checking fails. Add `dom` and `dom.iterable` to `lib`.

- [x] **Step 3: Write the Worker configuration**

Values in `cloudflare.config.ts`:

```ts
name: "planning-poker-cf",
assets: { notFoundHandling: "single-page-application" },
workersDev: true,
previewUrls: true,
observability: { enabled: true },
```

- [x] **Step 4: Put the checks into `pnpm check`**

Use `cf workers types && vp check && svelte-check --tsconfig src/web/tsconfig.json`.

- [x] **Step 5: Make sure the checks find a type error**

Put `const x: string = 1;` into `App.svelte` for a moment and run `pnpm check`.
Expected: it fails with `Type 'number' is not assignable to type 'string'`. Remove the line afterwards.

- [x] **Step 6: Make sure everything passes, then commit**

Run: `pnpm check && pnpm build`
Expected: both exit with 0. `.cloudflare/output/` contains `bundle` and `assets`.

### Task 2: Connecting to a room

**Files:**
- Create: `src/shared/protocol.ts`, `src/worker/room.ts`
- Modify: `src/worker/index.ts`, `cloudflare.config.ts`
- Test: `tests/worker.test.ts`

**Interfaces:**
- Produces:
  - `parseRoomId(raw: string): RoomId | null`. Takes a URL-decoded string. `RoomId` is a branded type.
  - `type ServerMessage = { t: "online"; count: number }`. A temporary type for this pull request.
  - `class Room extends DurableObject`
  - `GET /api/rooms/:id/ws`

- [x] **Step 1: Write failing tests**

`connect(path)` is a helper that calls `exports.default.fetch` with `Upgrade: websocket` and collects the received `ServerMessage`s in an array.

```ts
it("tells everyone how many people are connected", async () => {
	const a = await connect("/api/rooms/r1/ws");
	const b = await connect("/api/rooms/r1/ws");
	await vi.waitFor(() => expect(a.received.at(-1)).toEqual({ t: "online", count: 2 }));
	b.ws.close(1000);
	await vi.waitFor(() => expect(a.received.at(-1)).toEqual({ t: "online", count: 1 }));
});

it("keeps rooms separate", async () => {
	const a = await connect("/api/rooms/r2/ws");
	await connect("/api/rooms/r3/ws");
	await vi.waitFor(() => expect(a.received).toEqual([{ t: "online", count: 1 }]));
});

it("counts people who were there before the room hibernated", async () => {
	await connect("/api/rooms/r4/ws");
	await evictDurableObject(exports.Room.getByName("r4"));
	const b = await connect("/api/rooms/r4/ws");
	await vi.waitFor(() => expect(b.received.at(-1)).toEqual({ t: "online", count: 2 }));
});

it("treats an encoded Japanese ID as the same room", async () => {
	const id = encodeURIComponent("会議室");
	const a = await connect(`/api/rooms/${id}/ws`);
	await connect(`/api/rooms/${encodeURIComponent("会議室".normalize("NFD"))}/ws`);
	await vi.waitFor(() => expect(a.received.at(-1)).toEqual({ t: "online", count: 2 }));
});

it.each(["/api/rooms/%E0%A4%A/ws", "/api/rooms/a%20b/ws", "/api/rooms/abcdefghijklm/ws", "/api/other"])(
	"answers 404 to %s",
	async (path) => expect((await request(path)).status).toBe(404),
);

it("answers ping without waking the room", async () => {
	const a = await connect("/api/rooms/r5/ws");
	expect(await a.nextText("ping")).toBe("pong");
});
```

- [x] **Step 2: Watch them fail**

Run: `pnpm test`
Expected: FAIL, because `Room` does not exist.

- [x] **Step 3: Implement**

- `parseRoomId`: normalize, then test the pattern.
- `index.ts`: check the path and answer 404 when `decodeURIComponent` throws. Answer 426 without `Upgrade`, and 429 beyond `JOIN_LIMIT`. The limit's key is `CF-Connecting-IP`.
- `room.ts`: use `ctx.acceptWebSocket`. Count the sockets in `ctx.getWebSockets()` whose `readyState` is `OPEN` each time, and keep no count in memory. Answer `ping` with `pong` automatically.
- In `webSocketClose`, close the socket, then tell everyone.
- `cloudflare.config.ts`: `exports: { Room: exports.durableObject({ storage: "sqlite" }) }` and `env: { JOIN_LIMIT: bindings.rateLimit({ namespace: "1001", simple: { limit: 120, period: 60 } }) }`.

- [x] **Step 4: Make sure everything passes, then commit**

Run: `pnpm check && pnpm test`
Expected: all PASS.

### Task 3: A page that shows the connection

**Files:**
- Modify: `src/web/App.svelte`, `src/web/app.css`
- Create: `playwright.config.ts`, `e2e/connect.spec.ts`

**Interfaces:**
- Consumes: `GET /api/rooms/:id/ws`, `ServerMessage`, `ping` and `pong`
- Produces: the page at `/rooms/:id`, with the number of connections and the median round trip of 20 pings

- [x] **Step 1: Write failing tests**

Set `webServer` in `playwright.config.ts` to `pnpm dev`. Let the environment variable `E2E_BASE_URL` replace `baseURL`, and do not start `webServer` in that case.

```ts
test("two people see each other arrive and leave", async ({ browser }) => {
	const room = `/rooms/e2e-${Math.random().toString(36).slice(2, 8)}`;
	const a = await (await browser.newContext()).newPage();
	const b = await (await browser.newContext()).newPage();
	await a.goto(room);
	await expect(a.getByText("1 connected")).toBeVisible();
	await b.goto(room);
	await expect(a.getByText("2 connected")).toBeVisible();
	await b.close();
	await expect(a.getByText("1 connected")).toBeVisible();
});

test("a room link survives a reload", async ({ page }) => {
	await page.goto("/rooms/reload");
	await page.reload();
	await expect(page.getByText("1 connected")).toBeVisible();
});

test("shows the round trip time", async ({ page }) => {
	await page.goto("/rooms/rtt");
	await expect(page.getByTestId("rtt")).toHaveText(/^\d+ ms$/);
});
```

- [x] **Step 2: Watch them fail**

Run: `pnpm exec playwright install chromium && pnpm exec playwright test`
Expected: FAIL, because `1 connected` is not found.

- [x] **Step 3: Implement the page**

Take the room ID from `location.pathname` and connect. At `/`, show `Open a room URL to connect.` Measure the round trips one after another with `performance.now()`. Reconnecting comes in the fourth pull request, so leave it out.

- [x] **Step 4: Make sure everything passes, then commit**

Run: `pnpm check && pnpm test && pnpm exec playwright test`
Expected: all PASS.

### Task 4: Deployment and previews

**Files:**
- Modify: `README.md`, `docs/architecture.md`

**Interfaces:**
- Consumes: the commands and the page from tasks 1 to 3

- [x] **Step 1: Get the user's approval**

Both of these change the user's accounts. Do not continue without approval.

- Signing in to Cloudflare and creating a Worker named `planning-poker-cf`.
- Connecting the GitHub repository to Workers Builds, which is done in the Cloudflare dashboard.

- [x] **Step 2: Deploy from the local machine**

Run: `pnpm cf deploy`
Expected: it prints `https://planning-poker-cf.<subdomain>.workers.dev`.

- [x] **Step 3: Test the deployed site**

Run: `E2E_BASE_URL=<the printed URL> pnpm exec playwright test`
Expected: all PASS.

- [x] **Step 4: Measure the response time**

Open the deployed page from Japan and record the round trip for 3 new rooms. If the median is over 100 ms, find out whether `locationHint` works before going on.

- [x] **Step 5: Connect Workers Builds**

| Item | Value |
|---|---|
| Production branch | `main` |
| Build command | `pnpm check && pnpm test` |
| Deploy command | `pnpm cf deploy` |
| Preview command | `pnpm cf previews deploy` |

The build environment may not have a browser, so Playwright runs locally and not in CI.

- [x] **Step 6: Make sure previews are separate from production**

Create a pull request and open the same room ID in the preview and in production.
Expected: both show `1 connected`.

If `cf previews deploy` does not work, record the error and consider creating previews from GitHub Actions.

- [x] **Step 7: Write down the results and commit**

Add the commands and the URL to `README.md`, and the measurements to `architecture.md`.
