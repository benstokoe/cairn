# Sign in with GitHub instead of a server env token

The web app no longer reads a `GITHUB_TOKEN` environment variable. Each visitor signs in with their own GitHub account through an OAuth App, and the resulting access token lives only in a signed, httpOnly session cookie on this server.

## Context

A single long-lived personal access token in the environment had to be pasted into every shell, could not be revoked per-session, and meant the site had no login of its own. Cairn is a private single-user dashboard, so a full user table is overkill, but a real sign-in gate is not.

## Decision

- `/login` shows a sign-in card; `/auth/login` redirects to GitHub's authorize URL with scope `repo read:user` and a random `state` kept in a short-lived cookie.
- `/auth/callback` verifies `state`, exchanges the code for an access token server-side, and sets an HMAC-SHA256 signed `cairn_session` cookie (httpOnly, SameSite=Lax, Secure in production, 30-day TTL). No token touches browser storage.
- The cookie carries the GitHub token and is signed with `SESSION_SECRET`, or a per-boot random secret when unset.
- Signed-out visitors to pages redirect to `/login`; `/api/today` and `/api/history` return 401. `/auth/logout` clears the cookie.
- Missing `GITHUB_CLIENT_ID` or `GITHUB_CLIENT_SECRET` renders a login page naming the missing variables instead of failing later.
- The single `githubUser` config still decides which account's repos count; the token is only the credential.

## Considered Options

- Keep `GITHUB_TOKEN` env only: no browser login, shared credential, no per-person sign-out.
- GitHub App installation tokens: more setup for a single-user tool, no benefit here.
- Server-side session store with a user table: extra state for one user with no gain.

## Consequences

- Ben must register one GitHub OAuth App with callback URL `http://127.0.0.1:5173/auth/callback`.
- Restarting the dev server without `SESSION_SECRET` signs the user out.
- The iOS client is untouched and still expects a locally supplied token; it needs its own OAuth flow later.
