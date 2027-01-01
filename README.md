# planning-poker-cf

Cloudflareだけで動くプランニングポーカーです。https://poker.pipepasta.com で公開しています。

ログインは不要です。リンクを共有すれば、投票、公開、集計、タイマー、リアクションを全員で使えます。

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
