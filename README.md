# cairn

How much software has landed, measured from GitHub alone: pull requests merged today, the landed lines receipt, a 12-week history, and the streak.

TanStack Start site. Today (`/`) is the home view; History (`/history`) is the second view. JSON API at `/api/today` and `/api/history`.

## Run

```sh
pnpm install
GITHUB_TOKEN=... pnpm dev
```

Open http://127.0.0.1:5173.

## Environment

- `GITHUB_TOKEN` (required): read-only GitHub personal access token for `benstokoe`. Private repos need classic `repo` scope, or a fine-grained token with Contents: Read, Pull requests: Read and Metadata: Read. Server-side only; never sent to the browser. Missing token fails with a clear message naming it.
- `CAIRN_CACHE_DIR` (optional): where GitHub responses are cached. Defaults to `.cache/cairn`.
- `CAIRN_CONFIG` (optional): path to the config file. Defaults to `cairn.config.json`.

## Config

`cairn.config.json`:

```json
{
  "githubUser": "benstokoe",
  "trackedWindowDays": 90,
  "pinnedRepos": []
}
```

- `trackedWindowDays`: repos under `githubUser` pushed within this many days are Tracked Repos.
- `pinnedRepos`: array of `owner/name` strings; add a pin by adding an entry, remove one by deleting it. Pinned repos are tracked regardless of when they were last pushed.

## Checks

```sh
pnpm test        # domain unit tests: London days, line filtering, streak, heat levels
pnpm typecheck
pnpm build
```

## Notes

- Every merged PR counts as landed work, whoever or whatever authored it.
- Merged PR file lists are cached permanently; repo and PR lists use a 5-minute stale-while-revalidate cache.
- Dates are bucketed as Europe/London calendar days.
