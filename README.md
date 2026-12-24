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
- **One API** — the site is the dashboard of record; the JSON API at `/api/today` and `/api/history` feeds it and other clients.
- **Sign in with GitHub** — the site is single-user and private: `/login` starts a GitHub OAuth flow, `/auth/callback` exchanges the code for a token stored only in a signed, httpOnly session cookie, and signing out clears it. Pages redirect to `/login` when signed out; `/api/*` returns 401.

Stills from the web app (Ops console skin):

| History                                       | Quiet day                                      |
| --------------------------------------------- | ---------------------------------------------- |
| ![History view](docs/screenshots/history.png) | ![Quiet day](docs/screenshots/today-quiet.png) |

Stills from the SwiftUI glance client:

| Today                                        | History                                          | Quiet day                                                |
| -------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------- |
| ![iOS Today](docs/screenshots/ios-today.png) | ![iOS History](docs/screenshots/ios-history.png) | ![iOS quiet day](docs/screenshots/ios-history-quiet.png) |

## Run

Register a GitHub OAuth App (Settings → Developer settings → OAuth Apps → New OAuth App):

- Homepage URL: `http://127.0.0.1:5173`
- Authorization callback URL: `http://127.0.0.1:5173/auth/callback`

Then start the server:

```sh
bun install
GITHUB_CLIENT_ID=... GITHUB_CLIENT_SECRET=... bun dev
```

Open http://127.0.0.1:5173 and press **Sign in with GitHub**. The project uses Bun for installs and all everyday commands.

## Environment

- `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (required for sign-in): from your GitHub OAuth App. Sign-in requests the `repo` and `read:user` scopes; the access token is read on the server only and never reaches the browser. If either variable is missing, the login page names what is missing.
- `GITHUB_OAUTH_CALLBACK` (optional): callback URL to request from GitHub. Defaults to `/auth/callback` on the current host (`http://127.0.0.1:5173/auth/callback` in dev).
- `SESSION_SECRET` (optional): HMAC key for the signed session cookie. If unset, a random secret is generated per boot, so a restart signs you out. Set it to keep sessions across restarts.
- `GITHUB_OAUTH_BASE` and `GITHUB_API_URL` (optional): override `https://github.com` and `https://api.github.com`, for tests or GitHub Enterprise.
- `CAIRN_CACHE_DIR` (optional): where GitHub responses are cached. Defaults to `.cache/cairn`.
- `CAIRN_CONFIG` (optional): path to the config file. Defaults to `cairn.config.json`.

## Config

`cairn.config.json`:

```json
{
  "githubUser": "your-github-username",
  "trackedWindowDays": 90,
  "pinnedRepos": []
}
```

- `githubUser`: the GitHub account whose repos are measured. Repos owned by this account and pushed within `trackedWindowDays` are Tracked Repos.
- `trackedWindowDays`: how recent a push must be for a repo to be tracked. Defaults to 90.
- `pinnedRepos`: array of `owner/name` strings; add a pin by adding an entry, remove one by deleting it. Pinned repos are tracked regardless of when they were last pushed.

Days are bucketed as Europe/London calendar days. A day with no merged PR is a Quiet Day; a Streak counts consecutive days with landed work.

## Checks

```sh
bun dev          # local dev server on http://127.0.0.1:5173
bun test         # domain unit tests: London days, line filtering, streak, heat levels
bun run test     # same tests through Vitest
bun typecheck    # tsc --noEmit
bun build        # production build
bun lint         # Biome lint + format check (biome.json)
```

## Notes

- Merged PR file lists are cached permanently; repo and PR lists use a 5-minute stale-while-revalidate cache.
- First cold load fetches changed files for every merged PR in the 12-week window and can take a minute; later loads are fast.
- Design variants explored for the Today view remain at `/design/a`–`/design/f` for reference.
- The SwiftUI client in `ios/` still expects a token supplied locally and does not use the web sign-in; wiring it to the OAuth flow (e.g. via `ASWebAuthenticationSession` and a shared callback) is left for a follow-up.

## License

[MIT](LICENSE)
