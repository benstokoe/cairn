import { DesignSwitcher } from '~/components/DesignSwitcher'
import { formatDayLabel, plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { streakConfigCopy } from '~/lib/streak'
import type { DashboardData } from '~/server/dashboard'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

function seeded(seed: number): number {
  const raw = Math.sin(seed * 12.9898 + 4.1414) * 43758.5453
  return raw - Math.floor(raw)
}

function TallyGroup({ groupIndex }: { groupIndex: number }) {
  const strokes = [0, 1, 2, 3].map((i) => {
    const x = 8 + i * 9
    const lean = (seeded(groupIndex * 7 + i) - 0.5) * 6
    const yTop = 4 + seeded(groupIndex * 13 + i) * 3
    const yBottom = 44 - seeded(groupIndex * 17 + i) * 2
    return (
      <line key={i} x1={x} y1={yTop} x2={x + lean} y2={yBottom} strokeWidth={5.2} strokeLinecap="round" />
    )
  })
  const slashLean = (seeded(groupIndex * 23 + 5) - 0.5) * 2
  return (
    <svg viewBox="0 0 46 48" className="wa-tally-group" aria-hidden="true">
      <g stroke="currentColor" fill="none">
        {strokes}
        <line
          x1={3}
          y1={35 + slashLean}
          x2={41}
          y2={10 - slashLean}
          strokeWidth={5.2}
          strokeLinecap="round"
        />
      </g>
    </svg>
  )
}

function TallySingle({ seed }: { seed: number }) {
  const lean = (seeded(seed) - 0.5) * 6
  return (
    <svg viewBox="0 0 18 48" className="wa-tally-single" aria-hidden="true">
      <g stroke="currentColor" fill="none">
        <line
          x1={9}
          y1={4 + seeded(seed + 1) * 3}
          x2={9 + lean}
          y2={44}
          strokeWidth={5.2}
          strokeLinecap="round"
        />
      </g>
    </svg>
  )
}

export function TallyMarks({ count }: { count: number }) {
  const groups = Math.floor(count / 5)
  const rest = count % 5
  return (
    <div className="wa-tally" role="img" aria-label={`${count} tally marks`}>
      {Array.from({ length: groups }, (_, index) => (
        <TallyGroup groupIndex={index} key={`g${index}`} />
      ))}
      {Array.from({ length: rest }, (_, index) => (
        <TallySingle seed={100 + index} key={`s${index}`} />
      ))}
    </div>
  )
}

export function VariantA({ data }: { data: DashboardData }) {
  const today = data.todaySummary
  const quiet = today.landedWork === 0
  const maxRepoWork = Math.max(1, ...today.repos.map((repo) => repo.landedWork))

  return (
    <div className="world-a">
      <div className="wa-board">
        <header className="wa-top">
          <span className="wa-brand">cairn</span>
          <DesignSwitcher current="a" />
        </header>

        <main className="wa-main">
          <section className="wa-hero">
            <p className="wa-date">
              {formatDayLabel(data.today)} · {data.timeZoneLabel}
            </p>
            <div className={`wa-number${quiet ? ' is-quiet' : ''}`}>{formatNumber(today.landedWork)}</div>
            {quiet ? (
              <p className="wa-title">Quiet day — nothing landed</p>
            ) : (
              <>
                <p className="wa-title">{plural(today.landedWork, 'pull request')} merged today</p>
                <TallyMarks count={today.landedWork} />
                <p className="wa-receipt">
                  <span className="wa-receipt-label">receipt</span> {formatNumber(today.landedLines)} landed{' '}
                  {plural(today.landedLines, 'line')}
                </p>
              </>
            )}
          </section>

          <aside className="wa-side">
            {quiet ? (
              <section className="wa-week">
                <h2>This week so far</h2>
                <div className="wa-week-row">
                  {data.weekSoFar.days.map((day, index) => (
                    <div
                      className={`wa-week-day${day.isToday ? ' is-today' : ''}${day.isFuture ? ' is-future' : ''}`}
                      key={day.day}
                    >
                      <span className="wa-week-letter">{LETTERS[index]}</span>
                      <span className="wa-week-count">
                        {!day.isFuture && day.landedWork > 0 ? day.landedWork : '·'}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="wa-week-sum">
                  {formatNumber(data.weekSoFar.landedWork)} landed ·{' '}
                  {formatNumber(data.weekSoFar.landedLines)} lines
                </p>
              </section>
            ) : (
              <section className="wa-repos">
                <h2>Where it landed</h2>
                <ul>
                  {today.repos.map((repo) => (
                    <li key={repo.repo}>
                      <div className="wa-repo-head">
                        <span className="wa-repo-name">{repo.repoName}</span>
                        <span className="wa-repo-count">{repo.landedWork}</span>
                      </div>
                      <div className="wa-repo-meta">{formatNumber(repo.landedLines)} lines</div>
                      <div className="wa-repo-bar">
                        <span style={{ transform: `scaleX(${repo.landedWork / maxRepoWork})` }} />
                      </div>
                    </li>
                  ))}
                  <li className="is-overall">
                    <div className="wa-repo-head">
                      <span className="wa-repo-name">Overall</span>
                      <span className="wa-repo-count">{today.landedWork}</span>
                    </div>
                    <div className="wa-repo-meta">{formatNumber(today.landedLines)} lines</div>
                  </li>
                </ul>
              </section>
            )}

            <section className="wa-streak">
              <h2>Run</h2>
              <p className="wa-streak-value">
                {data.streak} <span>{plural(data.streak, 'day')} unbroken</span>
              </p>
              <p className="wa-streak-note">Active days only · {streakConfigCopy(data.streakConfig)}</p>
            </section>
          </aside>
        </main>
      </div>
    </div>
  )
}
