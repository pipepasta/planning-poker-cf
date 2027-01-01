# planning-poker-cf

Planning poker that runs entirely on Cloudflare. It is live at https://poker.pipepasta.com.

There is no sign-in. Share a link, and everyone in the room can vote, reveal, see the result, use the timer, and send reactions.

- [Technology choices and architecture](docs/architecture.md)
- [Detailed design](docs/detailed-design.md)
- [Cutover and rollback](docs/cutover.md)

## Development

You need Node.js 24 and pnpm.

| Command | What it does |
|---|---|
| `pnpm install` | Installs the dependencies |
| `pnpm dev` | Starts the development server |
| `pnpm check` | Checks types, lint, and formatting |
| `pnpm format` | Formats the code |
| `pnpm test` | Runs the tests, with the Worker code in the Workers runtime |
| `pnpm test:e2e` | Builds the app and tests it in a browser. Run `pnpm exec playwright install chromium` once first |

To test a deployed environment, set `E2E_BASE_URL` to its URL and run `pnpm test:e2e`.

## Deployment

A merge to `main` deploys to production. A push to a pull request creates a preview. Workers Builds runs both.

| Command | What it does |
|---|---|
| `pnpm run deploy` | Deploys to production by hand |
| `pnpm cf previews deploy` | Creates a preview of the current branch. Its rooms are separate from production |
