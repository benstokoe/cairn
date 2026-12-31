# Cairn

Cairn measures how productive you have been building software with AI, from GitHub alone.

## Language

### Measure

**Landed Work**:
A pull request merged into a **Tracked Repo**'s default branch. The unit of the headline number.
_Avoid_: task, completed item, done

**Tracked Repo**:
A repository under the signed-in GitHub account pushed within the last 90 days, any pinned repo, or a **Contributed Repo**. Every account has its own set.
_Avoid_: project

**Contributed Repo**:
A repository outside the signed-in GitHub account where that account authored at least one merged pull request, discovered by an author search rather than a push date. Unlike an owned repo, only the PRs that account authored count as **Landed Work**.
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
A **Day** with no **Landed Work**. Shown as zero with a quiet message, never as a failure or a warning. A Quiet Day that is a **Rest Day** is skipped, and one covered by a **Grace Day** keeps a **Streak** alive; otherwise it breaks the Streak.
_Avoid_: zero day, missed day, inactive day

**Check-in**:
A per-login marker that today was checked in, recorded from the iPhone widget or `POST /api/checkin`. Stored separately from **Landed Work**; it never changes the **Streak** or **Weekly Goal**. Shown as "Checked in" on the Check-in widget face.
_Avoid_: streak freeze, check-in PR

### Time

**Day**:
A calendar day from midnight to midnight in the time zone set on **Settings** (default `Europe/London`). Every view buckets merges, Weeks, months and Streaks by this day boundary.

**Active Day**:
A **Day** with at least one **Landed Work**. Only Active Days count toward a **Streak** and appear as active days in totals, best-streak records, milestones and the year in review. Working on a **Rest Day** still makes it an Active Day; a **Grace Day** never counts as active.
_Avoid_: worked day, streak day

**Rest Day**:
A day of the week configured on **Settings** (default Saturday and Sunday). Rest Days are skipped when counting a **Streak**: no work is expected and they neither break the run nor count as active. A Rest Day with Landed Work still counts as an Active Day.
_Avoid_: weekend, off day

**Grace Day**:
One quiet non-rest **Day** covered by a **Streak**'s grace budget without breaking the run. Grace Days keep the Streak alive but never count as Active Days. The budget is `graceDays` per **Grace Window** (default one day per seven), and each new run starts with a fresh budget.
_Avoid_: cheat day, free day, pass

**Grace Window**:
The Monday-anchored window of days over which the grace budget applies (default seven days, configurable from 1 to 30 on **Settings**). Each window gets its own budget; missed non-rest days consume grace within that window. A missed non-rest day with no grace left breaks the Streak and starts a new run.
_Avoid_: grace period, allowance window

**Streak**:
A run of **Active Days** with no unbridged **Quiet Day**, using the time zone, **Rest Days** and grace budget set on **Settings** (default `Europe/London`, Saturday and Sunday rest, one **Grace Day** per seven-day **Grace Window**). Rest Days are skipped, grace bridges a quiet non-rest day without counting as active, and a missed non-rest day without grace left breaks the run. A quiet today is pending and does not break the run or consume grace; trailing quiet non-rest days before today can use grace. Streaks are uncapped, counted over all-time history, and shared by Today, History, all-time, milestones, the year in review, the weekly digest, share cards, the badge, the JSON API and the iOS app.
_Avoid_: streak count, streak run

**Streak at Risk**:
A **Streak** above 0 with no **Landed Work** yet today. Shown as "At risk" on the Streak widget face until a merge lands; the streak resets only when the day ends quiet.
_Avoid_: broken streak, streak warning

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

**Time to Merge**:
The elapsed time from a pull request being opened to being merged. Shown as a median and p75 (the value 75% of merges finish within) across all tracked history and for each Monday-to-Sunday week in the trailing 12 weeks. Merged pull requests without both timestamps are left out of the stats.
_Avoid_: cycle time, lead time

**PR Size Bucket**:
A range of **Landed Lines** for pull requests merged in the trailing 12 weeks: 0–50, 51–150, 151–500, 501–1,500 and 1,501+. Shown as counts and shares in the PR size card on **Flow**.

**Aging Bucket**:
An age range for an open pull request: under 1 day, 1–2 days, 3–6 days, 7–13 days, 14–29 days and 30 days or more. Shown on **Flow** over the open pull requests authored by the signed-in user.
_Avoid_: staleness bucket, old bucket

**Reviews Given**:
Review submissions and pull request conversation comments left by the signed-in user on pull requests authored by someone else. Self-authored pull requests and comments on them are excluded. Shown on **Flow** as a weekly chart for the trailing 12 weeks plus all-time totals for pull requests reviewed, reviews and comments.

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

**Flow**:
The `/flow` view: median and p75 **Time to Merge** per week and all time, PRs merged, **Reviews Given** on other people's pull requests, **PR Size Bucket** shares, open pull requests authored by the signed-in user with **Aging Bucket** counts, and pull requests waiting on their review. Merge metrics come from tracked repos; review and open-work metrics come from GitHub search. A section whose GitHub query fails shows an unavailable note while the rest of the page still loads.

**Day View**:
A single **Day**'s page: every merged pull request that Day, grouped by repo, reachable from Today, History or a repo page.

**Repo View**:
A single **Tracked Repo**'s pages: all-time totals, weeks, and its pull requests grouped by day.

**Compare**:
Two periods side by side at `/compare`, measured in PRs merged, landed lines, repos with work and active days, with a per-repo breakdown and a delta from A to B. Periods are whole calendar months drawn from the history Cairn holds; a range that runs past the first day or today is clipped to it.

**Year in Review**:
The `/year/<YYYY>` page: the calendar year's PRs, landed lines, repos, best day, best month, top repo, best streak and active days, plus a month-by-month chart and a per-repo breakdown. For the current year it covers 1 Jan up to today. Its share card is `/year/<YYYY>.png` for the signed-in account, or `/u/<login>/year/<YYYY>.png` and `/year/<YYYY>.png?login=<login>` for a public-only year card; both render PNGs on demand from public repositories only.

**Public Profile**:
The shareable, signed-out page at `/u/<login>` for any stored GitHub login. It selects only **Landed Work** in public **Tracked Repos** from that login's warm snapshot over the last 12 weeks: PRs, landed lines, this year, active days, streak, best day and month, top five repos by landed lines and up to six recent public highlights. A login with a token or snapshot but no snapshot yet reads cold; a login Cairn has never stored returns 404. A snapshot with no public repo list reads cold.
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

**Slack Digest**:
A scheduled message to each login's Slack **Incoming Webhook** set on **Settings**, sent by a Cloudflare cron at 08:00 UTC. Daily covers yesterday; weekly covers the last full Monday-to-Sunday week and sends on Mondays only. Carries PRs merged, landed lines, streak, weekly goal progress, per-repo goals, PR links and buttons to Cairn. Each login's config, marker and encrypted GitHub token stay separate, and one login's failure cannot block another's send. A **test** send uses the saved settings and never moves the **Last-Sent Marker**.
_Avoid_: Slack bot, Slack notification

**Incoming Webhook**:
The Slack URL from Slack admin → Apps → Incoming Webhooks that Cairn posts the **Slack Digest** to. Stored server-side in Workers KV per login (`cairn:slack:config:<login>`), never returned in full or logged; Settings shows only a masked hint like `https://hooks.slack.com/…1234`.
_Avoid_: Slack token, webhook secret

**Last-Sent Marker**:
The per-login KV record (`cairn:slack:last-sent:<login>`) of which digest period was last delivered (`daily:<yesterday>` or `weekly:<last Monday>`), written only after Slack accepts the post. A run whose marker already matches skips, so retries and duplicate cron fires do not double-post.
_Avoid_: receipt, lock

**Share Card**:
A server-rendered PNG of today's, this week's or the year's public-repo totals (`/share/today.png`, `/share/week.png`, `/year/<YYYY>.png`, with optional `?login=<login>`) in the Ops palette, used for link previews. A warmed login's snapshot renders publicly; signed-out requests without `login` return 404. The **Public Profile** has its own **Public Profile Card** at `/u/<login>.png`.

**Badge**:
Public shields.io-style SVG at `/badge.svg` showing today's **Landed Work** or the **Streak** (`?stat=prs` default, `?stat=streak`) from the public-only warm snapshot (`?login=<login>`), so it needs no auth. Shows `—` when the snapshot is cold, `login` is missing while signed out, or the login is unknown.
_Avoid_: shield, sticker

**README Card**:
Public 800×208 SVG stat card at `/card/streak.svg` or `/card/alltime.svg` in the Ops palette, rendered from the public-only warm snapshot (`?login=<login>`) so it needs no auth and showing `—` when cold or unknown. The **Streak** card adds longest streak, active days and today's PRs; the **All time** card shows all-time PRs merged, landed lines, active days and repos.
_Avoid_: widget, banner

**Overall**:
The all-repos total, shown alongside the per-repo breakdown.

**Settings**:
The `/settings` page listing every **Tracked Repo** with its visibility switch, **Display Name** field, "Use GitHub description" fill and goal editor, plus a Streak fairness form for the time zone, **Rest Days**, grace days and **Grace Window**. A **Slack Digest** card below the repo list stores the **Incoming Webhook**, cadence, Scheduled/Paused switch, masked hint, last-sent time and a Send test button. Repository changes save immediately; Streak fairness saves with "Save streak rules". Everything persists per signed-in GitHub login in Workers KV (`CAIRN_KV`), with a local file fallback in dev. Slack settings, sync state and the GitHub token of each login are stored separately, so changing one account never changes another's.
