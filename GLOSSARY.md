# Cairn

Cairn measures how productive Ben has been building software with AI, from GitHub alone.

## Language

### Measure

**Landed Work**:
A pull request merged into a **Tracked Repo**'s default branch. The unit of the headline number.
_Avoid_: task, completed item, done

**Tracked Repo**:
A repository under Ben's GitHub account pushed within the last 90 days, any pinned repo, or a **Contributed Repo**.
_Avoid_: project

**Contributed Repo**:
A repository outside Ben's GitHub account where he authored at least one merged pull request, discovered by an author search rather than a push date. Unlike an owned repo, only the PRs Ben authored count as **Landed Work**.
_Avoid_: external repo, open-source repo

**Hidden Repo**:
A **Tracked Repo** switched off on **Settings**. Left out of Today, History, All time, the Weekly Digest and every total; it still appears on Settings so it can be shown again.
_Avoid_: ignored repo, disabled repo

**Display Name**:
The name Cairn shows for a **Tracked Repo** — its GitHub name by default, or the repo's GitHub description or a custom name picked on **Settings**. Renaming never changes a repo's slug or links.
_Avoid_: alias, nickname, title

**Landed Lines**:
Lines added by **Landed Work**, excluding lockfiles, generated and snapshot files. Shown as a receipt beside the headline, never as the headline.
_Avoid_: LOC, lines written

**Quiet Day**:
A **Day** with no **Landed Work**. Shown as zero with a quiet message, never as a failure or a warning.
_Avoid_: zero day, missed day, inactive day

### Time

**Day**:
A calendar day in Europe/London.

**Streak**:
Consecutive **Days** with **Landed Work**, ending today or yesterday. Any London **Day** with no **Landed Work** breaks the Streak: the run resets the next day at 1. A **Quiet Day** today does not yet break a run that reached yesterday. Streaks are uncapped and counted over all-time history.
_Avoid_: streak count, streak run

**Weekly Goal**:
A target number of **Landed Work** per Monday-to-Sunday software week, set by `weeklyGoalPrs` in `cairn.config.json`. Shown on Today as "18 of 20 PRs". Progress resets each Monday.
_Avoid_: quota, target score

**Per-repo Goal**:
A target for one tracked repo over a calendar week (Monday to Sunday) or a calendar month, counting either merged PRs or **Landed Lines**. Set in Settings, stored with the rest of Settings in Workers KV. Today shows every repo's goal in a Per-repo goals card; a repo's page shows its own goal card; goal cards carry a goal line such as "12 of 20 PRs this month". Progress resets at the start of each week or month.
_Avoid_: repo quota, repo target score

**Personal Best**:
The all-time high for one measure: most **Landed Work** in a **Day**, most **Landed Lines** in a Day, most Landed Work in a Monday-to-Sunday week, most Landed Work in a calendar month, and the longest **Streak**. Shown on **All time**; only claimed from the history Cairn actually holds.

**New Record**:
A Personal Best beaten by today or the current week, shown as a subtle callout on **Today**. Only the day, day-lines, week and streak kinds can be claimed on Today; a tie never claims a record, and the first day of history never claims one.
_Avoid_: personal record, PR record, all-time high

### Milestones

**Milestone**:
A round number of **Landed Work**, **Landed Lines** or **Streak** days crossed for the first time: 50, 100 or 500 PRs; 1,000, 10,000 or 50,000 landed lines; a 7, 30 or 100-day streak. A milestone's day is the first **Day** its cumulative total reaches the threshold, and each one is recorded once.

**Next Milestone**:
The nearest uncrossed threshold per kind, shown on **Milestones** and **Today** with progress toward it. Progress runs from the last crossed threshold to the next, and the ETA is projected from the average pace since the first day of history.
_Avoid_: target, goal

### Push Notifications

**Device Registration**:
One iPhone's APNs device token, environment (sandbox for Debug, production otherwise) and device id, stored per signed-in GitHub login in Workers KV (`CAIRN_KV`). Signed out devices are removed before the session is cleared. Apple's `410`/`Unregistered` response removes a dead device automatically.
_Avoid_: subscription, token record

**Push Notification**:
An iPhone alert from the hourly cron or `/api/push/check`, covering a met **Weekly Goal** or **Per-repo Goal** ("Weekly goal met", "Goal met · <repo>"), a **New Record** ("New record"), a crossed **Milestone** ("Milestone crossed"), or **Streak Open**. Detection reuses the existing records, goals, milestones and streak logic; each event is deduped per login so it sends once after at least one device accepts it.
_Avoid_: reminder, alert

**Streak Open**:
A **Push Notification** sent at or after 20:00 Europe/London when the **Streak** is longer than zero but today has no **Landed Work** yet. It names a still-open streak, not a broken one.
_Avoid_: streak warning, streak lost

**Push Deep Link**:
The `cairn://` URL in a **Push Notification** that opens the matching view when tapped: `cairn://today` for goals and an open streak, `cairn://records` for a **New Record**, `cairn://milestones` for a **Milestone**, and `cairn://settings` for notification preferences.
_Avoid_: notification action, callback URL

### Views

**Today**:
The current **Day**'s landed work; the home view.

**History**:
The trailing 12 weeks of landed work; the second view. Toggles to **All time** for every merge Cairn has seen, including before the 12-week window.

**Records**:
The iPhone view of **Personal Bests** and any **New Record** claimed today, opened by a **New Record** **Push Notification**.

**Day View**:
A single **Day**'s page: every merged pull request that Day, grouped by repo, reachable from Today, History or a repo page.

**Repo View**:
A single **Tracked Repo**'s pages: all-time totals, weeks, and its pull requests grouped by day.

**Compare**:
Two periods side by side at `/compare`, measured in PRs merged, landed lines, repos with work and active days, with a per-repo breakdown and a delta from A to B. Periods are whole calendar months drawn from the history Cairn holds; a range that runs past the first day or today is clipped to it.

**Year in Review**:
The `/year/<YYYY>` page: the calendar year's PRs, landed lines, repos, best day, best month, top repo, best streak and active days, plus a month-by-month chart and a per-repo breakdown. For the current year it covers 1 Jan up to today; its share card is `/year/<YYYY>.png`, rendered on demand for signed-in users.

**Public Profile**:
The shareable, signed-out page at `/u/<login>` for the configured GitHub login. It selects only **Landed Work** in public **Tracked Repos** from the warm snapshot over the last 12 weeks: PRs, landed lines, this year, active days, streak, best day and month, top five repos by landed lines and up to six recent public highlights. Any other login returns 404; a snapshot with no public repo list reads cold.
_Avoid_: portfolio page

**Public Profile Card**:
The 1200×630 PNG at `/u/<login>.png` used as the **Public Profile** link preview, rendered from the same public-only selection. Returns 404 when the snapshot is cold or the login has no public work.

**Weekly Digest**:
Last Monday-to-Sunday week's numbers — PRs, lines, repos, best day and streak — shown at `/digest` with a **Weekly Narrative** at the top, in the email from `bun run digest`, and in the weekly share card.

### Digest narrative

**Weekly Narrative**:
A short paragraph at the top of the **Weekly Digest** summarizing what landed last week from real PR titles and **Landed Lines**, plus one line on what moved least. Written by Workers AI and cached; never invents numbers.
_Avoid_: AI summary, blurb, recap

**Snapshot Generation**:
A stable fingerprint of one **Weekly Digest**'s content: prompt version, week, totals, streak, busiest day, days, repos and pull requests. The **Weekly Narrative** is cached by week and Snapshot Generation, so editing the digest or moving to a new week regenerates it.
_Avoid_: cache key, hash, version

**Template Fallback**:
The deterministic plain-text **Weekly Narrative** used when Workers AI is unavailable, errors, times out or returns copy that fails validation (invented numbers, missing a real title, em dashes or dishonest quiet week wording). Cached like a model narrative and labelled "Plain summary".
_Avoid_: fallback text, default copy

**Share Card**:
A server-rendered PNG of today's, this week's or the year's totals (`/share/today.png`, `/share/week.png`, `/year/<YYYY>.png`) in the Ops palette, used for link previews. The **Public Profile** has its own **Public Profile Card** at `/u/<login>.png`.

**Badge**:
Public shields.io-style SVG at `/badge.svg` showing today's **Landed Work** or the **Streak** (`?stat=prs` default, `?stat=streak`), rendered from the warm snapshot so it needs no auth. Shows `—` when the snapshot is cold.
_Avoid_: shield, sticker

**README Card**:
Public 800×208 SVG stat card at `/card/streak.svg` or `/card/alltime.svg` in the Ops palette, rendered from the warm snapshot so it needs no auth and showing `—` when cold. The **Streak** card adds longest streak, active days and today's PRs; the **All time** card shows all-time PRs merged, landed lines, active days and repos.
_Avoid_: widget, banner

**Overall**:
The all-repos total, shown alongside the per-repo breakdown.

**Settings**:
The `/settings` page listing every **Tracked Repo** with its visibility switch, **Display Name** field and a "Use GitHub description" fill. Changes save immediately and persist per signed-in GitHub login in Workers KV (`CAIRN_KV`), with a local file fallback in dev.
