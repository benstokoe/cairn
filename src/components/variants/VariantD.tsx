import { Link } from '@tanstack/react-router'
import { CairnMark } from '~/components/CairnMark'
import { DesignSwitcher } from '~/components/DesignSwitcher'
import { IconArrow, IconChart, IconFlame, IconHome } from '~/components/variants/icons'
import { addDays, formatDayLabel, heatLevel, plural } from '~/lib/domain'
import { formatNumber, formatShortDay } from '~/lib/format'
import { streakConfigCopy } from '~/lib/streak'
import type { DashboardData } from '~/server/dashboard'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

function Delta({ today, prev, unit }: { today: number; prev: number | undefined; unit?: string }) {
  if (prev === undefined) return null
  const diff = today - prev
  if (diff === 0) return <span className="wd-delta is-flat">same as yesterday</span>
  const up = diff > 0
  return (
    <span className={`wd-delta ${up ? 'is-up' : 'is-down'}`}>
      <span className="wd-delta-arrow" aria-hidden="true">
        {up ? '▲' : '▼'}
      </span>
      {up ? '+' : '−'}
      {formatNumber(Math.abs(diff))}
      {unit ? ` ${unit}` : ''} vs yesterday
    </span>
  )
}

export function VariantD({ data }: { data: DashboardData }) {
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
    <div className="world-d">
      <div className="wd-shell">
        <aside className="wd-rail" aria-label="Cairn">
          <a className="wd-logo" href="/design/d" aria-label="Cairn">
            <CairnMark size={22} />
          </a>
          <nav className="wd-nav" aria-label="Views">
            <a className="wd-nav-item is-active" href="/design/d" aria-current="page" title="Today">
              <IconHome />
            </a>
            <Link className="wd-nav-item" to="/history" title="History">
              <IconChart />
            </Link>
          </nav>
          <div className="wd-rail-foot" aria-hidden="true">
            <span />
          </div>
        </aside>

        <div className="wd-main">
          <header className="wd-head">
            <div className="wd-title-wrap">
              <h1 className="wd-title">Today</h1>
              <span className="wd-date">
                {formatDayLabel(data.today)} · {data.timeZoneLabel}
              </span>
            </div>
            <DesignSwitcher current="d" />
          </header>

          <section className="wd-tiles" aria-label="Today at a glance">
            <div className="wd-tile">
              <div className="wd-tile-top">
                <span className="wd-tile-label">PRs merged</span>
                <span className="wd-tile-icon">
                  <IconArrow />
                </span>
              </div>
              <div className="wd-tile-value">{formatNumber(today.landedWork)}</div>
              <div className="wd-tile-foot">
                <Delta today={today.landedWork} prev={yesterday?.landedWork} />
                <span className="wd-tile-sub">{plural(today.landedWork, 'pull request')} today</span>
              </div>
            </div>

            <div className="wd-tile">
              <div className="wd-tile-top">
                <span className="wd-tile-label">Receipt · landed lines</span>
                <span className="wd-tile-icon">
                  <IconChart />
                </span>
              </div>
              <div className="wd-tile-value">{formatNumber(today.landedLines)}</div>
              <div className="wd-tile-foot">
                <Delta today={today.landedLines} prev={yesterday?.landedLines} />
                <span className="wd-tile-sub">excluding lockfiles, generated, snapshots</span>
              </div>
            </div>

            <div className="wd-tile">
              <div className="wd-tile-top">
                <span className="wd-tile-label">Tracked repos</span>
              </div>
              <div className="wd-tile-value">{formatNumber(data.trackedRepos.length)}</div>
              <div className="wd-tile-foot">
                <span className="wd-tile-sub">
                  {today.repos.length} {plural(today.repos.length, 'repo')} landed work today
                </span>
              </div>
            </div>

            <div className="wd-tile">
              <div className="wd-tile-top">
                <span className="wd-tile-label">Streak</span>
                <span className="wd-tile-icon is-warm">
                  <IconFlame />
                </span>
              </div>
              <div className="wd-tile-value">
                {formatNumber(data.streak)}
                <span className="wd-tile-unit"> {plural(data.streak, 'day')}</span>
              </div>
              <div className="wd-tile-foot">
                <span className="wd-tile-sub">Active days only · {streakConfigCopy(data.streakConfig)}</span>
              </div>
            </div>
          </section>

          <div className="wd-grid">
            <section className="wd-card wd-analytics">
              <header className="wd-card-head">
                <h2>12-week activity</h2>
                <span>Merged PRs per day</span>
              </header>
              <div className="wd-heat">
                {data.weeks.map((week) => (
                  <div className="wd-heat-col" key={week.startDay}>
                    {Array.from({ length: 7 }, (_, index) => {
                      const day = addDays(week.startDay, index)
                      const summary = dayIndex.get(day)
                      const isFuture = day > data.today || !summary
                      const count = summary?.landedWork ?? 0
                      if (isFuture) return <span className="wd-cell is-future" key={day} />
                      return (
                        <a
                          className={`wd-cell heat-${heatLevel(count)}${day === data.today ? ' is-today' : ''}`}
                          key={day}
                          href={`/history?day=${day}`}
                          title={`${formatDayLabel(day)}: ${count === 0 ? 'quiet day — nothing landed' : `${count} merged`}`}
                          aria-label={`${formatDayLabel(day)}: ${count === 0 ? 'quiet day — nothing landed' : `${count} merged`}`}
                        >
                          <span className="wd-cell-label">{formatDayLabel(day)}</span>
                        </a>
                      )
                    })}
                  </div>
                ))}
              </div>
              <div className="wd-analytics-stats">
                <div>
                  <span>Total landed</span>
                  <strong>{formatNumber(totalWork)}</strong>
                </div>
                <div>
                  <span>Daily average</span>
                  <strong>{formatNumber(avgDay)}</strong>
                </div>
                <div>
                  <span>Best day</span>
                  <strong>
                    {bestDay ? formatNumber(bestDay.landedWork) : '0'}
                    <em>{bestDay ? formatShortDay(bestDay.day) : ''}</em>
                  </strong>
                </div>
              </div>
            </section>

            <section className="wd-card wd-today">
              <header className="wd-card-head">
                <h2>{quiet ? 'Today' : "Today's merges"}</h2>
                <span>
                  {today.landedWork} {plural(today.landedWork, 'PR')}
                </span>
              </header>
              {quiet ? (
                <div className="wd-quiet">
                  <div className="wd-quiet-num">0</div>
                  <p className="wd-quiet-title">Quiet day — nothing landed</p>
                  <p className="wd-quiet-sub">No merged pull requests today.</p>
                  <div className="wd-week">
                    <span className="wd-week-label">This week so far</span>
                    <div className="wd-week-row">
                      {data.weekSoFar.days.map((day, index) => (
                        <div
                          className={`wd-week-day${day.isToday ? ' is-today' : ''}${day.isFuture ? ' is-future' : ''}`}
                          key={day.day}
                        >
                          <span className="wd-week-letter">{LETTERS[index]}</span>
                          <span className="wd-week-count">{day.isFuture ? '–' : day.landedWork}</span>
                        </div>
                      ))}
                    </div>
                    <p className="wd-week-sum">
                      {formatNumber(data.weekSoFar.landedWork)} landed ·{' '}
                      {formatNumber(data.weekSoFar.landedLines)} lines
                    </p>
                  </div>
                </div>
              ) : (
                <ul className="wd-merges">
                  {today.prs.map((pr) => (
                    <li key={`${pr.repo}#${pr.number}`}>
                      <a className="wd-merge" href={pr.url} target="_blank" rel="noreferrer">
                        <span className="wd-merge-top">
                          <span className="wd-merge-repo">{pr.repoName}</span>
                          <span className="wd-merge-num">#{pr.number}</span>
                          <span className="wd-merge-lines">+{formatNumber(pr.landedLines)}</span>
                        </span>
                        <span className="wd-merge-title">{pr.title}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="wd-card wd-repos">
              <header className="wd-card-head">
                <h2>By repo</h2>
                <span>Today</span>
              </header>
              <table className="wd-table">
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
                      <td className="repo">{repo.repoName}</td>
                      <td className="num">{formatNumber(repo.landedWork)}</td>
                      <td className="num">{formatNumber(repo.landedLines)}</td>
                      <td className="bar-col">
                        <span className="wd-share">
                          <span
                            className="wd-share-fill"
                            style={{ transform: `scaleX(${repo.landedWork / maxRepoWork})` }}
                          />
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
                      <span className="wd-share">
                        <span
                          className="wd-share-fill is-full"
                          style={{ transform: `scaleX(${quiet ? 0 : 1})` }}
                        />
                      </span>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}
