# Multi-user support

Cairn now serves multiple GitHub accounts. Each signed-in login owns its own tokens, caches, snapshots, digests, settings, Slack config, push devices and public profile; scheduled jobs and webhooks operate across every stored login without exposing one account's data to another.

## Context

ADR 0004 added GitHub OAuth for one account: the token lived only in a signed cookie, `githubUser` in `cairn.config.json` selected the repos, and scheduled Slack, push and snapshot work all shared one global token and one global snapshot key. That cannot support two people using the same deployment: the second login would see the first's dashboard, public surfaces would publish whichever account `githubUser` named, and one account's cron failure would block another's.

## Decision

### Identity and sessions

- `/auth/callback` exchanges the code, resolves the viewer login from GitHub, saves the token under the canonical login, then writes a signed session carrying `{ token, login, iat, exp }`. The existing opaque signed `cairn_session` cookie shape is preserved for the iOS client; `.app=1` still returns `cairn://auth?session=<signed session>`, now naming the login.
- Legacy `{ token }` sessions without a `login` claim stay accepted. On use, `resolveSessionLogin` resolves the login with GitHub and stores the token under that login. Explicit login claims are lowercased and saved if the token store has no entry yet.
- Pages require a session and redirect to `/login` when signed out; `/api/*` returns 401. `/login`, the public profile and card routes and the signed webhook endpoint are the only unauthenticated surfaces.

### Encrypted token store

- GitHub tokens are encrypted at rest with AES-GCM (random 12-byte IV, base64url payload) and stored in Workers KV under `cairn:github-token:<login>`, with the login list at `cairn:github-token:index`. Local Node runs fall back to `github-token-<safe>.json` and `github-token-index.json` with mode `0600`.
- Key material is `CAIRN_TOKEN_KEY` when set, otherwise `cairn-token:<SESSION_SECRET>`, hashed with SHA-256 before AES-GCM import. Rotating the key makes stored tokens undecryptable until each login signs in again.
- Tokens are never returned by settings, logs, error text or push registrations. Failures redact the token (and Slack webhook) before logging. Push registrations store devices and sent keys only and read the login's encrypted token when evaluating events.
- Legacy `cairn:github-token` / `github-token.json` records are read only for migration. The first scheduled refresh resolves the legacy token to its login with `viewerLogin`, saves the encrypted per-login entry, then clears the legacy record. `recordGitHubToken` remains for compatibility and writes an encrypted legacy record only.

### Per-login isolation

Every account-scoped key and in-memory memo includes the lowercased login; no cache is shared across logins. This covers tracked-repo records and GitHub pulls/contribution caches, dashboard memos and snapshots (`dashboard-snapshot:v2:<login>`), all-time and year memos, flow and year data, digest narratives (`cairn:digest-narrative:<login>:<weekStart>:<generation>`), settings, check-ins, push registrations (`cairn:push:<login>`, index `cairn:push:index`), Slack config and markers (`cairn:slack:config:<login>`, `cairn:slack:last-sent:<login>`), public snapshots and cards. Tracking records live at `cairn:tracked-repos:<login>` with index `cairn:tracked-repos:index`.
Legacy unnamespaced Slack config and marker migrate only when exactly one stored login exists. A legacy global snapshot is not served to signed-out public requests.

### Public route shapes

- `/u/<login>` is the signed-out profile page and `/u/<login>.png` its 1200×630 card. A login with a snapshot or stored token but no usable snapshot reads as cold; a login Cairn has never stored or a malformed login returns 404. The card also returns 404 when the snapshot is cold or shows zero public landed work.
- `/badge.svg`, `/card/streak.svg`, `/card/alltime.svg`, `/share/today.png`, `/share/week.png` and `/year/<YYYY>.png` accept `?login=<login>` to read that login's warmed snapshot. Signed-in requests without `login` use the session login. Signed-out requests without `login` render an empty placeholder (badge/card) or return 404 (share/year) and never fall back to a global snapshot.
- `/u/<login>/year/<YYYY>.png` and `/year/<YYYY>.png?login=<login>` render the year card from live, public-only year data using the login's stored token; without a stored token they return 404. Years outside 2008–2100 return 404, unverifiable sessions return 401, and render/upstream failures return 502.
- Public surfaces filter through `publicDashboard` and `publicRepos` from the login's snapshot. Pulls, days, weeks, totals, tracked repos and goals are restricted to public repositories, all-time totals are omitted, and missing `publicRepos` fails closed (cold profile, placeholder badge/card, 404 card). GitHub repo visibility defaults to private when omitted.
- `githubUser` and the configured-login allowlist are removed from auth, tracked repos, contributions, profile and public data. Older config files with the field still parse and the field is ignored.

### Scheduled refresh, Slack, push and webhooks

- `wrangler.jsonc` keeps three crons: hourly `0 * * * *` for push checks over every login with devices, nightly `0 3 * * *` for snapshot refresh over every stored login token, and `0 8 * * *` for Slack digests. `refreshSnapshots` also migrates a legacy token when present, skips logins with no token, runs with bounded concurrency (default 3, clamped 1–10), clears that login's dashboard/all-time/year memos, force-refreshes its dashboard, redacts tokens from failures and isolates one login's failure from the rest.
- `runSlackDigests` iterates the stored logins, reads each login's token, config and marker, migrates legacy Slack config only when a single login is known, isolates failures and redacts secrets. `runPushChecks` iterates push index logins and reads each encrypted token.
- `POST /api/github/webhook` verifies GitHub's `X-Hub-Signature-256` HMAC-SHA256 signature against `GITHUB_WEBHOOK_SECRET` in constant time. Missing secret returns 500; wrong method 405; invalid or missing signature 401; `ping` returns 200. Only `pull_request` events with action `closed` and `pull_request.merged === true` act: `loginsTrackingRepo(repo)` finds logins whose tracked record matches the repo's full name or owner, and only those logins have their dashboard/all-time/year memos, GitHub login caches, snapshot and repo pulls cleared. No global invalidation.
- `scripts/install-webhooks.ts` creates or updates the `pull_request` webhook per repo (`--repo owner/name`, repeatable) or across the signed-in user's repos (`--all`), with `--dry-run`, `--url` and `--secret-file`. The secret comes from `GITHUB_WEBHOOK_SECRET` in the environment or `.dev.vars`.

## Considered Options

- Keep one global token and filter by session: simple, but cron jobs cannot refresh other logins and a shared cache key can leak private data on any miss. Rejected.
- Store tokens in a new D1 user table: gives queries and transactions, but adds a binding, migrations and operational surface for data that fits in KV with an index. Rejected for now.
- Encrypt only on Workers KV and leave files plaintext: local dev would differ from production and tests would not exercise encryption. Rejected.
- Invalidate every login's caches on any merged PR: easy, but a webhook for one repo forces every user cold and lets activity be inferred from timing. Rejected in favour of owner/repo→tracking-login matching.
- Keep `githubUser` allowlisting profiles: prevents arbitrary profiles but hard-codes a single owner. Rejected; unknown logins 404 through the store.

## Consequences

- Production must set `CAIRN_TOKEN_KEY` to a stable secret. Deploying without it derives the key from `SESSION_SECRET`, and changing either later signs users out of background jobs until they sign in again.
- Existing deployments need `GITHUB_WEBHOOK_SECRET` plus the webhook installed on repos for live invalidation. Until then the hourly/nightly crons still refresh every stored login.
- The first nightly run migrates a legacy GitHub token; legacy sessions migrate on first request. Legacy Slack config migrates only for a single-login deployment, and legacy global snapshots are never exposed publicly.
- Scheduled refresh cost grows with the number of stored logins; bounded concurrency caps simultaneous GitHub reads per cron invoke.
- Public surfaces now publish only public repositories. A private-only account gets a cold profile and 404 profile card; its share/year cards can still render zero totals.
- Each login's token, caches and jobs are isolated by login key; a failure or logout for one account does not clear or block another.
