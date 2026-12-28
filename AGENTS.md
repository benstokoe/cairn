# cairn

## Commands

Bun is the package manager and task runner:

- `bun install` — install dependencies (`bun.lock`).
- `bun dev` — dev server on http://127.0.0.1:5173 (`GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `.dev.vars` required for GitHub sign-in; callback `http://127.0.0.1:5173/auth/callback`).
- `bun test` — unit tests (Bun test runner; also `bun run test` for Vitest).
- `bun typecheck` — `tsc --noEmit`.
- `bun run build` — production build (Cloudflare Workers output in `dist/`).
- `bun run preview` / `bunx wrangler dev` — run the built Worker locally (`wrangler.jsonc`, worker `cairn`).
- `bun run deploy` — build and deploy to Cloudflare Workers (secrets via `wrangler secret put`).
- `bun lint` — Biome lint and format check (`biome.json`); `bunx biome check --write .` to fix.

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues in `benstokoe/cairn`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical triage roles, each label string equal to its role name: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` plus `docs/adr/` at the repo root. See `docs/agents/domain.md`.
