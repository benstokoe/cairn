import { createFileRoute, Link } from '@tanstack/react-router'
import { ActivityHeatmap, HeatmapFooter } from '~/components/ops/Heatmap'
import { MergePills } from '~/components/ops/MergePills'
import { MilestoneCallout } from '~/components/ops/Milestones'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { NewRecordCallout } from '~/components/ops/Records'
import { RepoGoalsCard } from '~/components/ops/RepoGoals'
import { WeekStrip } from '~/components/ops/WeekStrip'
import { IconArrow, IconChart, IconFlame, IconRepo } from '~/components/variants/icons'
import { formatDayLabel, plural, repoSlug } from '~/lib/domain'
import { formatNumber, formatShortDay, statValueClass } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import type { Milestones } from '~/lib/milestones'
import type { NewRecord } from '~/lib/records'
import { streakConfigCopy } from '~/lib/streak'
import type { DashboardData } from '~/server/dashboard'
import { requireMilestones, requireRecordHighlights } from '~/server/guards'
import { requireDashboard } from '~/server/loaders'
import goalsCss from '~/styles/goals.css?url'
import milestonesCss from '~/styles/milestones.css?url'
import opsCss from '~/styles/ops.css?url'
import recordsCss from '~/styles/records.css?url'

export const Route = createFileRoute('/')({
  head: () => ({
    meta: shareMeta('Today', 'How much software landed today, measured from GitHub.'),
    links: [
      { rel: 'stylesheet', href: opsCss },
      { rel: 'stylesheet', href: recordsCss },
      { rel: 'stylesheet', href: goalsCss },
      { rel: 'stylesheet', href: milestonesCss },
    ],
  }),
  loader: async () => {
    const [dashboard, records, milestones] = await Promise.all([
      requireDashboard(),
      requireRecordHighlights(),
      requireMilestones(),
    ])
    return { dashboard, records, milestones }
  },
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="today" variant="today" />,
  component: TodayPage,
})

function Delta({ today, prev }: { today: number; prev: number | undefined }) {
  if (prev === undefined) return null
  const diff = today - prev
  if (diff === 0) return <span className="ops-delta is-flat">same as yesterday</span>
  const up = diff > 0
  return (
    <span className={`ops-delta ${up ? 'is-up' : 'is-down'}`}>
      <span className="ops-delta-arrow" aria-hidden="true">
        {up ? '▲' : '▼'}
      </span>
      {up ? '+' : '−'}
      {formatNumber(Math.abs(diff))} vs yesterday
    </span>
  )
}

function GoalProgress({ goal }: { goal: { target: number; landedWork: number } }) {
  const target = Math.max(1, goal.target)
  const landed = goal.landedWork
  const met = landed >= target
  const overshoot = landed > target
  const scale = Math.max(target, landed)
  const fillPct = landed / scale
  const goalPct = target / scale
  return (
    <div className={`ops-goal${met ? ' is-met' : ''}`}>
      <div className="ops-goal-row">
        <span className="ops-goal-label">Weekly goal</span>
        <span className="ops-goal-count">
          {met
            ? `goal ${formatNumber(target)} · ${formatNumber(landed)} merged`
            : `${formatNumber(landed)} of ${formatNumber(target)} merged`}
        </span>
      </div>
      <span
        className="ops-goal-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={scale}
        aria-valuenow={landed}
        aria-label="Weekly PR goal"
      >
        <span className="ops-goal-fill" style={{ transform: `scaleX(${fillPct})` }} />
        {overshoot ? (
          <>
            <span className="ops-goal-over" style={{ left: `${goalPct * 100}%` }} />
            <span className="ops-goal-marker" style={{ left: `${goalPct * 100}%` }} aria-hidden="true" />
          </>
        ) : null}
      </span>
    </div>
  )
}

function TodayPage() {
  const result = Route.useLoaderData()
  const dashboard = result.dashboard
  if (dashboard.error !== null || dashboard.data === null)
    return <OpsError message={dashboard.error ?? 'Not signed in'} />
  return (
    <TodayView
      data={dashboard.data}
      records={result.records.data?.newRecords ?? []}
      milestones={result.milestones.data}
    />
  )
}

function TodayView({
  data,
  records,
  milestones,
}: {
  data: DashboardData
  records: NewRecord[]
  milestones: Milestones | null
}) {
  const today = data.todaySummary
  const quiet = today.landedWork === 0
  const dayIndex = new Map(data.days.map((day) => [day.day, day]))
  const yesterday = data.days.length > 1 ? data.days[data.days.length - 2] : undefined
  const totalWork = data.overall.landedWork
  const avgDay = data.days.length ? Math.round(totalWork / data.days.length) : 0
  const bestDay = data.days.reduce(
    (best, day) => (day.landedWork > best.landedWork ? day : best),
    data.days[0],
  )
  const weekDays = data.weekSoFar.days
  const weekStartDay = weekDays[0].day
  const weekBest = weekDays
    .filter((day) => !day.isFuture)
    .reduce<{ day: string; landedWork: number } | null>(
      (best, day) => (best === null || day.landedWork > best.landedWork ? day : best),
      null,
    )
  const weekTop = data.days
    .filter((day) => day.day >= weekStartDay)
    .flatMap((day) => day.prs)
    .sort((a, b) => b.landedLines - a.landedLines)
    .slice(0, 2)

  return (
    <OpsShell active="today">
      <header className="ops-head">
        <div className="ops-title-wrap">
          <h1 className="ops-title">Today</h1>
          <span className="ops-date">
            {formatDayLabel(data.today)} · {data.timeZoneLabel}
          </span>
        </div>
      </header>

      <NewRecordCallout records={records} />

      {milestones ? <MilestoneCallout milestones={milestones} /> : null}

      <section className="ops-tiles" aria-label="Today at a glance">
        <div className="ops-tile ops-tile-primary">
          <div className="ops-tile-top">
            <span className="ops-tile-label">PRs merged</span>
            <span className="ops-tile-icon">
              <IconArrow />
            </span>
          </div>
          <div className={statValueClass(formatNumber(today.landedWork))}>
            {formatNumber(today.landedWork)}
          </div>
          <div className="ops-tile-foot">
            <Delta today={today.landedWork} prev={yesterday?.landedWork} />
            <span className="ops-tile-sub">{plural(today.landedWork, 'pull request')} today</span>
            <GoalProgress goal={data.goal} />
          </div>
        </div>

        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Landed lines</span>
            <span className="ops-tile-icon">
              <IconChart />
            </span>
          </div>
          <div className={statValueClass(formatNumber(today.landedLines))}>
            {formatNumber(today.landedLines)}
          </div>
          <div className="ops-tile-foot">
            <Delta today={today.landedLines} prev={yesterday?.landedLines} />
            <span className="ops-tile-sub ops-tile-quiet">
              excluding lockfiles, generated &amp; snapshots
            </span>
          </div>
        </div>

        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Tracked repos</span>
            <span className="ops-tile-icon">
              <IconRepo />
            </span>
          </div>
          <div className={statValueClass(formatNumber(data.trackedRepos.length))}>
            {formatNumber(data.trackedRepos.length)}
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">
              {today.repos.length} {plural(today.repos.length, 'repo')} landed work today
            </span>
            <div className="ops-tile-meter">
              <div className="ops-goal-row">
                <span className="ops-goal-label">Repos active today</span>
                <span className="ops-goal-count">
                  {today.repos.length} of {formatNumber(data.trackedRepos.length)}
                </span>
              </div>
              <span className="ops-goal-track">
                <span
                  className="ops-goal-fill"
                  style={{
                    transform: `scaleX(${Math.min(1, today.repos.length / Math.max(1, data.trackedRepos.length))})`,
                  }}
                />
              </span>
            </div>
          </div>
        </div>

        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Streak</span>
            <span className="ops-tile-icon is-warm">
              <IconFlame />
            </span>
          </div>
          <div className={statValueClass(formatNumber(data.streak), plural(data.streak, 'day'))}>
            {' '}
            {formatNumber(data.streak)}
            <span className="ops-tile-unit">{plural(data.streak, 'day')}</span>
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">Active days only · {streakConfigCopy(data.streakConfig)}</span>
            <div className="ops-tile-meter">
              <div className="ops-goal-row">
                <span className="ops-goal-label">This week</span>
                <span className="ops-goal-count">
                  {data.weekSoFar.days.filter((day) => day.landedWork > 0).length} of 7 days landed
                </span>
              </div>
              <span className="ops-streak-dots" aria-hidden="true">
                {data.weekSoFar.days.map((day) => (
                  <span className={`ops-streak-dot${day.landedWork > 0 ? ' is-on' : ''}`} key={day.day} />
                ))}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="ops-mid">
        <section className="ops-card ops-analytics">
          <header className="ops-card-head">
            <h2>12-week activity</h2>
            <span>Merged PRs per day</span>
          </header>
          <ActivityHeatmap weeks={data.weeks} days={dayIndex} today={data.today} />
          <HeatmapFooter start={data.gridStart} end={data.today} />
          <div className="ops-analytics-stats">
            <div>
              <span className="ops-stat-label">Total landed</span>
              <strong>{formatNumber(totalWork)}</strong>
            </div>
            <div>
              <span className="ops-stat-label">Daily average</span>
              <strong>{formatNumber(avgDay)}</strong>
            </div>
            <div>
              <span className="ops-stat-label">Best day</span>
              <strong>
                {bestDay ? formatNumber(bestDay.landedWork) : '0'}
                <em>{bestDay ? formatShortDay(bestDay.day) : ''}</em>
              </strong>
            </div>
          </div>
        </section>

        <div className="ops-side">
          <section className="ops-card ops-today">
            <header className="ops-card-head">
              <h2>{quiet ? 'Today' : "Today's merges"}</h2>
              <span className="ops-card-meta">
                {today.landedWork} {plural(today.landedWork, 'PR')}
                {today.landedWork > 0 ? (
                  <Link className="ops-inline-link" to="/day/$day" params={{ day: data.today }}>
                    Open day
                  </Link>
                ) : null}
              </span>
            </header>
            {quiet ? (
              <div className="ops-quiet">
                <p className="ops-quiet-title">Quiet day — nothing landed</p>
                <p className="ops-quiet-sub">A calm day. The week so far is still here.</p>
              </div>
            ) : (
              <MergePills prs={today.prs} timeZone={data.timeZone} />
            )}
          </section>

          <section className="ops-card ops-week-card">
            <header className="ops-card-head">
              <h2>This week so far</h2>
              <span>
                {formatShortDay(weekDays[0].day)} – {formatShortDay(weekDays[6].day)}
              </span>
            </header>
            <WeekStrip days={data.weekSoFar.days} highlight={data.today} />
            <p className="ops-week-sum">
              {formatNumber(data.weekSoFar.landedWork)} landed · {formatNumber(data.weekSoFar.landedLines)}{' '}
              landed lines
              {weekBest ? (
                <span className="ops-nowrap">
                  {' '}
                  · best day {formatShortDay(weekBest.day)} ({weekBest.landedWork})
                </span>
              ) : null}
            </p>
          </section>

          <RepoGoalsCard goals={data.repoGoals ?? []} />

          {quiet && weekTop.length > 0 ? (
            <section className="ops-card ops-week-merges">
              <header className="ops-card-head">
                <h2>Biggest merges this week</h2>
                <span>Landed lines</span>
              </header>
              <MergePills prs={weekTop} timeZone={data.timeZone} />
            </section>
          ) : null}
        </div>
      </div>

      {quiet ? null : (
        <section className="ops-card ops-repos">
          <header className="ops-card-head">
            <h2>By repo</h2>
            <span>Today</span>
          </header>
          <table className="ops-table">
            <thead>
              <tr>
                <th>Repo</th>
                <th className="num">PRs</th>
                <th className="num">Landed lines</th>
                <th className="bar-col">Share</th>
              </tr>
            </thead>
            <tbody>
              {today.repos.map((repo) => (
                <tr key={repo.repo}>
                  <td className="repo">
                    <Link className="ops-repo-link" to="/repo/$name" params={{ name: repoSlug(repo.repo) }}>
                      {repo.repoName}
                    </Link>
                  </td>
                  <td className="num">{formatNumber(repo.landedWork)}</td>
                  <td className="num">{formatNumber(repo.landedLines)}</td>
                  <td className="bar-col">
                    <span className="ops-table-share">
                      <span className="ops-share-track">
                        <span
                          className="ops-share-fill"
                          style={{ transform: `scaleX(${repo.landedWork / Math.max(1, today.landedWork)})` }}
                        />
                      </span>
                      <em>{Math.round((repo.landedWork / Math.max(1, today.landedWork)) * 100)}%</em>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="repo">Overall</td>
                <td className="num">{formatNumber(today.landedWork)}</td>
                <td className="num">{formatNumber(today.landedLines)}</td>
                <td className="bar-col">
                  <span className="ops-table-share">
                    <span className="ops-share-track">
                      <span className="ops-share-fill is-full" />
                    </span>
                    <em>100%</em>
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
      )}
    </OpsShell>
  )
}
