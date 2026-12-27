import { createFileRoute, Link } from '@tanstack/react-router'
import { ActivityHeatmap, HeatmapFooter } from '~/components/ops/Heatmap'
import { MergePills } from '~/components/ops/MergePills'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { IconArrow, IconChart, IconFlame, IconRepo } from '~/components/variants/icons'
import { formatDayLabel, plural, TIME_ZONE_LABEL } from '~/lib/domain'
import { formatNumber, formatShortDay } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import type { DashboardData } from '~/server/dashboard'
import { requireDashboard } from '~/server/loaders'
import opsCss from '~/styles/ops.css?url'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export const Route = createFileRoute('/')({
  head: () => ({
    meta: shareMeta('Today', 'How much software landed today, measured from GitHub.'),
    links: [{ rel: 'stylesheet', href: opsCss }],
  }),
  loader: () => requireDashboard(),
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="today" />,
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
  const pct = Math.max(0, Math.min(1, goal.landedWork / Math.max(1, goal.target)))
  const met = goal.landedWork >= goal.target
  return (
    <div className={`ops-goal${met ? ' is-met' : ''}`}>
      <div className="ops-goal-row">
        <span className="ops-goal-label">Weekly goal</span>
        <span className="ops-goal-count">
          {met ? 'Goal met · ' : ''}
          {formatNumber(goal.landedWork)} of {formatNumber(goal.target)} PRs
        </span>
      </div>
      <span
        className="ops-goal-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={goal.target}
        aria-valuenow={Math.min(goal.landedWork, goal.target)}
        aria-label="Weekly PR goal"
      >
        <span className="ops-goal-fill" style={{ transform: `scaleX(${pct})` }} />
      </span>
    </div>
  )
}

function TodayPage() {
  const result = Route.useLoaderData()
  if (result.error !== null || result.data === null)
    return <OpsError message={result.error ?? 'Not signed in'} />
  return <TodayView data={result.data} />
}

function TodayView({ data }: { data: DashboardData }) {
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
  const maxRepoWork = Math.max(1, ...today.repos.map((repo) => repo.landedWork))

  return (
    <OpsShell active="today">
      <header className="ops-head">
        <div className="ops-title-wrap">
          <h1 className="ops-title">Today</h1>
          <span className="ops-date">
            {formatDayLabel(data.today)} · {TIME_ZONE_LABEL}
          </span>
        </div>
      </header>

      <section className="ops-tiles" aria-label="Today at a glance">
        <div className="ops-tile ops-tile-primary">
          <div className="ops-tile-top">
            <span className="ops-tile-label">PRs merged</span>
            <span className="ops-tile-icon">
              <IconArrow />
            </span>
          </div>
          <div className="ops-tile-value">{formatNumber(today.landedWork)}</div>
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
          <div className="ops-tile-value">{formatNumber(today.landedLines)}</div>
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
          <div className="ops-tile-value">{formatNumber(data.trackedRepos.length)}</div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">
              {today.repos.length} {plural(today.repos.length, 'repo')} landed work today
            </span>
          </div>
        </div>

        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Streak</span>
            <span className="ops-tile-icon is-warm">
              <IconFlame />
            </span>
          </div>
          <div className="ops-tile-value">
            {formatNumber(data.streak)}
            <span className="ops-tile-unit">{plural(data.streak, 'day')}</span>
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">consecutive days with landed work</span>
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

        <section className="ops-card ops-today">
          <header className="ops-card-head">
            <h2>{quiet ? 'Today' : "Today's merges"}</h2>
            <span className="ops-card-meta">
              {today.landedWork} {plural(today.landedWork, 'PR')}
              <Link className="ops-inline-link" to="/day/$day" params={{ day: data.today }}>
                Open day
              </Link>
            </span>
          </header>
          {quiet ? (
            <div className="ops-quiet">
              <div className="ops-quiet-num">0</div>
              <p className="ops-quiet-title">Quiet day — nothing landed</p>
              <p className="ops-quiet-sub">A calm day. The week so far is still here.</p>
              <div className="ops-week">
                <span className="ops-week-label">This week so far</span>
                <div className="ops-week-row">
                  {data.weekSoFar.days.map((day, index) => (
                    <div
                      className={`ops-week-day${day.isToday ? ' is-today' : ''}${day.isFuture ? ' is-future' : ''}`}
                      key={day.day}
                    >
                      <span className="ops-week-letter">{LETTERS[index]}</span>
                      <span className="ops-week-count">{day.isFuture ? '–' : day.landedWork}</span>
                    </div>
                  ))}
                </div>
                <p className="ops-week-sum">
                  {formatNumber(data.weekSoFar.landedWork)} landed ·{' '}
                  {formatNumber(data.weekSoFar.landedLines)} landed lines
                </p>
              </div>
            </div>
          ) : (
            <MergePills prs={today.prs} />
          )}
        </section>
      </div>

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
                  <Link className="ops-repo-link" to="/repo/$name" params={{ name: repo.repoName }}>
                    {repo.repoName}
                  </Link>
                </td>
                <td className="num">{formatNumber(repo.landedWork)}</td>
                <td className="num">{formatNumber(repo.landedLines)}</td>
                <td className="bar-col">
                  <span className="ops-table-share">
                    <span
                      className="ops-share-fill"
                      style={{ transform: `scaleX(${repo.landedWork / maxRepoWork})` }}
                    />
                    <em>{Math.round((repo.landedWork / Math.max(1, today.landedWork)) * 100)}%</em>
                  </span>
                </td>
              </tr>
            ))}
            {quiet ? (
              <tr>
                <td className="repo is-muted" colSpan={4}>
                  Nothing landed today — quiet day.
                </td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr>
              <td className="repo">Overall</td>
              <td className="num">{formatNumber(today.landedWork)}</td>
              <td className="num">{formatNumber(today.landedLines)}</td>
              <td className="bar-col">
                <span className="ops-table-share">
                  <span
                    className="ops-share-fill is-full"
                    style={{ transform: `scaleX(${quiet ? 0 : 1})` }}
                  />
                  <em>{quiet ? '0%' : '100%'}</em>
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
    </OpsShell>
  )
}
