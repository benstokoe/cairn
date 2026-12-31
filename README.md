<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/logo/b-bars/lockup-dark.svg">
    <img src="design/logo/b-bars/lockup-light.svg" alt="cairn" width="320">
  </picture>
</p>

# cairn

A private dashboard for how much software you have actually shipped, measured from GitHub alone.
Pull requests merged today, the lines they landed, a 12-week history, and your streak — so the work behind the scenes becomes visible.

![Today view](docs/screenshots/today.png)

## What it does

- **Today** — PRs merged today as the headline, a landed-lines receipt beneath, a 12-week activity heatmap, the day's merges, and a per-repo breakdown. A quiet day reads as "Quiet day — nothing landed", with the week so far instead of a warning.
- **History** — a 12-week day grid you can click, per-day merged PRs, weekly bars, and a per-repo breakdown of the window.
- **Flow** — `/flow` reads flow metrics from GitHub: PRs merged over the last 12 weeks with median and p75 time-to-merge per week and all time, PRs reviewed plus all-time reviews and comments given on other people's PRs with a weekly chart, PR size buckets by landed lines, open PRs authored with age and aging buckets, and PRs waiting on your review. Each section degrades on its own when GitHub is unavailable, with no new storage (see [GLOSSARY.md](GLOSSARY.md)).
- **GitHub only** — every merged pull request into a tracked repo's default branch counts as landed work; lines added by those PRs (excluding lockfiles, generated files and snapshots) are the receipt. Every landed PR counts, whoever or whatever authored it.
- **Contributed repos** — merged PRs Ben authored in repos he does not own also count as landed work, so the dashboard and snapshot reflect open-source and other people's merged PRs. Owned repos keep counting every merged PR; a contributed repo counts only the PRs Ben authored. On **All time**, the By repo card splits owned versus contributed work and tags contributed rows.
- **One API** — the site is the dashboard of record; the JSON API at `/api/today`, `/api/history`, `/api/records`, `/api/milestones` and `POST /api/checkin` feeds it and other clients.
- **Sign in with GitHub** — the site is single-user and private: `/login` starts a GitHub OAuth flow, `/auth/callback` exchanges the code for a token stored only in a signed, httpOnly session cookie, and signing out clears it. Pages redirect to `/login` when signed out; `/api/*` returns 401.
- **Deeper history** — History keeps 12 weeks as the default and adds **All time** (personal bests, month-by-month totals and repo shares). Personal bests cover the best day by PRs, best day by landed lines, best week, best month and longest streak, all computed from every merge Cairn has seen. Click a repo for its own page (`/repo/<name>`), or a day for every PR merged that day (`/day/<YYYY-MM-DD>`).
- **Personal bests** — `/all-time` shows a Personal bests card (best day by PRs and by landed lines, best week, best month, longest streak). Today shows a subtle "New record" callout when today or this week strictly beats a best from earlier history; ties and the first day of history claim nothing (see [GLOSSARY.md](GLOSSARY.md)).
- **Year in review** — `/year/<YYYY>` rolls the calendar year up into PRs, landed lines, repos, best day, best month, top repo, best streak and active days, with a month-by-month chart and per-repo shares, plus a 1200×630 share card at `/year/<YYYY>.png`.
- **Milestones** — `/milestones` tracks cumulative pull request counts, landed lines and streak milestones, with the next one and progress toward it; Today shows a "Milestone" callout when one lands today, otherwise the next milestone. Derived from existing history, no new storage (see [GLOSSARY.md](GLOSSARY.md)).
- **Weekly goal + streak** — Today shows weekly progress against `weeklyGoalPrs` ("18 of 20 PRs"). A streak counts consecutive active days (days with landed work), uncapped, using the time zone, rest days and grace days set in Settings (default `Europe/London`, Saturday and Sunday rest, one grace day per seven). Rest days are skipped without breaking the run; a grace day bridges a quiet non-rest day; neither rest days nor grace days count as active until work lands (see [GLOSSARY.md](GLOSSARY.md)).
- **iPhone widgets** — four Home Screen widgets in the Ops palette, small and medium with light/dark and signed-out/unreachable cold states: Today (PRs merged, lines, streak and a Check in button), Streak (with "At risk" until today's merge lands and the week's dots), Week goal (progress bar and daily bars) and Check-in. The Check in button uses an App Intent to `POST /api/checkin` and refresh widget timelines without opening Cairn. Check-ins are a per-login daily marker and never change Landed Work, Streak or Weekly Goal (see [GLOSSARY.md](GLOSSARY.md)).
- **Per-repo goals** — each tracked repo can carry a goal of PRs merged or landed lines per week or month, set in Settings. Today shows a Per-repo goals card, a repo's page shows its own goal card, and goal cards on Today and the repo page carry a goal line ("12 of 20 PRs this week"). Goals persist per signed-in GitHub login in Workers KV alongside the other Settings (see [GLOSSARY.md](GLOSSARY.md)).
- **Share cards** — server-rendered 1200×630 PNGs at `/share/today.png`, `/share/week.png` and `/year/<YYYY>.png` in the Ops palette, plus Open Graph/Twitter tags so links preview with the card. Cards show totals only, never PR titles or repo names.
- **Public profile** — `/u/<login>` is a shareable, signed-out page for the configured GitHub login (`githubUser` in `cairn.config.json`), showing its public work over the last 12 weeks: PRs, landed lines, this year, active days, streak, best day and month, top repos and recent highlights, with a 1200×630 share card at `/u/<login>.png`. It renders only from the warm snapshot's public repositories, never private repo names, emails or tokens, and any other login returns 404.
- **README badge** — a public shields.io-style SVG at `/badge.svg` showing today's merged PRs (`?stat=prs`, the default) or the current streak (`?stat=streak`), in the Ops palette and crisp in light and dark. Reads the warm snapshot, so it renders without signing in once the dashboard has been opened signed in once.
- **README cards** — two public 800×208 SVG stat cards at `/card/streak.svg` and `/card/alltime.svg` in the Ops palette and crisp in light and dark. The streak card shows the current streak with longest streak, active days and today's PRs; the all-time card shows all-time PRs merged, landed lines, active days and repos. Read the warm snapshot like the badge and show `—` when cold.
- **Compare** — `/compare` puts two months side by side: PRs merged, landed lines, repos with work and active days, with a per-repo breakdown and green/red deltas from A to B. Pick any two months, swap them, and the choice lives in the URL (`/compare?a=2026-10-01..2026-10-31&b=2026-11-01..2026-11-30`). Computed from the all-time snapshot Cairn already holds, clipped to the history it has.
- **Weekly digest** — `/digest` shows last week's numbers plus a short narrative at the top, written from real PR titles and landed lines by Workers AI, cached in Workers KV per week and snapshot generation with a Regenerate button; when the model is unavailable or returns bad copy it falls back to a plain template. `bun run digest` renders the same digest as text/HTML and emails it through Resend when configured.
- **iPhone push notifications** — the SwiftUI client registers its APNs device token per signed-in GitHub login in Workers KV, and an hourly cron sends alerts for a met weekly or per-repo goal, a new record, a crossed milestone, or a streak still open after 20:00 London. Tapping a notification opens Today, Records, Milestones or Settings. It reuses the same goal, record, milestone and streak rules as the app and is inert until APNs credentials are set (see [GLOSSARY.md](GLOSSARY.md)).
- **Slack digest** — Settings takes a Slack incoming webhook URL, a daily or weekly cadence and a Scheduled/Paused switch, and can send a test message. A Cloudflare cron (`0 8 * * *`, 08:00 UTC) posts yesterday's numbers (daily) or the last full Monday-to-Sunday week (weekly, Mondays only): PRs merged, landed lines, streak, weekly goal progress, per-repo goals, PR links and buttons to Cairn. The webhook lives in Workers KV (`cairn:slack:config`), is masked to its last four characters in Settings and never leaves the server; delivery is idempotent via a `cairn:slack:last-sent` marker written only after Slack accepts the post. Scheduled sends need a stored GitHub token (`cairn:github-token`, recorded on sign-in); Send test uses the signed-in session. See [GLOSSARY.md](GLOSSARY.md).
- **Settings** — `/settings` lists every tracked repo with a show/hide switch, a display-name field and a goal editor (measure: PRs merged or landed lines; period: per week or per month; target), plus a **Streak fairness** form: time zone (IANA name, default `Europe/London`), rest days (default Saturday and Sunday), grace days (0–7, default 1) and grace window (1–30 days, default 7, Monday-anchored). Names default to the GitHub repo name; "Use GitHub description" copies the repo's description in, or type a custom name. Hidden repos drop out of Today, History, all-time, the digest and every total; display names replace the GitHub name across the UI (slugs stay canonical). One streak rule set drives every surface: Today, History, all-time bests, milestones, the year in review, the weekly digest, share cards, the badge, the JSON API and the iOS app. Repository changes save immediately and streak rules save with "Save streak rules"; everything persists per signed-in GitHub login in Workers KV (`CAIRN_KV`), falling back to a file under `CAIRN_CACHE_DIR` in local Node runs. A Slack digest card below the repo list saves the incoming webhook URL, cadence (daily or weekly), Scheduled/Paused switch, shows the masked webhook and last-sent time, and sends a test message.

Stills from the web app (Ops console skin):

| History                                       | Quiet day                                      |
| --------------------------------------------- | ---------------------------------------------- |
| ![History view](docs/screenshots/history.png) | ![Quiet day](docs/screenshots/today-quiet.png) |

Stills from the SwiftUI glance client:

| Today                                        | History                                          | Quiet day                                                |
| -------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------- |
| ![iOS Today](docs/screenshots/ios-today.png) | ![iOS History](docs/screenshots/ios-history.png) | ![iOS quiet day](docs/screenshots/ios-history-quiet.png) |

## Public profile

A shareable, signed-out profile page for the configured GitHub login at `/u/<login>` (for example `/u/benstokoe`). Any other login returns 404.

- Rendered only from the warm dashboard snapshot, counting **public repositories only**. A snapshot without a public repo list reads as cold ("This profile is warming up") until a signed-in dashboard load writes a fresh one.
- Shows public PRs and landed lines over the last 12 weeks, this year's public PRs, active days, the current streak, best day and month, top five public repos by landed lines with share bars, and up to six recent public highlights linking to GitHub.
- Carries Open Graph and Twitter tags pointing at the matching 1200×630 share card at `/u/<login>.png` (`Cache-Control: public, max-age=300`). The card returns 404 when the snapshot is cold or the login has no public work.
- Private repo names never appear: highlights only carry an allowlist of fields (repo, number, title, URL, merged date and landed lines), with no author logins, emails or tokens.

## README badge and cards

A live SVG badge for `/badge.svg`, public and cached (`max-age=300`). `stat` chooses the number; it defaults to `prs`.

- `stat=prs` — today's **Landed Work** (PRs merged today in the configured time zone, `Europe/London` by default).
- `stat=streak` — the current **Streak** in active days, using the configured rest days and grace rules.

Markdown snippets (use the deployed origin in place of `http://127.0.0.1:5173`):

```md
![Cairn PRs today](https://cairn.benstokoe-cairn.workers.dev/badge.svg?stat=prs)
![Cairn streak](https://cairn.benstokoe-cairn.workers.dev/badge.svg?stat=streak)
```

The badge reads the same warm snapshot as the share cards, so it works without auth; if the snapshot is cold it renders a `—` placeholder instead of a number. Its styling switches on `prefers-color-scheme`, so it stays legible on light and dark GitHub themes.

### README cards

Two larger 800×208 SVG cards for README headers and project pages, public and cached (`max-age=300`):

- `/card/streak.svg` — the current **Streak**, plus longest streak, active days and today's PRs.
- `/card/alltime.svg` — all-time PRs merged, landed lines, active days and repos, counted across every merged pull Cairn has seen.

Markdown snippets:

```md
![Cairn streak card](https://cairn.benstokoe-cairn.workers.dev/card/streak.svg)
![Cairn all-time card](https://cairn.benstokoe-cairn.workers.dev/card/alltime.svg)
```

The cards read the same warm snapshot as the badge and share cards, so they work without auth; a cold snapshot (or an older snapshot with no all-time totals) renders a `—` placeholder and a warm-up caption. Their styling switches on `prefers-color-scheme` and keeps the main number and labels legible at smaller README widths.

## Run

Register a GitHub OAuth App (Settings → Developer settings → OAuth Apps → New OAuth App):

- Homepage URL: `http://127.0.0.1:5173`
- Authorization callback URL: `http://127.0.0.1:5173/auth/callback`

Then start the server:

```sh
bun install
cp .dev.vars.example .dev.vars   # fill in GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, SESSION_SECRET
bun dev
```

Open http://127.0.0.1:5173 and press **Sign in with GitHub**. The project uses Bun for installs and all everyday commands. Dev runs the app in the Cloudflare Workers runtime through `@cloudflare/vite-plugin`, so `.dev.vars` (gitignored) supplies local secrets.

## Deploy to Cloudflare Workers

The app builds for Workers with `@cloudflare/vite-plugin` and deploys from `wrangler.jsonc` (worker `cairn`).

```sh
bun add -g wrangler # or use bunx wrangler
bunx wrangler login
bunx wrangler secret put SESSION_SECRET
bunx wrangler secret put GITHUB_CLIENT_ID
bunx wrangler secret put GITHUB_CLIENT_SECRET
bun run deploy      # vite build && wrangler deploy
```

Or with a token: `CLOUDFLARE_API_TOKEN=... bun run deploy`.

After the first deploy, add the worker URL as the GitHub OAuth App's Authorization callback URL: `https://<worker-host>/auth/callback` (and Homepage URL to the worker origin). Set `CAIRN_PUBLIC_URL` in `wrangler.jsonc` `vars` (or rebuild with `VITE_CAIRN_PUBLIC_URL`) so Open Graph image links point at the deployed origin.

Push notifications also need an APNs token-based key (Apple Developer → Certificates, Identifiers & Profiles → Keys → Apple Push Notifications service key). Add the secrets once:

```sh
bunx wrangler secret put APNS_KEY_ID    # 10-character Key ID
bunx wrangler secret put APNS_TEAM_ID   # Apple Developer Team ID
bunx wrangler secret put APNS_KEY       # contents of the .p8 file (escaped \n accepted)
bunx wrangler secret put APNS_BUNDLE_ID # com.benstokoe.cairn
```

Enable Push Notifications on the `com.benstokoe.cairn` App ID, and sign the iOS app with a provisioning profile that carries `aps-environment` (the checked-in entitlement is `development`). `wrangler.jsonc` schedules the push check hourly (`0 * * * *`); without all four APNs secrets the cron and `/api/push/check` skip sending, and `/api/push/status` reports `configured: false` with the missing names.

Settings are stored in the `CAIRN_KV` Workers KV namespace (one key per signed-in GitHub login, `cairn:settings:<login>`) bound in `wrangler.jsonc`; check-ins use `cairn:checkins:<login>` and fall back to `checkins-<login>.json` under `CAIRN_CACHE_DIR` in local Node runs. Create it once with `bunx wrangler kv namespace create CAIRN_KV` and paste the id into the `kv_namespaces` binding. Values survive deploys; `wrangler dev` uses the same binding locally. The same namespace caches the **Weekly Digest** narrative under `cairn:digest-narrative:<weekStart>:<snapshot-generation>`, so a new week or changed digest regenerates it automatically. The `AI` Workers AI binding in `wrangler.jsonc` writes that narrative; without it, or if the model errors or returns invalid copy, the digest falls back to a plain template. The Slack digest keeps its webhook and settings at `cairn:slack:config`, its idempotency marker at `cairn:slack:last-sent` and the sign-in GitHub token used by scheduled runs at `cairn:github-token` in the same namespace; without KV it falls back to `slack-config.json`, `slack-last-sent.json` and `github-token.json` under `CAIRN_CACHE_DIR`. The cron triggers live in `wrangler.jsonc` (`triggers.crons`: hourly `0 * * * *` for push checks and daily `0 8 * * *` for the Slack digest) and ship with `bun run deploy`. To exercise them locally, `--test-scheduled` needs a bundled wrangler config: the Vite build's `dist/server/wrangler.json` sets `no_bundle: true`, so `/__scheduled` 404s against it. Copy that config without `no_bundle`, point `main` at `dist/server/index.js`, then run `bunx wrangler dev --test-scheduled -c <config>` and `curl "http://127.0.0.1:8787/__scheduled?cron=0+8+*+*+*"`.

GitHub reads go through GraphQL (one query per repo returning merged PRs with their files), so a cold dashboard build is ~23 subrequests instead of hundreds of REST calls — comfortably inside the Workers free-plan limit of 50. Responses and the share-card dashboard snapshot are cached in the Workers Cache API (`caches.default`) with the same stale-while-revalidate behaviour, and `cairn.config.json` is bundled at build time. Local Node runs still use the `.cache/cairn` file cache. Share cards render with `@resvg/resvg-wasm` and bundled font files, so they work without native binaries.

Local Workers check: `bun run build && bunx wrangler dev` (reads `.dev.vars`).

## iPhone push notifications

The iOS client asks for notification permission from **Settings → Notifications**, then registers its APNs token with the worker for the signed-in GitHub login. Signing out unregisters the device before clearing the Keychain session.

Push API (all require the signed-in session cookie; unauthenticated requests return 401):

- `GET /api/push/status` — `{ configured, missing, devices }`; names missing APNs secrets without exposing values.
- `POST /api/push/register` — body `{ token, deviceId, environment }`; validates a hex APNs token and stores it in the login's KV registration.
- `DELETE /api/push/register` — removes the calling device.
- `POST /api/push/check` — runs event detection for the signed-in login; sends only when credentials are configured and the login's devices exist.

The hourly cron (`src/server-entry.ts`, `scheduled`) runs the same check for every login with devices. Events come from existing logic: weekly and per-repo goals met, new records, milestones crossed, and a streak open at or after 20:00 Europe/London with no landed work today. Sent keys are recorded per login so each event sends once. Deep links use `cairn://today`, `cairn://records`, `cairn://milestones` and `cairn://settings`.

## Environment

- `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (required for sign-in): from your GitHub OAuth App. Sign-in requests the `repo` and `read:user` scopes; the access token is read on the server only and never reaches the browser. If either variable is missing, the login page names what is missing.
- `GITHUB_OAUTH_CALLBACK` (optional): callback URL to request from GitHub. Defaults to `/auth/callback` on the current host (`http://127.0.0.1:5173/auth/callback` in dev).
- `SESSION_SECRET` (optional): HMAC key for the signed session cookie. If unset, a random secret is generated per boot, so a restart signs you out. Set it to keep sessions across restarts.
- `GITHUB_OAUTH_BASE` and `GITHUB_API_URL` (optional): override `https://github.com` and `https://api.github.com`, for tests or GitHub Enterprise.
- `CAIRN_CACHE_DIR` (optional, local Node runs only): where GitHub responses are cached. Defaults to `.cache/cairn`. On Workers responses go to the Cache API (`caches.default`).
- `CAIRN_CONFIG` (optional): path to the config file. Defaults to `cairn.config.json`.
- `CAIRN_KV` (Workers binding, in `wrangler.jsonc`): KV namespace for Settings (hidden repos, display names, per-repo goals and streak fairness rules), iPhone push registrations (device tokens, environment, the GitHub token used to evaluate the login's events, and sent event keys), daily Check-ins, the cached **Weekly Digest** narrative keyed by week and snapshot generation, and the Slack digest webhook/config, last-sent marker and stored GitHub token for scheduled runs, keyed by the signed-in GitHub login where applicable. Without the binding, settings and check-ins fall back to `settings-<login>.json` and `checkins-<login>.json` under `CAIRN_CACHE_DIR`, and the digest narrative and Slack data (`slack-config.json`, `slack-last-sent.json`, `github-token.json`) fall back to files under `CAIRN_CACHE_DIR`.
- `AI` (Workers AI binding, in `wrangler.jsonc`): optional model binding used to write the **Weekly Digest** narrative. Needs a Workers AI enabled account; if the binding is missing, times out or returns copy that fails validation, the digest uses the plain template.
- `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_KEY`, `APNS_BUNDLE_ID` (optional, push only): token-based APNs sender credentials. `APNS_KEY` holds the `.p8` contents. Debug iOS builds register for the APNs sandbox; other builds register for production.
- `CAIRN_PUBLIC_URL` (optional, runtime) / `VITE_CAIRN_PUBLIC_URL` (optional, build time): public origin used for Open Graph image URLs in link previews and for the links and buttons in the Slack digest. Scheduled runs read the Worker `vars`/`env` value. Defaults to `http://127.0.0.1:5173`.
- `GITHUB_TOKEN` (CLI only, optional): read-only token used by `bun run digest`; the web app does not read it.
- `RESEND_API_KEY`, `DIGEST_TO`, `DIGEST_FROM` (optional): let `bun run digest` email the digest through Resend. Without `RESEND_API_KEY` (or `DIGEST_TO`) the script prints the digest instead. `DIGEST_FROM` defaults to Resend's onboarding sender.

## Config

`cairn.config.json`:

```json
{
  "githubUser": "your-github-username",
  "trackedWindowDays": 90,
  "pinnedRepos": [],
  "weeklyGoalPrs": 20
}
```

- `githubUser`: the GitHub account whose repos are measured. Repos owned by this account and pushed within `trackedWindowDays` are Tracked Repos, alongside pinned repos and Contributed Repos where this account authored a merged PR.
- `trackedWindowDays`: how recent a push must be for a repo to be tracked. Defaults to 90.
- `pinnedRepos`: array of `owner/name` strings; add a pin by adding an entry, remove one by deleting it. Pinned repos are tracked regardless of when they were last pushed.
- `weeklyGoalPrs`: Monday-to-Sunday PR target shown on Today. Defaults to 20. Per-repo goals are separate and live in Settings, not in this file.

Days are bucketed by the time zone set in Settings (default `Europe/London`). A day with no merged PR is a Quiet Day. A Streak counts consecutive Active Days, skipping rest days and bridging grace days without counting them as active; rest days, grace days and the grace window are set in Settings on `/settings`.

## Checks

```sh
bun dev          # local dev server on http://127.0.0.1:5173
bun test         # domain unit tests: day boundaries, line filtering, streak fairness, heat levels
bun run test     # same tests through Vitest
bun typecheck    # tsc --noEmit
bun run build    # production build (Cloudflare Workers output in dist/)
bun run preview  # preview the built Worker locally
bun run deploy   # build and deploy to Cloudflare Workers
bun lint         # Biome lint + format check (biome.json)
bun run digest   # weekly digest: prints, or emails via Resend if RESEND_API_KEY + DIGEST_TO are set
```

CI runs `bun install`, `bun lint`, `bun typecheck`, `bun test` and `bun run build` on Ubuntu, plus a signing-free iOS Simulator build on macOS (`.github/workflows/ci.yml`).

## Notes

- Each tracked repo's merged PRs (with their files and landed-line counts) are fetched once via GraphQL and cached with a 5-minute stale-while-revalidate TTL for up to 24 hours; a cold load is one repo-list query plus one query per 100 merged PRs per repo, and repos are fetched in parallel.
- Contributed repos and their authored merges come from one paginated GitHub search query (`is:pr is:merged author:<githubUser> -user:<githubUser>`), cached per user as `contrib:v2:<login>` for 1 hour stale-while-revalidate and up to 24 hours. Owned repos are excluded from the search and non-authored PRs are filtered out; if the search fails, Cairn warns and falls back to owned repos.
- Lockfile/generated/snapshot exclusion is computed from each PR's first 100 files; a PR with more than 100 changed files uses GitHub's total additions minus the excluded lines already seen.
- First cold load walks the merged-PR history for every tracked repo, so it can take a while on a busy account; later loads hit the cache.
- Share cards need one signed-in load to warm the snapshot; once warm they render publicly without auth and show totals only. The year card at `/year/<YYYY>.png` is rendered per request from live year data and returns 404 when signed out. The public profile at `/u/<login>` and its card at `/u/<login>.png` also read the warm snapshot; an older snapshot without `publicRepos` renders cold until the next signed-in dashboard load.
- Design variants explored for the Today view remain at `/design/a`–`/design/f` for reference.
- The SwiftUI client in `ios/` signs in through `ASWebAuthenticationSession` against `/auth/login?app=1` and stores the session in Keychain; it reads `/api/today`, `/api/history`, `/api/records` and `/api/milestones`. Build it with the `Cairn` scheme; a real device needs a signing team and provisioning profile with Push Notifications enabled. On the Simulator, APNs registration fails without a signing profile, so the Settings toggle shows the server configuration state instead.

## License

[MIT](LICENSE)
