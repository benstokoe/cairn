import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { ErrorPanel } from '~/components/ErrorPanel'
import { addDays, formatDayLabel, formatWeekLabel, heatLevel, plural, weekStart } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import type { DashboardData } from '~/server/dashboard'
import { getDashboard } from '~/server/fns'

export const Route = createFileRoute('/history')({
  validateSearch: (search: Record<string, unknown>): { day?: string } => {
    const day = search.day
    return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? { day } : {}
  },
  loader: () => getDashboard(),
  component: HistoryPage,
})

const WEEKDAY_LABELS: Record<number, string> = { 0: 'Mon', 2: 'Wed', 4: 'Fri' }

function HistoryPage() {
  const result = Route.useLoaderData()
  if (result.error !== null) return <ErrorPanel message={result.error} />
  return <HistoryView data={result.data} initialDay={Route.useSearch().day} />
}

function HistoryView({
  data,
  initialDay,
}: {
  data: DashboardData
  initialDay?: string
}) {
  const dayIndex = useMemo(() => new Map(data.days.map((d) => [d.day, d])), [data.days])
  const [selected, setSelected] = useState<string>(() =>
    initialDay && dayIndex.has(initialDay) ? initialDay : data.today,
  )
  const selectedDay = dayIndex.get(selected) ?? data.todaySummary
  const selectedWeekStart = weekStart(selectedDay.day)
  const selectedWeek =
    data.weeks.find((week) => week.startDay === selectedWeekStart) ?? {
      startDay: selectedWeekStart,
      landedWork: 0,
      landedLines: 0,
    }

  const maxWeekWork = Math.max(1, ...data.weeks.map((week) => week.landedWork))
  const maxRepoWork = Math.max(1, ...data.repoTotals.map((repo) => repo.landedWork))
  const currentWeekStart = weekStart(data.today)

  return (
    <div>
      <p className="eyebrow">
        <span>History</span>
        <span className="eyebrow-dot">·</span>
        <span>12 weeks to {formatDayLabel(data.today)}</span>
      </p>

      <div className="history-top">
        <section className="panel">
          <h2 className="panel-title">Last 12 weeks</h2>
          <div className="heatmap-wrap" role="grid" aria-label="Merged pull requests per day">
            <div className="weekday-col" aria-hidden="true">
              {Array.from({ length: 7 }, (_, index) => (
                <span className="weekday-label" key={index}>
                  {WEEKDAY_LABELS[index] ?? ''}
                </span>
              ))}
            </div>
            {data.weeks.map((week) => (
              <div className="heat-col" key={week.startDay}>
                {Array.from({ length: 7 }, (_, index) => {
                  const day = addDays(week.startDay, index)
                  const summary = dayIndex.get(day)
                  const isFuture = day > data.today || !summary
                  const landedWork = summary?.landedWork ?? 0
                  const level = heatLevel(landedWork)
                  const classes = [
                    'day-cell',
                    `heat-${level}`,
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
          <div className="heatmap-foot">
            <span>
              {formatDayLabel(data.gridStart)} – {formatDayLabel(data.today)}
            </span>
            <span className="legend" aria-hidden="true">
              <span>Less</span>
              {([0, 1, 2, 3, 4] as const).map((level) => (
                <span className={`legend-swatch heat-${level}`} key={level} />
              ))}
              <span>More</span>
            </span>
          </div>
        </section>

        <section className="panel day-detail" aria-live="polite">
          <div className="day-detail-head">
            <h2 className="day-detail-title">{formatDayLabel(selectedDay.day)}</h2>
            {selectedDay.day === data.today ? <span className="today-badge">Today</span> : null}
          </div>
          {selectedDay.landedWork === 0 ? (
            <div className="quiet">
              <div className="quiet-number">0</div>
              <p className="quiet-title">Quiet day — nothing landed</p>
              <p className="quiet-note">
                Week so far: {formatNumber(selectedWeek.landedWork)}{' '}
                {plural(selectedWeek.landedWork, 'landed')} · {formatNumber(selectedWeek.landedLines)}{' '}
                {plural(selectedWeek.landedLines, 'line')}
              </p>
            </div>
          ) : (
            <>
              <p className="day-detail-meta">
                {formatNumber(selectedDay.landedWork)} {plural(selectedDay.landedWork, 'pull request')} ·{' '}
                {formatNumber(selectedDay.landedLines)} landed {plural(selectedDay.landedLines, 'line')}
              </p>
              <ul className="pr-list">
                {selectedDay.prs.map((pr) => (
                  <li key={`${pr.repo}#${pr.number}`}>
                    <a className="pr-row" href={pr.url} target="_blank" rel="noreferrer">
                      <span className="pr-head">
                        <span className="pr-repo">{pr.repoName}</span>
                        <span className="pr-num">#{pr.number}</span>
                      </span>
                      <span className="pr-lines">+{formatNumber(pr.landedLines)}</span>
                      <span className="pr-title">{pr.title}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      <section className="panel section">
        <h2 className="panel-title">Week by week</h2>
        <div className="weeks-bars">
          {data.weeks.map((week) => {
            const height =
              week.landedWork === 0 ? 0 : Math.max(6, Math.round((week.landedWork / maxWeekWork) * 100))
            return (
              <div
                className={`bar-col${week.startDay === currentWeekStart ? ' is-current' : ''}`}
                key={week.startDay}
                title={`Week of ${formatWeekLabel(week.startDay)}: ${week.landedWork} landed work, ${formatNumber(week.landedLines)} landed lines`}
              >
                <span className="bar-value">{week.landedWork}</span>
                <div className="bar-track">
                  <div className="bar-fill" style={{ transform: `scaleY(${height / 100})` }} />
                </div>
                <span className="bar-label">{formatWeekLabel(week.startDay)}</span>
              </div>
            )
          })}
        </div>
      </section>

      <section className="panel section">
        <h2 className="panel-title">By repo · last 12 weeks</h2>
        <ul className="repo-list">
          {data.repoTotals.map((repo) => (
            <li className="repo-row" key={repo.repo}>
              <div className="repo-head">
                <span className="repo-name">{repo.repoName}</span>
                <span className="repo-stats">
                  <strong>{formatNumber(repo.landedWork)}</strong> {plural(repo.landedWork, 'landed')} ·{' '}
                  {formatNumber(repo.landedLines)} lines
                </span>
              </div>
              <div className="repo-track">
                <div
                  className="repo-fill"
                  style={{ transform: `scaleX(${repo.landedWork / maxRepoWork})` }}
                />
              </div>
            </li>
          ))}
          <li className="repo-row is-overall">
            <div className="repo-head">
              <span className="repo-name">Overall</span>
              <span className="repo-stats">
                <strong>{formatNumber(data.overall.landedWork)}</strong>{' '}
                {plural(data.overall.landedWork, 'landed')} · {formatNumber(data.overall.landedLines)} lines
              </span>
            </div>
            <div className="repo-track">
              <div className="repo-fill" style={{ transform: 'scaleX(1)' }} />
            </div>
          </li>
        </ul>
      </section>
    </div>
  )
}
