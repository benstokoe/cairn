import { createFileRoute, Link } from '@tanstack/react-router'
import { GError, GShell } from '~/components/g/GShell'
import { Repos } from '~/components/g/Repos'
import { Stones } from '~/components/g/Stones'
import { addDays, formatDayLabel, formatWeekLabel, heatLevel, plural } from '~/lib/domain'
import { formatNumber, formatShortDay } from '~/lib/format'
import type { DashboardData } from '~/server/dashboard'
import { requireDashboard } from '~/server/loaders'
import gCss from '~/styles/g.css?url'

export const Route = createFileRoute('/design/g/')({
  head: () => ({
    meta: [{ title: 'Cairn — Variant G · Today' }],
    links: [{ rel: 'stylesheet', href: gCss }],
  }),
  loader: () => requireDashboard(),
  component: TodayPage,
})

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function TodayPage() {
  const result = Route.useLoaderData()
  if (result.error !== null || result.data === null)
    return <GError active="today" message={result.error ?? 'Not signed in'} />
  return <Today data={result.data} />
}

function monthStart(weeks: DashboardData['weeks'], index: number) {
  const month = formatWeekLabel(weeks[index].startDay).split(' ')[1]
  const previous = weeks[index - 1]
  return previous && formatWeekLabel(previous.startDay).split(' ')[1] === month ? '' : month
}

function Today({ data }: { data: DashboardData }) {
  const today = data.todaySummary
  const quiet = today.landedWork === 0
  const yesterday = data.days[data.days.length - 2]
  const dayIndex = new Map(data.days.map((day) => [day.day, day]))
  const best = data.days.reduce((top, day) => (day.landedWork > top.landedWork ? day : top), today)

  return (
    <GShell active="today">
      <div className="g-today">
        <section className="g-headline" aria-labelledby="g-count">
          <p className="g-date">{formatDayLabel(data.today)} · Europe/London</p>
          <h1 id="g-count">
            <span className="g-count">{formatNumber(today.landedWork)}</span>
            <span className="g-count-label">{plural(today.landedWork, 'pull request')} merged today</span>
          </h1>
          <p className="g-receipt">
            <strong>{formatNumber(today.landedLines)}</strong> landed {plural(today.landedLines, 'line')}
            <span>excluding lockfiles, generated files and snapshots</span>
          </p>
          <dl className="g-facts">
            <div>
              <dt>Streak</dt>
              <dd>
                {formatNumber(data.streak)} {plural(data.streak, 'day')}
              </dd>
            </div>
            {yesterday ? (
              <div>
                <dt>Yesterday</dt>
                <dd>
                  {formatNumber(yesterday.landedWork)} {plural(yesterday.landedWork, 'PR')}
                </dd>
              </div>
            ) : null}
            <div>
              <dt>Tracked repos</dt>
              <dd>{formatNumber(data.trackedRepos.length)}</dd>
            </div>
          </dl>
          {quiet ? null : (
            <>
              <h2 className="g-h2">By repo</h2>
              <Repos repos={today.repos} />
            </>
          )}
        </section>

        <section className="g-cairn" aria-labelledby="g-merges">
          <div className="g-head">
            <h2 className="g-h2" id="g-merges">
              Today's merges
            </h2>
            <Link className="g-link" to="/day/$day" params={{ day: data.today }}>
              Day view
            </Link>
          </div>
          {quiet ? (
            <div className="g-quiet">
              <p>Quiet day — nothing landed</p>
              <span>A calm day. The week so far is still here.</span>
            </div>
          ) : (
            <Stones prs={today.prs} />
          )}
          <span className="g-ground" aria-hidden="true" />
        </section>
      </div>

      <section className="g-week" aria-labelledby="g-week">
        <div className="g-head">
          <h2 className="g-h2" id="g-week">
            This week so far
          </h2>
          <p className="g-goal">
            <strong>
              {formatNumber(data.goal.landedWork)} of {formatNumber(data.goal.target)} PRs
            </strong>{' '}
            weekly goal · {formatNumber(data.weekSoFar.landedLines)} lines
          </p>
        </div>
        <span
          className="g-track"
          role="progressbar"
          aria-label="Weekly PR goal"
          aria-valuemin={0}
          aria-valuemax={data.goal.target}
          aria-valuenow={Math.min(data.goal.landedWork, data.goal.target)}
        >
          <span
            style={{
              transform: `scaleX(${Math.min(1, data.goal.landedWork / Math.max(1, data.goal.target))})`,
            }}
          />
        </span>
        <ol className="g-piles">
          {data.weekSoFar.days.map((day, index) => (
            <li key={day.day} className={day.isToday ? 'is-today' : day.isFuture ? 'is-future' : undefined}>
              <span className="g-pile" aria-hidden="true">
                {Array.from({ length: day.landedWork }, (_, stone) => (
                  <i key={stone} />
                ))}
              </span>
              <strong>{day.isFuture ? '–' : day.landedWork}</strong>
              <span>{WEEKDAYS[index]}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="g-strip" aria-labelledby="g-strip">
        <div className="g-head">
          <h2 className="g-h2" id="g-strip">
            12 weeks
          </h2>
          <p className="g-goal">
            <strong>{formatNumber(data.overall.landedWork)} PRs</strong>
            {best.landedWork > 0 ? ` · best day ${best.landedWork} on ${formatShortDay(best.day)}` : ''}
          </p>
        </div>
        <Link className="g-strip-grid" to="/design/g/history" aria-label="Open 12 weeks of history">
          {data.weeks.map((week, weekIndex) => (
            <span key={week.startDay}>
              <b aria-hidden="true">{monthStart(data.weeks, weekIndex)}</b>
              {Array.from({ length: 7 }, (_, index) => {
                const day = addDays(week.startDay, index)
                const summary = dayIndex.get(day)
                return (
                  <i key={day} className={summary ? `heat-${heatLevel(summary.landedWork)}` : 'is-future'} />
                )
              })}
            </span>
          ))}
        </Link>
      </section>
    </GShell>
  )
}
