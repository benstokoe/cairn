import { createFileRoute } from '@tanstack/react-router'
import { ErrorPanel } from '~/components/ErrorPanel'
import { WeekStrip } from '~/components/WeekStrip'
import { CairnMark } from '~/components/CairnMark'
import { formatDayLabel, plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { getDashboard } from '~/server/fns'

export const Route = createFileRoute('/')({
  loader: () => getDashboard(),
  component: TodayPage,
})

function TodayPage() {
  const result = Route.useLoaderData()
  if (result.error !== null) return <ErrorPanel message={result.error} />
  const data = result.data
  const today = data.todaySummary
  const quiet = today.landedWork === 0
  const maxRepoWork = Math.max(1, ...today.repos.map((repo) => repo.landedWork))

  return (
    <div>
      <p className="eyebrow">
        <span>Today</span>
        <span className="eyebrow-dot">·</span>
        <span>{formatDayLabel(data.today)}</span>
      </p>

      {quiet ? (
        <div className="hero">
          <div className="hero-number is-quiet">0</div>
          <div className="hero-copy">
            <h1 className="hero-title">Quiet day — nothing landed</h1>
            <p className="hero-sub">No merged pull requests in tracked repos today.</p>
          </div>
        </div>
      ) : (
        <div className="hero">
          <div className="hero-number">{formatNumber(today.landedWork)}</div>
          <div className="hero-copy">
            <h1 className="hero-title">
              {plural(today.landedWork, 'pull request')} merged today
            </h1>
            <p className="receipt">
              <span className="receipt-label">Receipt</span>
              <span>
                {formatNumber(today.landedLines)} landed {plural(today.landedLines, 'line')} today
              </span>
            </p>
          </div>
        </div>
      )}

      {quiet ? (
        <section className="panel">
          <h2 className="panel-title">This week so far</h2>
          <WeekStrip days={data.weekSoFar.days} />
          <p className="week-summary">
            <strong>{formatNumber(data.weekSoFar.landedWork)} landed</strong> ·{' '}
            {formatNumber(data.weekSoFar.landedLines)} landed{' '}
            {plural(data.weekSoFar.landedLines, 'line')}
          </p>
        </section>
      ) : (
        <section className="panel">
          <h2 className="panel-title">Where it landed</h2>
          <ul className="repo-list">
            {today.repos.map((repo) => (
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
                  <strong>{formatNumber(today.landedWork)}</strong>{' '}
                  {plural(today.landedWork, 'landed')} · {formatNumber(today.landedLines)} lines
                </span>
              </div>
              <div className="repo-track">
                <div className="repo-fill" style={{ transform: 'scaleX(1)' }} />
              </div>
            </li>
          </ul>
        </section>
      )}

      <div className="lower">
        <section className="panel">
          <h2 className="panel-title">Streak</h2>
          <div className="streak">
            <div className="streak-mark">
              <CairnMark size={26} />
            </div>
            <div className="streak-body">
              <p className="streak-value">
                {data.streak} {plural(data.streak, 'day')} in a row
              </p>
              <p className="streak-note">
                {data.streak === 0
                  ? 'No streak running right now.'
                  : 'Consecutive days with landed work.'}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
