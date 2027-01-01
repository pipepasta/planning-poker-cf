# Operations

## Settings outside this repository

Two rules for the `pipepasta.com` zone are set in Cloudflare by hand. Deploying does not create or change them.

**Rate limiting rule.** The free plan allows one.

| Item | Value |
|---|---|
| Condition | URI path starts with `/api/rooms/` |
| Counted by | IP address |
| Limit | 100 requests in 10 seconds |
| Action | Block for 10 seconds |

The free plan cannot filter by hostname. The rule also applies to `/api/rooms/` on any other site under `pipepasta.com`. It does not cover `workers.dev`, so `workersDev` stays `false` in `cloudflare.config.ts`.

**Redirect rule.** Sends `http://poker.pipepasta.com` to `https://` with status 301, keeping the path and query.

Workers Builds is connected to the GitHub repository in the dashboard with these settings:

| Item | Value |
|---|---|
| Production branch | `main` |
| Build command | `pnpm check && pnpm test` |
| Deploy command | `pnpm cf deploy` |
| Preview command | `pnpm cf previews deploy` |

The browser tests are not part of the build. Run them locally.

## Test production

```sh
E2E_BASE_URL=https://poker.pipepasta.com pnpm test:e2e
```

The tests create more than 20 rooms. A second run within a minute can hit the limit on new rooms.

## Switch back to the old app

Delete this section once the old app is stopped.

1. Remove `domains` from `cloudflare.config.ts` and deploy. Check that the custom domain is gone. If it is not, remove it in the Cloudflare dashboard.
2. Create a CNAME record for `poker.pipepasta.com` with the value `474a5dfcf17fc1bf.vercel-dns-017.com`. Turn the proxy off and set the TTL to automatic.
