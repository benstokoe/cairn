import { createFileRoute, Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { OpsError, OpsShell } from '~/components/ops/OpsShell'
import { IconCheck } from '~/components/variants/icons'
import { addDays, formatDayLabel, formatWeekLabel, heatLevel, plural, weekStart } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import type { DashboardData } from '~/server/dashboard'
import { requireDashboard } from '~/server/loaders'
import opsCss from '~/styles/ops.css?url'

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
  component: HistoryPage,
})

const WEEKDAY_LABELS: Record<number, string> = { 0: 'Mon', 2: 'Wed', 4: 'Fri' }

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

  const maxWeekWork = Math.max(1, ...data.weeks.map((week) => week.landedWork))
  const maxRepoWork = Math.max(1, ...data.repoTotals.map((repo) => repo.landedWork))
  const currentWeekStart = weekStart(data.today)

  return (
    <OpsShell active="history">
      <header className="ops-head">
        <div className="ops-title-wrap">
          <h1 className="ops-title">History</h1>
          <span className="ops-date">12 weeks to {formatDayLabel(data.today)} · Europe/London</span>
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
            <h2>Last 12 weeks</h2>
            <span>Merged PRs per day — pick a day</span>
          </header>
          <div className="ops-hist-heat">
            <div className="ops-hist-weekdays" aria-hidden="true">
              {Array.from({ length: 7 }, (_, index) => (
                <span className="ops-hist-weekday" key={index}>
                  {WEEKDAY_LABELS[index] ?? ''}
                </span>
              ))}
            </div>
            {data.weeks.map((week) => (
              <div className="ops-hist-col" key={week.startDay}>
                {Array.from({ length: 7 }, (_, index) => {
                  const day = addDays(week.startDay, index)
                  const summary = dayIndex.get(day)
                  const isFuture = day > data.today || !summary
                  const landedWork = summary?.landedWork ?? 0
                  const classes = [
                    'ops-cell',
                    `heat-${heatLevel(landedWork)}`,
                    isFuture ? 'is-future' : '',
                    day === selectedDay.day ? 'is-selected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')
                  const label = isFuture
                    ? formatDayLabel(day)
                    : landedWork === 0
                      ? `${formatDayLabel(day)}: quiet day — nothing landed`
                      : `${formatDayLabel(day)}: ${landedWork} ${plural(landedWork, 'pull request')} merged`
                  return (
                    <button
                      type="button"
                      className={classes}
                      key={day}
                      disabled={isFuture}
                      aria-label={label}
                      aria-pressed={day === selectedDay.day}
                      title={label}
                      onClick={() => setSelected(day)}
                    />
                  )
                })}
              </div>
            ))}
          </div>
          <div className="ops-heat-foot">
            <span>
              {formatDayLabel(data.gridStart)} – {formatDayLabel(data.today)}
            </span>
            <span className="ops-legend" aria-hidden="true">
              <span>Less</span>
              {([0, 1, 2, 3, 4] as const).map((level) => (
                <span className={`ops-swatch heat-${level}`} key={level} />
              ))}
              <span>More</span>
            </span>
          </div>
        </section>

        <section className="ops-card ops-day-detail" aria-live="polite">
          <div className="ops-day-head">
            <h2>{formatDayLabel(selectedDay.day)}</h2>
            <span className="ops-day-head-right">
              {selectedDay.day === data.today ? <span className="ops-badge">Today</span> : null}
              <Link className="ops-inline-link" to="/day/$day" params={{ day: selectedDay.day }}>
                Open day
              </Link>
            </span>
          </div>
          {selectedDay.landedWork === 0 ? (
            <div className="ops-quiet">
              <div className="ops-quiet-num">0</div>
              <p className="ops-quiet-title">Quiet day — nothing landed</p>
              <p className="ops-quiet-sub">
                Week so far: {formatNumber(selectedWeek.landedWork)}{' '}
                {plural(selectedWeek.landedWork, 'landed')} · {formatNumber(selectedWeek.landedLines)}{' '}
                {plural(selectedWeek.landedLines, 'line')}
              </p>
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
              <ul className="ops-merges">
                {selectedDay.prs.map((pr) => (
                  <li key={`${pr.repo}#${pr.number}`}>
                    <a className="ops-merge" href={pr.url} target="_blank" rel="noreferrer">
                      <span className="ops-merge-top">
                        <span className="ops-merge-repo">{pr.repoName}</span>
                        <span className="ops-merge-num">#{pr.number}</span>
                        <span className="ops-merge-lines">+{formatNumber(pr.landedLines)}</span>
                      </span>
                      <span className="ops-merge-title">{pr.title}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <section className="ops-card ops-weeks">
        <header className="ops-card-head">
          <h2>Week by week</h2>
          <span>Last 12 weeks</span>
        </header>
        <div className="ops-bars">
          {data.weeks.map((week) => {
            const height =
              week.landedWork === 0 ? 2 : Math.max(8, Math.round((week.landedWork / maxWeekWork) * 100))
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
                <span className="ops-bar-label">
                  <span className="ops-bar-label-long">{formatWeekLabel(week.startDay)}</span>
                  <span className="ops-bar-label-short">{formatWeekLabel(week.startDay).split(' ')[0]}</span>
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
                  <Link className="ops-repo-link" to="/repo/$name" params={{ name: repo.repoName }}>
                    {repo.repoName}
                  </Link>
                  <span className="ops-check" aria-hidden="true">
                    <IconCheck size={11} />
                  </span>
                </td>
                <td className="num">{formatNumber(repo.landedWork)}</td>
                <td className="num">{formatNumber(repo.landedLines)}</td>
                <td className="bar-col">
                  <span className="ops-table-share">
                    <span
                      className="ops-share-fill"
                      style={{ transform: `scaleX(${repo.landedWork / maxRepoWork})` }}
                    />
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
                  <span className="ops-share-fill is-full" style={{ transform: 'scaleX(1)' }} />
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
