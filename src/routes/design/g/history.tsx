import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { GError, GShell } from '~/components/g/GShell'
import { Repos } from '~/components/g/Repos'
import { Stones } from '~/components/g/Stones'
import { addDays, formatDayLabel, formatWeekLabel, heatLevel, plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import type { DashboardData } from '~/server/dashboard'
import { requireDashboard } from '~/server/loaders'
import gCss from '~/styles/g.css?url'

export const Route = createFileRoute('/design/g/history')({
  head: () => ({
    meta: [{ title: 'Cairn — Variant G · History' }],
    links: [{ rel: 'stylesheet', href: gCss }],
  }),
  validateSearch: (search: Record<string, unknown>): { day?: string } => {
    const day = search.day
    return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? { day } : {}
  },
  loader: () => requireDashboard(),
  component: HistoryPage,
})

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function HistoryPage() {
  const result = Route.useLoaderData()
  const search = Route.useSearch()
  if (result.error !== null || result.data === null)
    return <GError active="history" message={result.error ?? 'Not signed in'} />
  return <History data={result.data} initialDay={search.day} />
}

function History({ data, initialDay }: { data: DashboardData; initialDay?: string }) {
  const dayIndex = new Map(data.days.map((day) => [day.day, day]))
  const [selected, setSelected] = useState(initialDay ?? data.today)
  const day = dayIndex.get(selected) ?? data.todaySummary
  const maxWeek = Math.max(1, ...data.weeks.map((week) => week.landedWork))

  return (
    <GShell active="history">
      <div className="g-hist-head">
        <div>
          <p className="g-date">12 weeks to {formatDayLabel(data.today)} · Europe/London</p>
          <h1 className="g-h1">
            {formatNumber(data.overall.landedWork)} {plural(data.overall.landedWork, 'pull request')} merged
          </h1>
          <p className="g-note">{formatNumber(data.overall.landedLines)} landed lines</p>
        </div>
        <nav className="g-range" aria-label="History range">
          <Link to="/design/g/history" aria-current="page">
            12 weeks
          </Link>
          <Link to="/all-time">All time</Link>
        </nav>
      </div>

      <div className="g-hist">
        <section className="g-chart" aria-label="Merged pull requests per week and per day">
          <div className="g-axis" aria-hidden="true">
            <span className="g-axis-week">Wk</span>
            {WEEKDAYS.map((name) => (
              <span key={name}>{name.slice(0, 2)}</span>
            ))}
          </div>
          {data.weeks.map((week, weekIndex) => {
            const [date, month] = formatWeekLabel(week.startDay).split(' ')
            const previous = data.weeks[weekIndex - 1]
            const newMonth = !previous || formatWeekLabel(previous.startDay).split(' ')[1] !== month
            return (
              <div className="g-col" key={week.startDay}>
                <div
                  className="g-col-total"
                  title={`Week of ${formatWeekLabel(week.startDay)}: ${week.landedWork} landed, ${formatNumber(week.landedLines)} lines`}
                >
                  <strong>{week.landedWork}</strong>
                  <span style={{ height: `calc((100% - 22px) * ${week.landedWork / maxWeek})` }} />
                </div>
                {WEEKDAYS.map((name, index) => {
                  const cellDay = addDays(week.startDay, index)
                  const summary = dayIndex.get(cellDay)
                  if (!summary) return <span className="g-cell is-future" key={name} />
                  const count = summary.landedWork
                  const label =
                    count === 0
                      ? `${formatDayLabel(cellDay)}: quiet day — nothing landed`
                      : `${formatDayLabel(cellDay)}: ${count} ${plural(count, 'pull request')} merged`
                  return (
                    <button
                      type="button"
                      key={name}
                      className={`g-cell heat-${heatLevel(count)}`}
                      aria-label={label}
                      title={label}
                      aria-pressed={cellDay === day.day}
                      onClick={() => setSelected(cellDay)}
                    >
                      {count}
                    </button>
                  )
                })}
                <span className="g-col-label">
                  <span>{date}</span>
                  <span>{newMonth ? month : ''}</span>
                </span>
              </div>
            )
          })}
        </section>

        <section className="g-day" aria-live="polite">
          <div className="g-head">
            <h2 className="g-day-title">{formatDayLabel(day.day)}</h2>
            <Link className="g-link" to="/day/$day" params={{ day: day.day }}>
              Open day
            </Link>
          </div>
          {day.landedWork === 0 ? (
            <div className="g-quiet">
              <p>Quiet day — nothing landed</p>
            </div>
          ) : (
            <>
              <p className="g-note">
                {formatNumber(day.landedWork)} {plural(day.landedWork, 'PR')} ·{' '}
                {formatNumber(day.landedLines)} landed lines
              </p>
              <Stones key={day.day} prs={day.prs} />
            </>
          )}
          <span className="g-ground" aria-hidden="true" />
        </section>

        <section className="g-hist-repos">
          <h2 className="g-h2">By repo, last 12 weeks</h2>
          <Repos repos={data.repoTotals} />
        </section>
      </div>
    </GShell>
  )
}
