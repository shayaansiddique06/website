# Growth Challenge handoff for Ploy

The public route is `/yolo/leaderboard/`. The branch starts empty. It contains no enrolled accounts, private attribution map, OAuth credentials, or scheduled tasks running against a live project. Leave the static setting in place until a complete test passes.

## What Ploy owns

1. Confirm the participating networks, permitted use of metrics, campaign window, and approved scoring with Millennium. Enroll only consenting participants. Assign a stable public alias, a unique campaign value and the authorized publisher accounts. Use the same alias and campaign throughout. Keep the mapping private.
2. Connect the networks once with the appropriate approved APIs. Handle token refresh, revocation, pagination, quotas and bounded retries server-side. Discover campaign posts by the approved publishing workflow, unique link or campaign marker and enrolled account. A post on a shared account needs an unambiguous owner. Use separate logical account keys for those assignments.
3. Serve the private feed below from a fixed HTTPS URL. Generate it automatically from the connected platforms. No spreadsheet, manual post-by-post entry or hourly Git commits are required. Keep a private record of post IDs and counters for reconciliation. Log collection failures without tokens, URLs or post text.
4. Set up the database, function and schedule only after authorization. Run the staging checks and enable public reads as a separate release step. Assign an operator to handle stale data or revoked access.

## Data flow

Each hour, the collector reads a complete set of current likes and views for eligible posts during the challenge. It replaces cumulative counters, so reading the same video every hour never adds it again. The SQL function joins those counts with waitlist rows at the same UTC cutoff and atomically replaces one snapshot. Replayed or out-of-order cutoffs cannot overwrite newer results. A failed collection leaves the previous timestamp and snapshot intact.

The browser receives only `asOf` plus rows of `alias`, `signups`, `likes` and `views`. It calculates points in hundredths using 100 points per signup, 1 per like and 0.01 per view. Equal scores share a rank. Do not use rank alone for hiring decisions.

### Signup attribution

Use the site's existing direct link to `/yolo/` with `utm_source=gtm_trial`, `utm_medium=organic_social` and the participant's exact `utm_campaign`. Preserve the query string through any redirects. The signup page reads the query on the page where the form is submitted. A later untagged visit may lose attribution.

Only the existing `waitlist.signups` table is read. The unique email key prevents a second active registration from taking credit. The query counts matching accepted rows from the inclusive start through the exclusive cutoff, excluding dead addresses and IDs in `waitlist.growth_exclusions`. A removed signup drops out on the next update. Rejoining after deletion can create a new record. A saved address does not prove mailbox ownership, a distinct human or organic acquisition. Confirm how Millennium wants test traffic, self-referrals and abuse filtered before launch. Apply trusted exclusion rules privately. Never expose signup records or emails.

### Private feed contract

The function requests `GET GROWTH_FEED_URL` with a dedicated bearer token. Use an HTTPS endpoint with no query string, redirects or URL credentials. This is an interface for Ploy to implement. No third-party endpoint is assumed. The example uses synthetic data.

```json
{
  "asOf": "2030-01-03T00:00:00Z",
  "complete": true,
  "accounts": [
    {
      "account": "network:publisher-a",
      "complete": true,
      "posts": [
        {"key":"network:post-1","publishedAt":"2030-01-02T10:00:00Z","campaign":"example-a","eligible":true,"likes":20,"views":500}
      ]
    }
  ]
}
```

- Return every enrolled account exactly once. Include an empty posts array for an account with verified zero activity. Never report a missing permission or unavailable metric as zero. Mark the run incomplete on missing pages or accounts. Use globally unique, network-prefixed post keys.
- Only mark a post eligible if attribution and organic status are established. Report cumulative native like and view counts as nonnegative integers. Do not substitute reach, impressions or clicks for views. Do not pass captions, profiles or tokens. Use comparable metric definitions or limit the competition to comparable channels.
- Use whole-second UTC timestamps and an hourly cutoff no more than 15 minutes old. The collector takes posts published from the start up to, but excluding, that cutoff. Finish with a final snapshot at the exact approved end. Stop polling afterward. Do not use later lifetime totals to reconstruct a historical cutoff.
- The optional [TikTok adapter](./tiktok.mjs) implements the authorized [video list endpoint](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-list/) with pagination. If this network is chosen, Ploy supplies the token manager and eligibility check. See [TikTok authorization and refresh](https://developers.tiktok.com/docs/en/oauth-user-access-token-management). Other networks need their own approved connectors. No network has been selected or authorized by this branch.

## Opt-in setup

1. In an isolated staging project with the existing waitlist schema, review and apply [install.sql](./install.sql). It creates the snapshot, optional exclusion table and service-only functions. No signup form or mail configuration changes are required. Use a fresh snapshot for each challenge.
2. Set server-only Edge Function secrets. `GROWTH_CHALLENGE` is private JSON in the shape below. Use approved aliases from `sync.mjs`. Replace all synthetic values. Choose hour-aligned UTC boundaries.

```json
{
  "start":"2030-01-01T00:00:00Z",
  "end":"2030-02-01T00:00:00Z",
  "members":[{"alias":"Arc","campaign":"example-a","accounts":["network:publisher-a"]}]
}
```

   Set `GROWTH_FEED_URL`, `GROWTH_FEED_KEY`, and a dedicated random `GROWTH_CRON_SECRET` of at least 32 characters. Keep `GROWTH_PUBLIC=false`. Store the same dedicated cron secret in Supabase Vault as `growth_cron_secret`. Do not reuse the waitlist secret. Configure secrets in the project’s secure settings, never in source control or browser code.

3. Deploy only the `growth-challenge` function to the approved project. GET serves the empty board unless public reads are enabled. POST requires `x-growth-cron` and ignores the request body. The server fetches the feed and uses the project's existing server-side Supabase credentials. Test with a controlled feed and local fixture rows, without submitting a real form.
4. Check the configured waitlist function URL points to that same project. Apply [schedule.sql](./schedule.sql) to invoke the function at minute 5 each hour UTC using [Supabase Cron, pg_net and Vault](https://supabase.com/docs/guides/functions/schedule-functions). Have the provider prepare the hourly cutoff before the job. Monitor HTTP failures and snapshot age separately from cron execution. Investigate an in-window cutoff older than 75 minutes. Check final collection at the end boundary.
5. With release approval, verify the aggregate by calling the service-only `growth_read` function privately. Enable `GROWTH_PUBLIC=true` and switch the board script attribute in `yolo/leaderboard/index.html` from `data-source="static"` to `data-source="hourly"`. Verify the endpoint in `board.js` matches the approved project. The open board reads on load and at minute 7 each hour UTC. A hidden tab catches up on return. Ensure each environment uses the matching project. Public alias data can be copied by anyone.
6. To disable, set `GROWTH_PUBLIC=false`, unschedule only `growth-challenge-hourly` using the command in schedule.sql, and revert to the empty static feed. Rotate or revoke access on withdrawal and clear any obsolete snapshot before re-enabling public reads.

## Checks

Run `node --test supabase/tests/growth.test.mjs` with Node 22 or later. The isolated PostgreSQL check is `node supabase/tests/growth-db.mjs` with the test-only dependency `@electric-sql/pglite@0.3.14` available. The test database is ephemeral. Cron and network extensions are simulated. These checks never call live accounts.

For staging, verify a new tagged signup, a duplicate across campaigns, an unknown or missing tag, excluded traffic and the time boundaries. Check two consecutive complete pulls, a retry, one missing account, expired access and a failed provider. One eligible signup, 20 likes and 500 views must yield 125 points. Inspect the public response for aliases and counts only.
