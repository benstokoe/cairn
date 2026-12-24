<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/logo/realistic/r2-warm/lockup-dark.svg">
    <img src="design/logo/realistic/r2-warm/lockup-light.svg" alt="cairn" width="320">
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

Stills from the web app (Ops console skin):

| History                                       | Quiet day                                      |
| --------------------------------------------- | ---------------------------------------------- |
| ![History view](docs/screenshots/history.png) | ![Quiet day](docs/screenshots/today-quiet.png) |

Stills from the SwiftUI glance client:

| Today                                        | History                                          | Quiet day                                                |
| -------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------- |
| ![iOS Today](docs/screenshots/ios-today.png) | ![iOS History](docs/screenshots/ios-history.png) | ![iOS quiet day](docs/screenshots/ios-history-quiet.png) |

## Run

```sh
bun install
GITHUB_TOKEN=... bun dev
```

Open http://127.0.0.1:5173. The project uses Bun for installs and all everyday commands.

## Environment

- `GITHUB_TOKEN` (required): a read-only GitHub personal access token for the account named by `githubUser` in `cairn.config.json`. Private repos need classic `repo` scope, or a fine-grained token with Contents: Read, Pull requests: Read and Metadata: Read. Read on the server only; never sent to the browser. If it is missing, the app fails with a clear message naming it.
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

## License

[MIT](LICENSE)
