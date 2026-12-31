import { DesignSwitcher } from '~/components/DesignSwitcher'
import { formatDayLabel, plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { streakConfigCopy } from '~/lib/streak'
import type { DashboardData } from '~/server/dashboard'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const REPO_COLORS = ['#c93a26', '#2a6f6b', '#5b4b8a', '#8f4a1e', '#2f5a7d', '#6b5c1a']

function DotChain({ count }: { count: number }) {
  const dots = Math.min(count, 21)
  if (count === 0) return <p className="wc-dot-none">no run going right now</p>
  return (
    <div className="wc-dots" aria-hidden="true">
      {Array.from({ length: dots }, (_, index) => (
        <span className="wc-dot" key={index} />
      ))}
      {count > dots ? <span className="wc-dot-more">+{count - dots}</span> : null}
    </div>
  )
}

export function VariantC({ data }: { data: DashboardData }) {
  const today = data.todaySummary
  const quiet = today.landedWork === 0
  const maxRepoWork = Math.max(1, ...today.repos.map((repo) => repo.landedWork))

  return (
    <div className="world-c">
      <div className="wc">
        <header className="wc-top">
          <span className="wc-brand">cairn</span>
          <DesignSwitcher current="c" />
        </header>

        <main className="wc-main">
          <section className="wc-hero">
            <div className="wc-hero-left">
              <p className="wc-date">
                {formatDayLabel(data.today)} <span>·</span> {data.timeZoneLabel}
              </p>
              <div className={`wc-number-wrap${quiet ? ' is-quiet' : ''}`}>
                <span className="wc-number-shadow" aria-hidden="true">
                  {formatNumber(today.landedWork)}
                </span>
                <span className="wc-number">{formatNumber(today.landedWork)}</span>
              </div>
              <h1 className="wc-title">
                {quiet ? (
                  'Quiet day — nothing landed'
                ) : (
                  <>
                    {plural(today.landedWork, 'pull request')} merged today
                    <span className="wc-title-dot">.</span>
                  </>
                )}
              </h1>
              {quiet ? (
                <p className="wc-quiet-note">
                  No merged pull requests in tracked repos today. The week so far is in the corner.
                </p>
              ) : (
                <div className="wc-ticket">
                  <span className="wc-ticket-label">Receipt</span>
                  <span className="wc-ticket-value">
                    {formatNumber(today.landedLines)}{' '}
                    <small>landed {plural(today.landedLines, 'line')}</small>
                  </span>
                </div>
              )}
            </div>

            <aside className="wc-side">
              <div className="wc-streak">
                <span className="wc-streak-label">Streak</span>
                <p className="wc-streak-value">
                  {formatNumber(data.streak)}
                  <span>active {plural(data.streak, 'day')}</span>
                </p>
                <DotChain count={data.streak} />
                <p className="wc-streak-note">Active days only · {streakConfigCopy(data.streakConfig)}</p>
              </div>
              {quiet ? (
                <div className="wc-week">
                  <span className="wc-week-label">This week so far</span>
                  <div className="wc-week-row">
                    {data.weekSoFar.days.map((day, index) => (
                      <div
                        className={`wc-week-day${day.isToday ? ' is-today' : ''}${day.isFuture ? ' is-future' : ''}`}
                        key={day.day}
                      >
                        <span className="wc-week-letter">{LETTERS[index]}</span>
                        <span className="wc-week-count">
                          {day.isFuture ? '' : day.landedWork > 0 ? day.landedWork : '·'}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="wc-week-sum">
                    {formatNumber(data.weekSoFar.landedWork)} landed ·{' '}
                    {formatNumber(data.weekSoFar.landedLines)} lines
                  </p>
                </div>
              ) : null}
            </aside>
          </section>

          {!quiet ? (
            <section className="wc-repos">
              <h2 className="wc-repos-title">
                Where it landed <span>today</span>
              </h2>
              <ul className="wc-repo-list">
                {today.repos.map((repo, index) => {
                  const width = 30 + (repo.landedWork / maxRepoWork) * 70
                  return (
                    <li className="wc-repo-row" key={repo.repo}>
                      <div
                        className="wc-repo-bar"
                        style={{
                          width: `${width}%`,
                          backgroundColor: REPO_COLORS[index % REPO_COLORS.length],
                        }}
                      >
                        <span className="wc-repo-name">{repo.repoName}</span>
                        <span className="wc-repo-stats">
                          {repo.landedWork} {plural(repo.landedWork, 'PR')} · {formatNumber(repo.landedLines)}{' '}
                          lines
                        </span>
                      </div>
                    </li>
                  )
                })}
                <li className="wc-repo-row">
                  <div className="wc-repo-bar is-overall" style={{ width: '100%' }}>
                    <span className="wc-repo-name">Overall</span>
                    <span className="wc-repo-stats">
                      {today.landedWork} {plural(today.landedWork, 'PR')} · {formatNumber(today.landedLines)}{' '}
                      lines
                    </span>
                  </div>
                </li>
              </ul>
            </section>
          ) : null}
        </main>
      </div>
    </div>
  )
}
