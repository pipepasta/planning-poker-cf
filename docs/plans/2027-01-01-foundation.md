# 土台とデプロイ 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `workers.dev`で空の部屋に2人がつながり、互いの接続を画面で確認できる状態にする。

**Architecture:** 1つのWorkerが静的アセットとWebSocketの入口を持ち、部屋ごとのDurable Objectへ渡す。このPRの部屋は接続数だけを知らせ、投票と保存は持たない。部屋の中身は3つ目のPRで置き換える。

**Tech Stack:** Vite+ 1.12、`cf` 1.4、`@cloudflare/vite-plugin` 2.2、Svelte 5.64、Tailwind CSS 4.3、TypeScript 7.1、Vitest 5.1、`@cloudflare/vitest-plugin` 1.13、Playwright 1.66

**Spec:** [アーキテクチャ](../architecture.md)、[詳細設計](../detailed-design.md)

## Global Constraints

- Cloudflare以外の外部サービスを、実行時に使わない。
- 設定は`cloudflare.config.ts`に書く。wranglerの設定ファイルは作らない。
- 部屋IDは、NFCに正規化して`^[\p{L}\p{N}_-]{1,12}$`に一致するものだけを受け付ける。
- Durable Objectには`exports.Room`で接続し、`locationHint: "apac-ne"`を付ける。名前付きのバインディングは、プレビューで本番の部屋につながるので使わない。
- 画面の文言は英語にする。
- パッケージ管理はpnpm。
- 旧アプリ、`poker.pipepasta.com`、DNSには触れない。
- デプロイとCloudflareの設定変更は、利用者の確認を得てから行う。

## Review Focus

- 部屋IDが日本語でURLエンコードされている。同じ部屋につながるべき（タスク2）。
- 部屋IDの`%`の並びが壊れている。例外ではなく404を返すべき（タスク2）。
- 休止した部屋に新しい人が入る。前からいた人も数に含まれるべき（タスク2）。
- `/rooms/abc`を直接開く、または再読み込みする。404ではなく部屋の画面が出るべき（タスク3）。
- タブを閉じる。残った人の表示から1人減るべき（タスク3）。

## ファイル

| ファイル                                      | 役割                               |
| --------------------------------------------- | ---------------------------------- |
| `cloudflare.config.ts`                        | Workerの設定                       |
| `vite.config.ts`                              | ビルド、lint、整形                 |
| `vitest.config.ts`                            | Workers実行環境でのテスト          |
| `tsconfig.json`、`src/web/tsconfig.json`      | Worker用と画面用の型設定           |
| `src/shared/protocol.ts`                      | 部屋IDの検証、このPRのメッセージ型 |
| `src/worker/index.ts`                         | 経路と接続数の制限                 |
| `src/worker/room.ts`                          | 接続を数えるDurable Object         |
| `src/web/main.ts`、`App.svelte`、`app.css`    | 接続を確かめる画面                 |
| `tests/worker.test.ts`                        | WorkerとDurable Objectのテスト     |
| `e2e/connect.spec.ts`、`playwright.config.ts` | 2つのブラウザでの確認              |

---

### Task 1: 開発の土台

**Files:**

- Create: 上の表の設定ファイル、`package.json`、`index.html`、`.gitignore`、`src/web/*`、`src/worker/index.ts`

**Interfaces:**

- Produces: コマンド`pnpm dev`、`pnpm check`、`pnpm test`、`pnpm build`

- [ ] **Step 1: 雛形を作る**

一時フォルダで`npx cf@1.4.0 init planning-poker-cf --package-manager pnpm`を実行し、生成された設定を移す。既存の`README.md`と`docs/`は残す。`WORLD`のバインディングと見本のテストは消す。

- [ ] **Step 2: 画面の道具を足す**

依存: `svelte`、`valibot`。開発用の依存: `@sveltejs/vite-plugin-svelte`、`@sveltejs/ts-content-mapper`、`svelte-check`、`tailwindcss`、`@tailwindcss/vite`、`@playwright/test`。

Svelteを標準の道具で扱うには、次の設定が要る。

- `vite.config.ts`: `plugins: [svelte(), tailwindcss(), cloudflare()]`
- `vite.config.ts`の`fmt`: `{ useTabs: true, svelte: true }`。ないと`.svelte`が整形されない。
- `vite.config.ts`の`lint.globals`: `$state`、`$props`、`$derived`、`$effect`を`"readonly"`。ないと`no-undef`になる。
- `src/web/tsconfig.json`: 最上位に`"contentMappers": [{ "package": "@sveltejs/ts-content-mapper" }]`。ないと型検査が失敗する。`lib`に`dom`と`dom.iterable`を加える。

- [ ] **Step 3: Workerの設定を書く**

`cloudflare.config.ts`の値:

```ts
name: "planning-poker-cf",
assets: { notFoundHandling: "single-page-application" },
workersDev: true,
previewUrls: true,
observability: { enabled: true },
```

- [ ] **Step 4: `pnpm check`に検査をまとめる**

`cf workers types && vp check && svelte-check --tsconfig src/web/tsconfig.json`とする。

- [ ] **Step 5: 検査が型エラーを見つけることを確かめる**

`App.svelte`に`const x: string = 1;`を一時的に入れ、`pnpm check`を実行する。
Expected: `Type 'number' is not assignable to type 'string'`で失敗する。確かめたら消す。

- [ ] **Step 6: 通ることを確かめてコミットする**

Run: `pnpm check && pnpm build`
Expected: どちらも終了コード0。`.cloudflare/output/`に`bundle`と`assets`ができる。

```bash
git add -A && git commit -m "chore: 開発の土台を追加"
```

### Task 2: 部屋への接続

**Files:**

- Create: `src/shared/protocol.ts`、`src/worker/room.ts`
- Modify: `src/worker/index.ts`、`cloudflare.config.ts`
- Test: `tests/worker.test.ts`

**Interfaces:**

- Produces:
  - `parseRoomId(raw: string): RoomId | null`。URLデコード済みの文字列を受け取る。`RoomId`はブランド型。
  - `type ServerMessage = { t: "online"; count: number }`。このPRだけの仮の型。
  - `class Room extends DurableObject`
  - `GET /api/rooms/:id/ws`

- [ ] **Step 1: 失敗するテストを書く**

`connect(path)`は、`exports.default.fetch`に`Upgrade: websocket`を付けて呼び、受信した`ServerMessage`を配列にためる補助関数とする。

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

it.each([
	"/api/rooms/%E0%A4%A/ws",
	"/api/rooms/a%20b/ws",
	"/api/rooms/abcdefghijklm/ws",
	"/api/other",
])("answers 404 to %s", async (path) => expect((await request(path)).status).toBe(404));

it("answers ping without waking the room", async () => {
	const a = await connect("/api/rooms/r5/ws");
	expect(await a.nextText("ping")).toBe("pong");
});
```

- [ ] **Step 2: 失敗を確かめる**

Run: `pnpm test`
Expected: FAIL。`Room`が存在しない。

- [ ] **Step 3: 実装する**

- `parseRoomId`: 正規化してから正規表現で調べる。
- `index.ts`: 経路を調べ、`decodeURIComponent`の例外を404にする。`Upgrade`がなければ426、`JOIN_LIMIT`を超えたら429を返す。制限のキーは`CF-Connecting-IP`。
- `room.ts`: `ctx.acceptWebSocket`を使う。数は`ctx.getWebSockets()`のうち`readyState`が`OPEN`のものから毎回求め、メモリに持たない。自動応答は`ping`に`pong`。
- `webSocketClose`では、受け取った接続を閉じてから全員に知らせる。
- `cloudflare.config.ts`: `exports: { Room: exports.durableObject({ storage: "sqlite" }) }`と、`env: { JOIN_LIMIT: bindings.rateLimit({ namespace: "1001", simple: { limit: 120, period: 60 } }) }`。

- [ ] **Step 4: 通ることを確かめてコミットする**

Run: `pnpm check && pnpm test`
Expected: 全件PASS。

```bash
git add -A && git commit -m "feat: 部屋ごとのWebSocket接続を追加"
```

### Task 3: 接続を確かめる画面

**Files:**

- Modify: `src/web/App.svelte`、`src/web/app.css`
- Create: `playwright.config.ts`、`e2e/connect.spec.ts`

**Interfaces:**

- Consumes: `GET /api/rooms/:id/ws`、`ServerMessage`、`ping` / `pong`
- Produces: `/rooms/:id`の画面。接続数と、`ping`を20回送った往復時間の中央値を表示する

- [ ] **Step 1: 失敗するテストを書く**

`playwright.config.ts`の`webServer`は`pnpm dev`とし、`baseURL`は環境変数`E2E_BASE_URL`で差し替えられるようにする。差し替えた時は`webServer`を起動しない。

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

- [ ] **Step 2: 失敗を確かめる**

Run: `pnpm exec playwright install chromium && pnpm exec playwright test`
Expected: FAIL。`1 connected`が見つからない。

- [ ] **Step 3: 画面を実装する**

`location.pathname`から部屋IDを取り、接続する。`/`では`Open a room URL to connect.`と表示する。往復時間は`performance.now()`で1回ずつ順に測る。再接続は4つ目のPRで作るので、ここでは入れない。

- [ ] **Step 4: 通ることを確かめてコミットする**

Run: `pnpm check && pnpm test && pnpm exec playwright test`
Expected: 全件PASS。

```bash
git add -A && git commit -m "feat: 接続を確かめる画面を追加"
```

### Task 4: デプロイとプレビュー

**Files:**

- Modify: `README.md`、`docs/architecture.md`

**Interfaces:**

- Consumes: タスク1から3のコマンドと画面

- [ ] **Step 1: 利用者の確認を得る**

次の2つは利用者のアカウントに変更を加える。確認を得るまで進めない。

- Cloudflareへのログインと、`planning-poker-cf`というWorkerの作成。
- GitHubリポジトリとWorkers Buildsの連携。Cloudflareの管理画面での操作が必要。

- [ ] **Step 2: 手元からデプロイする**

Run: `pnpm cf deploy`
Expected: `https://planning-poker-cf.<サブドメイン>.workers.dev`が表示される。

- [ ] **Step 3: 本番の環境で確かめる**

Run: `E2E_BASE_URL=<表示されたURL> pnpm exec playwright test`
Expected: 全件PASS。

- [ ] **Step 4: 応答時間を測る**

デプロイした画面を日本の回線で開き、新しい部屋3つの往復時間を記録する。中央値が100msを超えたら、`locationHint`が効いているかを調べてから先へ進む。

- [ ] **Step 5: Workers Buildsをつなぐ**

| 項目            | 値                        |
| --------------- | ------------------------- |
| 本番のブランチ  | `main`                    |
| Build command   | `pnpm check && pnpm test` |
| Deploy command  | `pnpm cf deploy`          |
| Preview command | `pnpm cf previews deploy` |

PlaywrightはビルドにブラウザがないことがあるためCIに含めず、手元で実行する。

- [ ] **Step 6: プレビューが本番と分かれていることを確かめる**

PRを作り、プレビューと本番で同じ部屋IDを開く。
Expected: どちらも`1 connected`のまま。

`cf previews deploy`が使えなければ、エラーを記録し、プレビューをGitHub Actionsから作る案を検討する。

- [ ] **Step 7: 結果を書いてコミットする**

`README.md`に開発コマンドとURL、`architecture.md`の「まだ確かめていないこと」に測定結果を書く。

```bash
git add -A && git commit -m "docs: デプロイの手順と測定結果を追加"
```
