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
- **GitHub only** — every merged pull request into a tracked repo's default branch counts as landed work; lines added by those PRs (excluding lockfiles, generated files and snapshots) are the receipt. Every landed PR counts, whoever or whatever authored it.
- **Fresh on merge** — a signed GitHub webhook at `/api/github/webhook` invalidates a repo's cached pulls and the dashboard snapshot when its PR merges, so the next page load includes the merge without waiting out the cache.
- **One API** — the site is the dashboard of record; the JSON API at `/api/today` and `/api/history` feeds it and other clients.
- **Sign in with GitHub** — the site is single-user and private: `/login` starts a GitHub OAuth flow, `/auth/callback` exchanges the code for a token stored only in a signed, httpOnly session cookie, and signing out clears it. Pages redirect to `/login` when signed out; `/api/*` returns 401.
- **Deeper history** — History keeps 12 weeks as the default and adds **All time** (personal bests, month-by-month totals and repo shares). Personal bests cover the best day by PRs, best day by landed lines, best week, best month and longest streak, all computed from every merge Cairn has seen. Click a repo for its own page (`/repo/<name>`), or a day for every PR merged that day (`/day/<YYYY-MM-DD>`).
- **Personal bests** — `/all-time` shows a Personal bests card (best day by PRs and by landed lines, best week, best month, longest streak). Today shows a subtle "New record" callout when today or this week strictly beats a best from earlier history; ties and the first day of history claim nothing (see [GLOSSARY.md](GLOSSARY.md)).
- **Year in review** — `/year/<YYYY>` rolls the calendar year up into PRs, landed lines, repos, best day, best month, top repo, best streak and active days, with a month-by-month chart and per-repo shares, plus a 1200×630 share card at `/year/<YYYY>.png`.
- **Milestones** — `/milestones` tracks cumulative pull request counts, landed lines and streak milestones, with the next one and progress toward it; Today shows a "Milestone" callout when one lands today, otherwise the next milestone. Derived from existing history, no new storage (see [GLOSSARY.md](GLOSSARY.md)).
- **Weekly goal + streak** — Today shows weekly progress against `weeklyGoalPrs` ("18 of 20 PRs"). A streak is consecutive London days with landed work, uncapped; a quiet day breaks it (see [GLOSSARY.md](GLOSSARY.md)).
- **Per-repo goals** — each tracked repo can carry a goal of PRs merged or landed lines per week or month, set in Settings. Today shows a Per-repo goals card, a repo's page shows its own goal card, and goal cards on Today and the repo page carry a goal line ("12 of 20 PRs this week"). Goals persist per signed-in GitHub login in Workers KV alongside the other Settings (see [GLOSSARY.md](GLOSSARY.md)).
- **Share cards** — server-rendered 1200×630 PNGs at `/share/today.png`, `/share/week.png` and `/year/<YYYY>.png` in the Ops palette, plus Open Graph/Twitter tags so links preview with the card. Cards show totals only, never PR titles or repo names.
- **README badge** — a public shields.io-style SVG at `/badge.svg` showing today's merged PRs (`?stat=prs`, the default) or the current streak (`?stat=streak`), in the Ops palette and crisp in light and dark. Reads the warm snapshot, so it renders without signing in once the dashboard has been opened signed in once.
- **Compare** — `/compare` puts two months side by side: PRs merged, landed lines, repos with work and active days, with a per-repo breakdown and green/red deltas from A to B. Pick any two months, swap them, and the choice lives in the URL (`/compare?a=2026-10-01..2026-10-31&b=2026-11-01..2026-11-30`). Computed from the all-time snapshot Cairn already holds, clipped to the history it has.
- **Weekly digest** — `/digest` shows last week's numbers; `bun run digest` renders the same digest as text/HTML and emails it through Resend when configured.
- **Settings** — `/settings` lists every tracked repo with a show/hide switch, a display-name field and a goal editor (measure: PRs merged or landed lines; period: per week or per month; target). Names default to the GitHub repo name; "Use GitHub description" copies the repo's description in, or type a custom name. Hidden repos drop out of Today, History, all-time, the digest and every total; display names replace the GitHub name across the UI (slugs stay canonical). Changes save immediately and persist per signed-in GitHub login in Workers KV (`CAIRN_KV`), falling back to a file under `CAIRN_CACHE_DIR` in local Node runs.

Stills from the web app (Ops console skin):

| History                                       | Quiet day                                      |
| --------------------------------------------- | ---------------------------------------------- |
| ![History view](docs/screenshots/history.png) | ![Quiet day](docs/screenshots/today-quiet.png) |

Stills from the SwiftUI glance client:

| Today                                        | History                                          | Quiet day                                                |
| -------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------- |
| ![iOS Today](docs/screenshots/ios-today.png) | ![iOS History](docs/screenshots/ios-history.png) | ![iOS quiet day](docs/screenshots/ios-history-quiet.png) |

## README badge

A live SVG badge for `/badge.svg`, public and cached (`max-age=300`). `stat` chooses the number; it defaults to `prs`.

- `stat=prs` — today's **Landed Work** (PRs merged today in Europe/London).
- `stat=streak` — the current **Streak** in days.

Markdown snippets (use the deployed origin in place of `http://127.0.0.1:5173`):

```md
![Cairn PRs today](https://cairn.benstokoe-cairn.workers.dev/badge.svg?stat=prs)
![Cairn streak](https://cairn.benstokoe-cairn.workers.dev/badge.svg?stat=streak)
```

The badge reads the same warm snapshot as the share cards, so it works without auth; if the snapshot is cold it renders a `—` placeholder instead of a number. Its styling switches on `prefers-color-scheme`, so it stays legible on light and dark GitHub themes.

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
bunx wrangler secret put GITHUB_WEBHOOK_SECRET
bun run deploy      # vite build && wrangler deploy
```

Or with a token: `CLOUDFLARE_API_TOKEN=... bun run deploy`.

After the first deploy, add the worker URL as the GitHub OAuth App's Authorization callback URL: `https://<worker-host>/auth/callback` (and Homepage URL to the worker origin). Set `CAIRN_PUBLIC_URL` in `wrangler.jsonc` `vars` (or rebuild with `VITE_CAIRN_PUBLIC_URL`) so Open Graph image links point at the deployed origin.

Settings are stored in the `CAIRN_KV` Workers KV namespace (one key per signed-in GitHub login, `cairn:settings:<login>`) bound in `wrangler.jsonc`. Create it once with `bunx wrangler kv namespace create CAIRN_KV` and paste the id into the `kv_namespaces` binding. Values survive deploys; `wrangler dev` uses the same binding locally.

GitHub reads go through GraphQL (one query per repo returning merged PRs with their files), so a cold dashboard build is ~23 subrequests instead of hundreds of REST calls — comfortably inside the Workers free-plan limit of 50. Responses and the share-card dashboard snapshot are cached in the Workers Cache API (`caches.default`) with the same stale-while-revalidate behaviour, and `cairn.config.json` is bundled at build time. Local Node runs still use the `.cache/cairn` file cache. Share cards render with `@resvg/resvg-wasm` and bundled font files, so they work without native binaries.

Local Workers check: `bun run build && bunx wrangler dev` (reads `.dev.vars`).

## GitHub webhook

`POST /api/github/webhook` receives GitHub `pull_request` events at `https://<worker-host>/api/github/webhook`. It verifies the raw body against `X-Hub-Signature-256` using HMAC-SHA256 with `GITHUB_WEBHOOK_SECRET`; missing or invalid signatures return 401, non-POST returns 405, and an unset secret returns 500. A `ping` or any non-merge event returns 200 and does nothing. When the event is `pull_request` with `action: "closed"` and `pull_request.merged: true`, Cairn drops the repo's cached pulls and the dashboard snapshot, then bumps a KV **Merged Generation** marker so other Workers isolates rebuild on their next request. The handler returns 200 once invalidation has run; it makes no GitHub API calls.

Install the secret on the Worker and the hook on the repo:

```sh
openssl rand -hex 32 | bunx wrangler secret put GITHUB_WEBHOOK_SECRET  # never commit the value
bun scripts/install-webhooks.ts --repo benstokoe/cairn
```

The install script uses `gh api` and is idempotent: it updates the existing hook when one matches the endpoint URL, otherwise creates one with `events: ["pull_request"]`, active, JSON content type. It reads `GITHUB_WEBHOOK_SECRET` from the environment, `.dev.vars`, or `--secret-file`, and never prints the secret. Use `--repo owner/name` repeatedly or `--all` for every non-archived repo owned by the signed-in gh user; `--dry-run` shows what it would change. Installing on the rest of Ben's repos needs a `gh` login with admin repo-hook access for those repos; if the login lacks that, Ben runs the script or adds the webhook in GitHub repo settings with the same URL, secret and `pull_request` event.

To try it locally, put the same secret in `.dev.vars` and forward deliveries with `gh webhook forward --repo benstokoe/cairn --events=pull_request --url=http://127.0.0.1:5173/api/github/webhook`.

## Environment

- `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (required for sign-in): from your GitHub OAuth App. Sign-in requests the `repo` and `read:user` scopes; the access token is read on the server only and never reaches the browser. If either variable is missing, the login page names what is missing.
- `GITHUB_OAUTH_CALLBACK` (optional): callback URL to request from GitHub. Defaults to `/auth/callback` on the current host (`http://127.0.0.1:5173/auth/callback` in dev).
- `SESSION_SECRET` (optional): HMAC key for the signed session cookie. If unset, a random secret is generated per boot, so a restart signs you out. Set it to keep sessions across restarts.
- `GITHUB_OAUTH_BASE` and `GITHUB_API_URL` (optional): override `https://github.com` and `https://api.github.com`, for tests or GitHub Enterprise.
- `GITHUB_WEBHOOK_SECRET` (required for webhook deliveries): random string shared between the Worker secret and the GitHub repo webhook config; used to verify `X-Hub-Signature-256`. Generate with `openssl rand -hex 32`, store it with `bunx wrangler secret put GITHUB_WEBHOOK_SECRET`, and put the same value in the hook or `.dev.vars` locally. Never commit it.
- `CAIRN_CACHE_DIR` (optional, local Node runs only): where GitHub responses are cached. Defaults to `.cache/cairn`. On Workers responses go to the Cache API (`caches.default`).
- `CAIRN_CONFIG` (optional): path to the config file. Defaults to `cairn.config.json`.
- `CAIRN_KV` (Workers binding, in `wrangler.jsonc`): KV namespace for Settings (hidden repos, display names and per-repo goals), keyed by the signed-in GitHub login. Without the binding, settings fall back to `settings-<login>.json` under `CAIRN_CACHE_DIR`.
- `CAIRN_PUBLIC_URL` (optional, runtime) / `VITE_CAIRN_PUBLIC_URL` (optional, build time): public origin used for Open Graph image URLs in link previews. Defaults to `http://127.0.0.1:5173`.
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

- `githubUser`: the GitHub account whose repos are measured. Repos owned by this account and pushed within `trackedWindowDays` are Tracked Repos.
- `trackedWindowDays`: how recent a push must be for a repo to be tracked. Defaults to 90.
- `pinnedRepos`: array of `owner/name` strings; add a pin by adding an entry, remove one by deleting it. Pinned repos are tracked regardless of when they were last pushed.
- `weeklyGoalPrs`: Monday-to-Sunday PR target shown on Today. Defaults to 20. Per-repo goals are separate and live in Settings, not in this file.

Days are bucketed as Europe/London calendar days. A day with no merged PR is a Quiet Day; a Streak counts consecutive days with landed work.

## Checks

```sh
bun dev          # local dev server on http://127.0.0.1:5173
bun test         # domain unit tests: London days, line filtering, streak, heat levels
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

- Each tracked repo's merged PRs (with their files and landed-line counts) are fetched once via GraphQL and cached with a 5-minute stale-while-revalidate TTL for up to 24 hours; a cold load is one repo-list query plus one query per 100 merged PRs per repo, and repos are fetched in parallel. The GitHub webhook invalidates the merged repo's pulls cache plus the dashboard snapshot immediately, and bumps the KV generation so other isolates stop reading the old entries.
- Lockfile/generated/snapshot exclusion is computed from each PR's first 100 files; a PR with more than 100 changed files uses GitHub's total additions minus the excluded lines already seen.
- First cold load walks the merged-PR history for every tracked repo, so it can take a while on a busy account; later loads hit the cache.
- Share cards need one signed-in load to warm the snapshot; once warm they render publicly without auth and show totals only. The year card at `/year/<YYYY>.png` is rendered per request from live year data and returns 404 when signed out.
- Design variants explored for the Today view remain at `/design/a`–`/design/f` for reference.
- The SwiftUI client in `ios/` still expects a token supplied locally and does not use the web sign-in; wiring it to the OAuth flow (e.g. via `ASWebAuthenticationSession` and a shared callback) is left for a follow-up.

## License

[MIT](LICENSE)
