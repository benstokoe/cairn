import { DesignSwitcher } from '~/components/DesignSwitcher'
import { formatDayLabel, plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import type { DashboardData, PrSummary } from '~/server/dashboard'

const LETTERS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
const HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24]

const clocks = new Map<string, Intl.DateTimeFormat>()

function clockFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = clocks.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    clocks.set(timeZone, formatter)
  }
  return formatter
}

function timeAt(iso: string, timeZone: string): { label: string; minutes: number } {
  const parts = clockFor(timeZone).formatToParts(new Date(iso))
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0')
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0')
  return {
    label: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    minutes: hour * 60 + minute,
  }
}

function ClockRuler({ prs, timeZone }: { prs: PrSummary[]; timeZone: string }) {
  const maxLines = Math.max(1, ...prs.map((pr) => pr.landedLines))
  return (
    <div className="wb-clock">
      <div className="wb-clock-field">
        {HOURS.map((hour) => (
          <span className="wb-clock-gridline" key={hour} style={{ left: `${(hour / 24) * 100}%` }} />
        ))}
        {prs.map((pr) => {
          const time = timeAt(pr.mergedAt, timeZone)
          const height = 18 + Math.round((Math.min(pr.landedLines, maxLines) / maxLines) * 128)
          return (
            <a
              key={`${pr.repo}#${pr.number}`}
              className="wb-tick"
              style={{ left: `${(time.minutes / 1440) * 100}%`, height: `${height}px` }}
              href={pr.url}
              target="_blank"
              rel="noreferrer"
              title={`${pr.repoName} #${pr.number} · ${time.label} · +${formatNumber(pr.landedLines)} lines — ${pr.title}`}
            >
              <span className="wb-tick-line" />
            </a>
          )
        })}
      </div>
      <div className="wb-clock-axis">
        {HOURS.map((hour) => (
          <span key={hour} style={{ left: `${(hour / 24) * 100}%` }}>
            {String(hour).padStart(2, '0')}
          </span>
        ))}
      </div>
    </div>
  )
}

function WeekTrace({ data }: { data: DashboardData }) {
  return (
    <div className="wb-week">
      <div className="wb-week-head">
        <span>THIS WEEK SO FAR</span>
        <span>
          {formatNumber(data.weekSoFar.landedWork)} LANDED · {formatNumber(data.weekSoFar.landedLines)} LINES
        </span>
      </div>
      <div className="wb-week-row">
        {data.weekSoFar.days.map((day, index) => (
          <div
            className={`wb-week-cell${day.isToday ? ' is-today' : ''}${day.isFuture ? ' is-future' : ''}`}
            key={day.day}
          >
            <span className="wb-week-letter">{LETTERS[index]}</span>
            <span className="wb-week-value">{day.isFuture ? '—' : formatNumber(day.landedWork)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function TraceStrip({ data }: { data: DashboardData }) {
  const recent = data.days.slice(-14)
  const max = Math.max(1, ...recent.map((day) => day.landedWork))
  return (
    <div className="wb-strip" role="img" aria-label="Last 14 days landed work">
      {recent.map((day) => {
        const height = day.landedWork === 0 ? 2 : Math.max(8, Math.round((day.landedWork / max) * 100))
        return (
          <a
            key={day.day}
            className={`wb-strip-col${day.day === data.today ? ' is-today' : ''}${day.landedWork === 0 ? ' is-quiet' : ''}`}
            href={`/history?day=${day.day}`}
            title={`${formatDayLabel(day.day)}: ${day.landedWork} landed`}
          >
            <span className="wb-strip-value">{day.landedWork}</span>
            <span className="wb-strip-track">
              <span className="wb-strip-fill" style={{ height: `${height}%` }} />
            </span>
            <span className="wb-strip-label">{formatDayLabel(day.day).split(' ')[0]}</span>
          </a>
        )
      })}
    </div>
  )
}

export function VariantB({ data }: { data: DashboardData }) {
  const today = data.todaySummary
  const quiet = today.landedWork === 0
  const totalWork = Math.max(1, today.landedWork)

  return (
    <div className="world-b">
      <div className="wb">
        <header className="wb-top">
          <span className="wb-brand">
            CAIRN<span> / TODAY</span>
          </span>
          <DesignSwitcher current="b" />
        </header>

        <section className="wb-stats">
          <div className="wb-stat">
            <span className="wb-stat-label">MERGED TODAY</span>
            <span className="wb-stat-value">
              {formatNumber(today.landedWork)}
              <em>{plural(today.landedWork, 'PR')}</em>
            </span>
          </div>
          <div className="wb-stat">
            <span className="wb-stat-label">RECEIPT · LANDED LINES</span>
            <span className="wb-stat-value">
              {formatNumber(today.landedLines)}
              <em>LINES</em>
            </span>
          </div>
          <div className="wb-stat">
            <span className="wb-stat-label">TRACKED REPOS</span>
            <span className="wb-stat-value">
              {formatNumber(data.trackedRepos.length)}
              <em>REPOS</em>
            </span>
          </div>
          <div className="wb-stat">
            <span className="wb-stat-label">STREAK</span>
            <span className="wb-stat-value">
              {formatNumber(data.streak)}
              <em>DAYS</em>
            </span>
          </div>
        </section>

        <div className="wb-grid">
          <section className="wb-panel wb-clock-panel">
            <header className="wb-panel-head">
              <h2>TODAY'S CLOCK</h2>
              <span>
                {formatDayLabel(data.today)} · {data.timeZoneLabel.toUpperCase()} · {today.prs.length} MERGE
                {today.prs.length === 1 ? '' : 'S'}
              </span>
            </header>
            {quiet ? (
              <div className="wb-empty">
                <span className="wb-empty-title">QUIET DAY — NOTHING LANDED</span>
                <span className="wb-empty-sub">NO MERGES LOGGED ON TODAY'S CLOCK</span>
                <WeekTrace data={data} />
              </div>
            ) : (
              <ClockRuler prs={today.prs} timeZone={data.timeZone} />
            )}
          </section>

          <section className="wb-panel wb-repo-panel">
            <header className="wb-panel-head">
              <h2>BY REPO</h2>
              <span>TODAY</span>
            </header>
            {quiet ? (
              <p className="wb-repo-empty">NOTHING LOGGED TODAY</p>
            ) : (
              <table className="wb-table">
                <thead>
                  <tr>
                    <th>REPO</th>
                    <th className="num">PRS</th>
                    <th className="num">LINES</th>
                    <th className="share">SHARE</th>
                  </tr>
                </thead>
                <tbody>
                  {today.repos.map((repo) => (
                    <tr key={repo.repo}>
                      <td className="repo">{repo.repoName}</td>
                      <td className="num">{formatNumber(repo.landedWork)}</td>
                      <td className="num">{formatNumber(repo.landedLines)}</td>
                      <td className="share">
                        <span className="wb-share-track">
                          <span
                            className="wb-share-fill"
                            style={{ transform: `scaleX(${repo.landedWork / totalWork})` }}
                          />
                        </span>
                        <span className="wb-share-value">
                          {Math.round((repo.landedWork / totalWork) * 100)}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="repo">OVERALL</td>
                    <td className="num">{formatNumber(today.landedWork)}</td>
                    <td className="num">{formatNumber(today.landedLines)}</td>
                    <td className="share">
                      <span className="wb-share-track">
                        <span className="wb-share-fill" style={{ transform: 'scaleX(1)' }} />
                      </span>
                      <span className="wb-share-value">100%</span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </section>

          <section className="wb-panel wb-trace-panel">
            <header className="wb-panel-head">
              <h2>14-DAY TRACE</h2>
              <span>LANDED WORK / DAY</span>
            </header>
            <TraceStrip data={data} />
          </section>
        </div>
      </div>
    </div>
  )
}
