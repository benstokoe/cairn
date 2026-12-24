# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Ben, a single user who builds software with AI, mostly in private GitHub repos. He opens Cairn to feel and see how productive he has been; the work happens behind the scenes, and the numbers make it visible.

## Product Purpose

A private morale mirror: a single-user dashboard showing how much software has landed, measured from GitHub alone. Success is Ben feeling fairly credited for what he shipped, not being scored or scolded.

## Positioning

Counts landed work from GitHub alone: pull requests merged into tracked repos' default branches, with landed lines as a receipt (lockfiles, generated files and snapshots excluded). Every bit of landed work counts as Ben's, whoever or whatever authored it — no AI/human split.

## Operating Context

Checked daily as Today (the home view) and across the trailing 12 weeks as History. Days are Europe/London calendar days. A day with no merge is a Quiet Day and reads calm, never as a failure. Streak counts consecutive days with landed work.

## Capabilities and Constraints

- Single user, no auth or multi-user.
- v1 is this website (TanStack Start); the SwiftUI app comes later as a client of the same API.
- Data comes from GitHub only; server uses `GITHUB_TOKEN` from env, never the browser.
- Tracked Repos: Ben's repos pushed within 90 days plus a pinned list in config.
- Landed Work: pull requests merged into a Tracked Repo's default branch.
- Landed Lines: lines added by landed work, excluding lockfiles, generated files and snapshots.
- Today shows: headline = PRs merged today, receipt = landed lines, rows per repo that landed work, streak, and the quiet-day state with the week so far.
- Out of scope: auth, deployment, SwiftUI app, AI attribution, Claude token ingest, Capy data.

## Brand Commitments

Name: Cairn. Voice: quiet, proud, plain, never scolding. Caveman voice is for agent replies, not product copy.

## Evidence on Hand

Live GitHub data for Ben's tracked repos (Today view and History already built). No testimonials, pricing or commercial claims exist or should be invented.

## Product Principles

- Credit the work, never lecture the person.
- A quiet day is information, not a warning.
- GitHub is the single source of truth; the number is a receipt, not a score to chase.
- The headline is pull requests; lines are the receipt beneath.
