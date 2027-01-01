# planning-poker-cf

Cloudflareだけで動くプランニングポーカーです。現行アプリ（https://poker.pipepasta.com）を置き換えるために、一から作っています。

投票、公開、集計、タイマー、リアクションなど、現行アプリの機能を使えます。演出はこれから作ります。

- 試用URL: https://planning-poker-cf.norte10y-github.workers.dev/rooms/test
- [技術選定とアーキテクチャ](docs/architecture.md)
- [詳細設計](docs/detailed-design.md)

## 開発

Node.js 24とpnpmを使います。

| コマンド | 内容 |
|---|---|
| `pnpm install` | 依存パッケージを入れる |
| `pnpm dev` | 開発サーバーを起動する |
| `pnpm check` | 型、lint、整形を検査する |
| `pnpm format` | 整形する |
| `pnpm test` | Workers実行環境でテストする |
| `pnpm test:e2e` | ブラウザでテストする。初回は`pnpm exec playwright install chromium`が必要 |

デプロイ済みの環境をテストするには、`E2E_BASE_URL`にURLを指定して`pnpm test:e2e`を実行します。

## デプロイ

| コマンド | 内容 |
|---|---|
| `pnpm run deploy` | 本番に出す |
| `pnpm cf previews deploy` | 今のブランチのプレビューを作る。部屋は本番と分かれる |
