import { Link } from '@tanstack/react-router'
import { CairnMark } from '~/components/CairnMark'
import { DesignSwitcher } from '~/components/DesignSwitcher'
import { IconChart, IconCheck, IconHome } from '~/components/variants/icons'
import { formatDayLabel, plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { streakConfigCopy } from '~/lib/streak'
import type { DashboardData } from '~/server/dashboard'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const RING_RADIUS = 46
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

export function VariantF({ data }: { data: DashboardData }) {
  const today = data.todaySummary
  const quiet = today.landedWork === 0
  const maxRepoWork = Math.max(1, ...today.repos.map((repo) => repo.landedWork))
  const ringFraction = Math.min(data.streak / 30, 1)
  const ringOffset = RING_CIRCUMFERENCE * (1 - ringFraction)

  return (
    <div className="world-f">
      <div className="wf-shell">
        <aside className="wf-side">
          <div className="wf-brand">
            <CairnMark size={20} />
            <span>cairn</span>
          </div>
          <nav className="wf-nav" aria-label="Views">
            <a className="wf-nav-item is-active" href="/design/f" aria-current="page">
              <IconHome />
              <span>Today</span>
            </a>
            <Link className="wf-nav-item" to="/history">
              <IconChart />
              <span>History</span>
            </Link>
          </nav>
          <div className="wf-side-note">
            <span className="wf-side-note-label">{data.timeZoneLabel}</span>
            <span className="wf-side-note-value">{formatDayLabel(data.today)}</span>
          </div>
          <div className="wf-side-card">
            <span className="wf-side-card-label">Streak</span>
            <span className="wf-side-card-value">
              {formatNumber(data.streak)} {plural(data.streak, 'day')}
            </span>
            <span className="wf-side-card-note">active days in a row</span>
          </div>
        </aside>

        <div className="wf-main">
          <header className="wf-head">
            <span className="wf-greeting">Hello, Ben</span>
            <DesignSwitcher current="f" />
          </header>

          <div className="wf-grid">
            <section className={`wf-hero${quiet ? ' is-quiet' : ''}`}>
              {quiet ? (
                <>
                  <h1 className="wf-hero-title">Quiet day — nothing landed.</h1>
                  <p className="wf-hero-sub">
                    No merged pull requests today. Your week so far is{' '}
                    <strong>{formatNumber(data.weekSoFar.landedWork)} landed</strong> across{' '}
                    {formatNumber(data.weekSoFar.landedLines)} lines.
                  </p>
                </>
              ) : (
                <>
                  <h1 className="wf-hero-title">
                    You shipped <span className="wf-hero-accent">{formatNumber(today.landedWork)}</span>{' '}
                    {plural(today.landedWork, 'PR')} today.
                  </h1>
                  <p className="wf-hero-sub">
                    {formatNumber(today.landedLines)} lines landed across {today.repos.length}{' '}
                    {plural(today.repos.length, 'repo')}.
                  </p>
                  <span className="wf-receipt">
                    <span className="wf-receipt-label">Receipt</span>
                    {formatNumber(today.landedLines)} landed {plural(today.landedLines, 'line')}
                  </span>
                </>
              )}
            </section>

            <section className="wf-card wf-ring-card">
              <header className="wf-card-head">
                <h2>Streak</h2>
                <span>30-day ring</span>
              </header>
              <div className="wf-ring-wrap">
                <svg
                  viewBox="0 0 120 120"
                  className="wf-ring"
                  role="img"
                  aria-label={`${data.streak} day streak`}
                >
                  <circle cx="60" cy="60" r={RING_RADIUS} className="wf-ring-track" />
                  {data.streak > 0 ? (
                    <circle
                      cx="60"
                      cy="60"
                      r={RING_RADIUS}
                      className="wf-ring-fill"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={ringOffset}
                    />
                  ) : null}
                </svg>
                <div className="wf-ring-center">
                  <strong>{formatNumber(data.streak)}</strong>
                  <span>{plural(data.streak, 'day')}</span>
                </div>
              </div>
              <p className="wf-ring-note">
                Active days only · {streakConfigCopy(data.streakConfig)}. Ring fills across 30 days.
              </p>
            </section>

            <section className="wf-card wf-cal-card">
              <header className="wf-card-head">
                <h2>This week</h2>
                <span>Mon – Sun</span>
              </header>
              <div className="wf-cal">
                {data.weekSoFar.days.map((day, index) => (
                  <div className="wf-cal-col" key={day.day}>
                    <span className="wf-cal-letter">{LETTERS[index]}</span>
                    <span
                      className={`wf-cal-circle${day.isToday ? ' is-today' : ''}${day.landedWork > 0 ? ' is-on' : ''}${day.isFuture ? ' is-future' : ''}`}
                      title={`${formatDayLabel(day.day)}: ${day.isFuture ? 'upcoming' : `${day.landedWork} landed`}`}
                    >
                      {day.isFuture ? '' : day.landedWork > 0 ? day.landedWork : '·'}
                    </span>
                  </div>
                ))}
              </div>
              <p className="wf-cal-sum">
                <strong>{formatNumber(data.weekSoFar.landedWork)} landed</strong> ·{' '}
                {formatNumber(data.weekSoFar.landedLines)} lines
              </p>
            </section>
          </div>

          <section className="wf-card wf-modules">
            <header className="wf-card-head">
              <h2>{quiet ? 'Quiet day — nothing landed' : 'Where it landed today'}</h2>
              <span>
                {today.landedWork} {plural(today.landedWork, 'PR')} · {formatNumber(today.landedLines)} lines
              </span>
            </header>
            {quiet ? (
              <p className="wf-mod-empty">
                Quiet day — nothing landed. The week so far is {formatNumber(data.weekSoFar.landedWork)}{' '}
                landed; earlier weeks are in History.
              </p>
            ) : (
              <ul className="wf-mod-list">
                {today.repos.map((repo, index) => (
                  <li className="wf-mod-row" key={repo.repo}>
                    <span className="wf-mod-icon">
                      <IconCheck size={14} />
                    </span>
                    <div className="wf-mod-main">
                      <div className="wf-mod-head">
                        <span className="wf-mod-name">
                          <em>{String(index + 1).padStart(2, '0')}</em>
                          {repo.repoName}
                        </span>
                        <span className="wf-mod-stats">
                          {formatNumber(repo.landedWork)} {plural(repo.landedWork, 'PR')} ·{' '}
                          {formatNumber(repo.landedLines)} lines
                        </span>
                      </div>
                      <span className="wf-mod-track">
                        <span
                          className="wf-mod-fill"
                          style={{ transform: `scaleX(${repo.landedWork / maxRepoWork})` }}
                        />
                      </span>
                    </div>
                  </li>
                ))}
                <li className="wf-mod-row is-overall">
                  <span className="wf-mod-icon is-ink">
                    <IconCheck size={14} />
                  </span>
                  <div className="wf-mod-main">
                    <div className="wf-mod-head">
                      <span className="wf-mod-name">Overall</span>
                      <span className="wf-mod-stats">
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
