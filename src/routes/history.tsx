import { createFileRoute, Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { ActivityHeatmap, HeatmapFooter } from '~/components/ops/Heatmap'
import { MergePills } from '~/components/ops/MergePills'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { WeekStrip } from '~/components/ops/WeekStrip'
import {
  addDays,
  daysBetween,
  formatDayLabel,
  formatWeekLabel,
  plural,
  repoSlug,
  weekStart,
} from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import type { DashboardData } from '~/server/dashboard'
import { requireDashboard } from '~/server/loaders'
import opsCss from '~/styles/ops.css?url'

const DAY_PILL_LIMIT = 5

export const Route = createFileRoute('/history')({
  head: () => ({
    meta: shareMeta('History', 'The trailing 12 weeks of landed work, day by day.', 'week.png'),
    links: [{ rel: 'stylesheet', href: opsCss }],
  }),
  validateSearch: (search: Record<string, unknown>): { day?: string } => {
    const day = search.day
    return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? { day } : {}
  },
  loader: () => requireDashboard(),
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="history" variant="history" />,
  component: HistoryPage,
})

function HistoryPage() {
  const result = Route.useLoaderData()
  const search = Route.useSearch()
  if (result.error !== null || result.data === null)
    return <OpsError message={result.error ?? 'Not signed in'} />
  return <HistoryView data={result.data} initialDay={search.day} />
}

function HistoryView({ data, initialDay }: { data: DashboardData; initialDay?: string }) {
  const dayIndex = useMemo(() => new Map(data.days.map((d) => [d.day, d])), [data.days])
  const [selected, setSelected] = useState<string>(() =>
    initialDay && dayIndex.has(initialDay) ? initialDay : data.today,
  )
  const selectedDay = dayIndex.get(selected) ?? data.todaySummary
  const selectedWeekStart = weekStart(selectedDay.day)
  const selectedWeek = data.weeks.find((week) => week.startDay === selectedWeekStart) ?? {
    startDay: selectedWeekStart,
    landedWork: 0,
    landedLines: 0,
  }

  const selectedWeekDays = daysBetween(selectedWeekStart, addDays(selectedWeekStart, 6)).map((day) => ({
    day,
    landedWork: dayIndex.get(day)?.landedWork ?? 0,
    isFuture: day > data.today,
  }))
  const selectedWeekTop = daysBetween(selectedWeekStart, addDays(selectedWeekStart, 6))
    .flatMap((day) => dayIndex.get(day)?.prs ?? [])
    .sort((a, b) => b.landedLines - a.landedLines)
    .slice(0, 2)

  const maxWeekWork = Math.max(1, ...data.weeks.map((week) => week.landedWork))
  const currentWeekStart = weekStart(data.today)

  return (
    <OpsShell active="history">
      <header className="ops-head">
        <div className="ops-title-wrap">
          <h1 className="ops-title">History</h1>
          <span className="ops-date">
            12 weeks to {formatDayLabel(data.today)} · {data.timeZoneLabel}
          </span>
        </div>
        <nav className="ops-toggle" aria-label="History range">
          <Link to="/history" className="is-active" aria-current="page">
            12 weeks
          </Link>
          <Link to="/all-time">All time</Link>
        </nav>
      </header>

      <div className="ops-hist-top">
        <section className="ops-card ops-heat-card">
          <header className="ops-card-head">
            <h2>Pick a day</h2>
            <span>Merged PRs per day</span>
          </header>
          <ActivityHeatmap
            weeks={data.weeks}
            days={dayIndex}
            today={data.today}
            selected={selectedDay.day}
            onPick={setSelected}
          />
          <HeatmapFooter start={data.gridStart} end={data.today} />
        </section>

        <section className="ops-card ops-day-detail" aria-live="polite">
          <div className="ops-day-head">
            <h2>{formatDayLabel(selectedDay.day)}</h2>
            <span className="ops-day-head-right">
              {selectedDay.day === data.today ? <span className="ops-badge">Today</span> : null}
              {selectedDay.landedWork > 0 ? (
                <Link className="ops-inline-link" to="/day/$day" params={{ day: selectedDay.day }}>
                  Open day
                </Link>
              ) : null}
            </span>
          </div>
          {selectedDay.landedWork === 0 ? (
            <div className="ops-quiet">
              <p className="ops-quiet-title">Quiet day — nothing landed</p>
              <div className="ops-week">
                <span className="ops-week-label">That week</span>
                <WeekStrip days={selectedWeekDays} highlight={selectedDay.day} />
                <p className="ops-week-sum">
                  {formatNumber(selectedWeek.landedWork)} landed · {formatNumber(selectedWeek.landedLines)}{' '}
                  landed lines
                </p>
              </div>
              {selectedWeekTop.length > 0 ? (
                <div className="ops-day-pills">
                  <span className="ops-week-label">Biggest merges that week</span>
                  <MergePills prs={selectedWeekTop} timeZone={data.timeZone} />
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <div className="ops-day-stats">
                <div>
                  <span>Merged</span>
                  <strong>
                    {formatNumber(selectedDay.landedWork)} <em>{plural(selectedDay.landedWork, 'PR')}</em>
                  </strong>
                </div>
                <div>
                  <span>Landed lines</span>
                  <strong>{formatNumber(selectedDay.landedLines)}</strong>
                </div>
              </div>
              <div className="ops-day-pills">
                <MergePills prs={selectedDay.prs.slice(0, DAY_PILL_LIMIT)} timeZone={data.timeZone} />
                {selectedDay.prs.length > DAY_PILL_LIMIT ? (
                  <Link
                    className="ops-more"
                    to="/day/$day"
                    params={{ day: selectedDay.day }}
                    aria-label={`${selectedDay.prs.length - DAY_PILL_LIMIT} more merged pull requests — open ${formatDayLabel(selectedDay.day)}`}
                  >
                    +{selectedDay.prs.length - DAY_PILL_LIMIT} more merged PR
                    {plural(selectedDay.prs.length - DAY_PILL_LIMIT, '')}
                    <span aria-hidden="true">→</span>
                  </Link>
                ) : null}
              </div>
            </>
          )}
        </section>
      </div>

      <section className="ops-card ops-weeks">
        <header className="ops-card-head">
          <h2>Week by week</h2>
          <span>Merged PRs per week · outline = this week</span>
        </header>
        <div className="ops-bars ops-bars-weeks">
          {data.weeks.map((week) => {
            const height =
              week.landedWork === 0 ? 0 : Math.max(8, Math.round((week.landedWork / maxWeekWork) * 100))
            return (
              <div
                className={`ops-bar-col${week.startDay === currentWeekStart ? ' is-current' : ''}`}
                key={week.startDay}
                title={`Week of ${formatWeekLabel(week.startDay)}: ${week.landedWork} landed, ${formatNumber(week.landedLines)} lines`}
              >
                <span className="ops-bar-value">{week.landedWork}</span>
                <span className="ops-bar-track">
                  <span className="ops-bar-fill" style={{ transform: `scaleY(${height / 100})` }} />
                </span>
                <span className="ops-bar-label">{formatWeekLabel(week.startDay)}</span>
                <span className="ops-bar-tick" aria-hidden="true">
                  {formatWeekLabel(week.startDay)}
                </span>
              </div>
            )
          })}
        </div>
      </section>

      <section className="ops-card ops-repos">
        <header className="ops-card-head">
          <h2>By repo</h2>
          <span>Last 12 weeks</span>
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
            {data.repoTotals.map((repo) => (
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
                        style={{
                          transform: `scaleX(${repo.landedWork / Math.max(1, data.overall.landedWork)})`,
                        }}
                      />
                    </span>
                    <em>{Math.round((repo.landedWork / Math.max(1, data.overall.landedWork)) * 100)}%</em>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="repo">Overall</td>
              <td className="num">{formatNumber(data.overall.landedWork)}</td>
              <td className="num">{formatNumber(data.overall.landedLines)}</td>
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
    </OpsShell>
  )
}
