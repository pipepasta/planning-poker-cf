# Cutover and rollback

`poker.pipepasta.com` was switched from the old app on Vercel to this app on 2027-01-01. All the steps below are done. The domain had no DNS record for 9 seconds.

## Steps taken

1. Create the WAF rate limiting rule. The free plan allows one.

	| Item | Value |
	|---|---|
	| Condition | URI path starts with `/api/rooms/` |
	| Counted by | IP address |
	| Limit | 100 requests in 10 seconds |
	| Action | Block for 10 seconds |

	The free plan cannot filter by hostname. The rule also applies to `/api/rooms/` on any other site under `pipepasta.com`.

2. Prepare a pull request that adds the domain to `cloudflare.config.ts`. Do not merge it yet.

	```ts
	domains: ["poker.pipepasta.com"],
	```

3. Delete the CNAME record of `poker.pipepasta.com`. A custom domain cannot be registered while one exists.
4. Run `pnpm cf deploy` from that branch at once. It registers the domain and its DNS record. Waiting for the automatic build would take longer.
5. Test the new site.

	```sh
	E2E_BASE_URL=https://poker.pipepasta.com pnpm test:e2e
	```

6. Merge the pull request.
7. Set `workersDev` to `false`, because the WAF rule does not cover `workers.dev`. Previews stay available through `previewUrls`.
8. Add a redirect rule from `http://` to `https://` for `poker.pipepasta.com` only.

## Roll back

The old app still runs, so restoring its DNS record brings it back.

1. Remove `domains` from `cloudflare.config.ts` and deploy. Check that the custom domain is gone. If it is not, remove it in the Cloudflare dashboard.
2. Create a CNAME record for `poker.pipepasta.com` with the value `474a5dfcf17fc1bf.vercel-dns-017.com`. Turn the proxy off and set the TTL to automatic.

## What people notice after the switch

- Everyone enters their name and picks their theme again, once.
- A tab that still has the old app open stays connected to it until it is reloaded.
- Old `/rooms/<room ID>` links open the room with the same ID here. An ID with characters that are no longer allowed shows an explanation.
- Old `/login` links lead to the home page.

## Clean up

If nothing goes wrong for about two weeks, stop the old app on Vercel, AWS, and Supabase. Archive its repositories instead of deleting them.
