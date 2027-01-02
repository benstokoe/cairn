import { createFileRoute, Link } from '@tanstack/react-router'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { PersonalBests } from '~/components/ops/Records'
import { formatDayLabel, plural, repoSlug } from '~/lib/domain'
import { formatNumber, statValueClass } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import { streakConfigCopy } from '~/lib/streak'
import { requireAllTime } from '~/server/guards'
import opsCss from '~/styles/ops.css?url'
import recordsCss from '~/styles/records.css?url'

export const Route = createFileRoute('/all-time')({
  head: () => ({
    meta: shareMeta(
      'All time',
      'Every merged pull request Cairn has seen, beyond the 12-week window.',
      'week.png',
    ),
    links: [
      { rel: 'stylesheet', href: opsCss },
      { rel: 'stylesheet', href: recordsCss },
    ],
  }),
  loader: () => requireAllTime(),
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="history" variant="all-time" />,
  component: AllTimePage,
})

type MonthTotal = {
  month: string
  label: string
  landedWork: number
  landedLines: number
  days: number
  totalDays: number
}

function daysInMonth(month: string): number {
  const [year, m] = month.split('-').map(Number)
  return new Date(Date.UTC(year, m, 0)).getUTCDate()
}

function monthLabel(month: string): string {
  const [year, m] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short', year: '2-digit' }).format(
    new Date(Date.UTC(year, m - 1, 1)),
  )
}

function AllTimePage() {
  const result = Route.useLoaderData()
  if (result.error !== null || result.data === null) {
    return <OpsError message={result.error ?? 'Not signed in'} active="history" />
  }
  const data = result.data
  const monthMap = new Map<string, MonthTotal>()
  for (const day of data.days) {
    const month = day.day.slice(0, 7)
    const current = monthMap.get(month) ?? {
      month,
      label: monthLabel(month),
      landedWork: 0,
      landedLines: 0,
      days: 0,
      totalDays: daysInMonth(month),
    }
    current.landedWork += day.landedWork
    current.landedLines += day.landedLines
    current.days += 1
    monthMap.set(month, current)
  }
  const months = [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month))
  const maxMonth = Math.max(1, ...months.map((month) => month.landedWork))
  const bySource = {
    owned: { landedWork: 0, landedLines: 0 },
    contributed: { landedWork: 0, landedLines: 0 },
  }
  for (const repo of data.repoTotals) {
    const bucket = bySource[repo.source]
    bucket.landedWork += repo.landedWork
    bucket.landedLines += repo.landedLines
  }
  const hasContributed = bySource.contributed.landedWork > 0
  const contributedPercent = hasContributed
    ? Math.round((bySource.contributed.landedWork / Math.max(1, data.overall.landedWork)) * 100)
    : 0

  return (
    <OpsShell active="history">
      <header className="ops-head">
        <div className="ops-title-wrap">
          <h1 className="ops-title">All time</h1>
          <span className="ops-date">
            {formatDayLabel(data.earliestDay)} – {formatDayLabel(data.today)} · {data.timeZoneLabel}
          </span>
        </div>
        <nav className="ops-toggle" aria-label="History range">
          <Link to="/history">12 weeks</Link>
          <Link to="/all-time" className="is-active" aria-current="page">
            All time
          </Link>
        </nav>
      </header>

      <section className="ops-tiles" aria-label="All-time totals">
        <div className="ops-tile ops-tile-primary">
          <div className="ops-tile-top">
            <span className="ops-tile-label">PRs merged · all time</span>
          </div>
          <div className={statValueClass(formatNumber(data.overall.landedWork))}>
            {formatNumber(data.overall.landedWork)}
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">{plural(data.overall.landedWork, 'pull request')}</span>
          </div>
        </div>
        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Landed lines · all time</span>
          </div>
          <div className={statValueClass(formatNumber(data.overall.landedLines))}>
            {formatNumber(data.overall.landedLines)}
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub ops-tile-quiet">
              excluding lockfiles, generated &amp; snapshots
            </span>
          </div>
        </div>
        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Active days</span>
          </div>
          <div className={statValueClass(formatNumber(data.activeDays))}>{formatNumber(data.activeDays)}</div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">days with landed work</span>
          </div>
        </div>
        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Streak</span>
          </div>
          <div className={statValueClass(formatNumber(data.streak), plural(data.streak, 'day'))}>
            {' '}
            {formatNumber(data.streak)}
            <span className="ops-tile-unit">{plural(data.streak, 'day')}</span>
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">Active days only · {streakConfigCopy(data.streakConfig)}</span>
          </div>
        </div>
      </section>

      <PersonalBests data={data} />

      <section className="ops-card ops-weeks ops-months">
        <header className="ops-card-head">
          <h2>Month by month</h2>
          <span>
            Best day:{' '}
            {data.bestDay
              ? `${formatNumber(data.bestDay.landedWork)} on ${formatDayLabel(data.bestDay.day)}`
              : '—'}
          </span>
        </header>
        <div className="ops-months-wrap">
          <div className="ops-months-chart">
            <div className="ops-months-bars">
              {months.map((month) => {
                const height =
                  month.landedWork === 0 ? 0 : Math.max(4, Math.round((month.landedWork / maxMonth) * 100))
                const partial = month.days < month.totalDays
                return (
                  <div
                    className={`ops-month${partial ? ' is-partial' : ''}`}
                    key={month.month}
                    title={`${month.label}${partial ? ' (partial month)' : ''}: ${month.landedWork} landed, ${formatNumber(month.landedLines)} lines${partial ? `, ${month.days} of ${month.totalDays} days in data` : ''}`}
                  >
                    <span className="ops-bar-value">{month.landedWork}</span>
                    <span className="ops-month-track">
                      <span className="ops-month-fill" style={{ transform: `scaleY(${height / 100})` }} />
                    </span>
                  </div>
                )
              })}
            </div>
            <div className="ops-months-labels" aria-hidden="true">
              {months.map((month) => (
                <span key={month.month} className={month.days < month.totalDays ? 'is-partial' : undefined}>
                  {month.label}
                  {month.days < month.totalDays ? <sup>*</sup> : null}
                </span>
              ))}
            </div>
            {months.some((month) => month.days < month.totalDays) ? (
              <p className="ops-months-note">* partial month — fewer days of data than the month holds</p>
            ) : null}
          </div>
          <table className="ops-table ops-months-table">
            <thead>
              <tr>
                <th>Month</th>
                <th className="num">PRs</th>
                <th className="num">Landed lines</th>
              </tr>
            </thead>
            <tbody>
              {months.map((month) => (
                <tr key={month.month}>
                  <td className="repo">
                    {month.label}
                    {month.days < month.totalDays ? (
                      <span className="ops-partial-tag">
                        partial · {month.days}/{month.totalDays} days
                      </span>
                    ) : null}
                  </td>
                  <td className="num">{formatNumber(month.landedWork)}</td>
                  <td className="num">{formatNumber(month.landedLines)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ops-card ops-repos">
        <header className="ops-card-head">
          <h2>By repo</h2>
          <span>All time</span>
        </header>
        {hasContributed ? (
          <div className="ops-source-split">
            <div className="ops-source-bar" aria-hidden="true">
              <span className="is-owned" style={{ width: `${100 - contributedPercent}%` }} />
              <span className="is-contributed" style={{ width: `${contributedPercent}%` }} />
            </div>
            <dl className="ops-source-legend">
              <div>
                <dt>
                  <span className="ops-source-dot is-owned" />
                  Owned repos
                </dt>
                <dd>
                  {formatNumber(bySource.owned.landedWork)} PRs · {formatNumber(bySource.owned.landedLines)}{' '}
                  lines · {100 - contributedPercent}%
                </dd>
              </div>
              <div>
                <dt>
                  <span className="ops-source-dot is-contributed" />
                  Contributed
                </dt>
                <dd>
                  {formatNumber(bySource.contributed.landedWork)} PRs ·{' '}
                  {formatNumber(bySource.contributed.landedLines)} lines · {contributedPercent}%
                </dd>
              </div>
            </dl>
          </div>
        ) : null}
        <table className="ops-table">
          <thead>
            <tr>
              <th>Repo</th>
              <th className="num">PRs</th>
              <th className="num">Landed lines</th>
              <th className="bar-col">Share</th>
            </tr>
          </thead>
          <tbody>
            {data.repoTotals.map((repo) => (
              <tr key={repo.repo}>
                <td className="repo">
                  <Link className="ops-repo-link" to="/repo/$name" params={{ name: repoSlug(repo.repo) }}>
                    {repo.repoName}
                  </Link>
                  {repo.source === 'contributed' ? (
                    <span className="ops-source-tag" title={`Contributed to ${repo.repo}`}>
                      Contributed
                    </span>
                  ) : null}
                </td>
                <td className="num">{formatNumber(repo.landedWork)}</td>
                <td className="num">{formatNumber(repo.landedLines)}</td>
                <td className="bar-col">
                  <span className="ops-table-share">
                    <span className="ops-share-track">
                      <span
                        className="ops-share-fill"
                        style={{
                          transform: `scaleX(${repo.landedWork / Math.max(1, data.overall.landedWork)})`,
                        }}
                      />
                    </span>
                    <em>{Math.round((repo.landedWork / Math.max(1, data.overall.landedWork)) * 100)}%</em>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="repo">Overall</td>
              <td className="num">{formatNumber(data.overall.landedWork)}</td>
              <td className="num">{formatNumber(data.overall.landedLines)}</td>
              <td className="bar-col">
                <span className="ops-table-share">
                  <span className="ops-share-track">
                    <span className="ops-share-fill is-full" />
                  </span>
                  <em>100%</em>
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </section>
    </OpsShell>
  )
}
