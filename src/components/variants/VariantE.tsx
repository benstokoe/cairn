import { CairnMark } from '~/components/CairnMark'
import { DesignSwitcher } from '~/components/DesignSwitcher'
import { IconCheck } from '~/components/variants/icons'
import { formatDayLabel, formatWeekLabel, plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { streakConfigCopy } from '~/lib/streak'
import type { DashboardData } from '~/server/dashboard'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export function VariantE({ data }: { data: DashboardData }) {
  const today = data.todaySummary
  const quiet = today.landedWork === 0
  const maxWeek = Math.max(1, ...data.weeks.map((week) => week.landedWork))
  const maxRepoWork = Math.max(1, ...today.repos.map((repo) => repo.landedWork))
  const recentDays = data.days.slice(-14)

  return (
    <div className="world-e">
      <div className="we">
        <header className="we-top">
          <div className="we-brand">
            <span className="we-logo">
              <CairnMark size={20} />
            </span>
            <span className="we-brand-name">cairn</span>
            <span className="we-brand-sub">
              {formatDayLabel(data.today)} · {data.timeZoneLabel}
            </span>
          </div>
          <DesignSwitcher current="e" />
        </header>

        <div className="we-bento">
          <section className={`we-hero${quiet ? ' is-quiet' : ''}`}>
            {quiet ? (
              <>
                <span className="we-hero-kicker">Today · {formatDayLabel(data.today)}</span>
                <div className="we-hero-zero">0</div>
                <h1 className="we-hero-title">Quiet day — nothing landed</h1>
                <p className="we-hero-sub">No merged pull requests today. The week so far:</p>
                <div className="we-week">
                  {data.weekSoFar.days.map((day, index) => (
                    <div
                      className={`we-week-day${day.isToday ? ' is-today' : ''}${day.isFuture ? ' is-future' : ''}`}
                      key={day.day}
                    >
                      <span className="we-week-letter">{LETTERS[index]}</span>
                      <span className="we-week-count">
                        {day.isFuture ? '' : day.landedWork > 0 ? day.landedWork : '·'}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="we-week-sum">
                  {formatNumber(data.weekSoFar.landedWork)} landed ·{' '}
                  {formatNumber(data.weekSoFar.landedLines)} lines
                </p>
              </>
            ) : (
              <>
                <span className="we-hero-kicker">Today · {formatDayLabel(data.today)}</span>
                <div className="we-hero-row">
                  <div className="we-hero-number">{formatNumber(today.landedWork)}</div>
                  <div className="we-hero-copy">
                    <h1 className="we-hero-title">{plural(today.landedWork, 'pull request')} merged today</h1>
                    <p className="we-hero-sub">
                      {today.repos.length} {plural(today.repos.length, 'repo')} landed work
                    </p>
                  </div>
                </div>
                <div className="we-hero-receipt">
                  <span className="we-hero-receipt-label">Receipt</span>
                  <span>
                    {formatNumber(today.landedLines)} landed {plural(today.landedLines, 'line')}
                  </span>
                </div>
              </>
            )}
          </section>

          <section className="we-card we-streak-card">
            <header className="we-card-head">
              <h2>Streak</h2>
              <span>Active days only</span>
            </header>
            <div className="we-streak-value">
              {formatNumber(data.streak)}
              <span>{plural(data.streak, 'day')}</span>
            </div>
            <p className="we-streak-note">Active days only · {streakConfigCopy(data.streakConfig)}.</p>
            <div className="we-dots" role="img" aria-label="Last 14 days landed work">
              {recentDays.map((day) => (
                <span
                  className={`we-dot${day.landedWork > 0 ? ' is-on' : ''}${day.day === data.today ? ' is-today' : ''}`}
                  key={day.day}
                  title={`${formatDayLabel(day.day)}: ${day.landedWork} landed`}
                />
              ))}
            </div>
          </section>

          <section className="we-card we-bars-card">
            <header className="we-card-head">
              <h2>Week by week</h2>
              <span>Last 12 weeks</span>
            </header>
            <div className="we-bars">
              {data.weeks.map((week) => {
                const height =
                  week.landedWork === 0 ? 2 : Math.max(8, Math.round((week.landedWork / maxWeek) * 100))
                return (
                  <div
                    className={`we-bar-col${week.startDay === data.weeks[data.weeks.length - 1]?.startDay ? ' is-current' : ''}`}
                    key={week.startDay}
                    title={`Week of ${formatWeekLabel(week.startDay)}: ${week.landedWork} landed, ${formatNumber(week.landedLines)} lines`}
                  >
                    <span className="we-bar-value">{week.landedWork}</span>
                    <span className="we-bar-track">
                      <span className="we-bar-fill" style={{ transform: `scaleY(${height / 100})` }} />
                    </span>
                    <span className="we-bar-label">{formatWeekLabel(week.startDay).split(' ')[0]}</span>
                  </div>
                )
              })}
            </div>
          </section>

          <section className="we-card we-repos-card">
            <header className="we-card-head">
              <h2>Where it landed</h2>
              <span>{quiet ? 'Quiet day' : 'Today'}</span>
            </header>
            {quiet ? (
              <div className="we-repos-empty">
                <span className="we-repos-empty-mark">
                  <IconCheck size={16} />
                </span>
                <p>Nothing to tick off today — a quiet day.</p>
              </div>
            ) : (
              <ul className="we-checklist">
                {today.repos.map((repo) => (
                  <li className="we-check-row" key={repo.repo}>
                    <span className="we-check-icon">
                      <IconCheck />
                    </span>
                    <div className="we-check-main">
                      <div className="we-check-head">
                        <span className="we-check-name">{repo.repoName}</span>
                        <span className="we-check-stats">
                          {formatNumber(repo.landedWork)} {plural(repo.landedWork, 'PR')} ·{' '}
                          {formatNumber(repo.landedLines)} lines
                        </span>
                      </div>
                      <span className="we-check-track">
                        <span
                          className="we-check-fill"
                          style={{ transform: `scaleX(${repo.landedWork / maxRepoWork})` }}
                        />
                      </span>
                    </div>
                  </li>
                ))}
                <li className="we-check-row is-overall">
                  <span className="we-check-icon is-ink">
                    <IconCheck />
                  </span>
                  <div className="we-check-main">
                    <div className="we-check-head">
                      <span className="we-check-name">Overall</span>
                      <span className="we-check-stats">
                        {formatNumber(today.landedWork)} {plural(today.landedWork, 'PR')} ·{' '}
                        {formatNumber(today.landedLines)} lines
                      </span>
                    </div>
                  </div>
                </li>
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
