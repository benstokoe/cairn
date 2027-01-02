import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { IconBack } from '~/components/variants/icons'
import { formatDayLabel, formatWeekLabel, plural, repoSlug } from '~/lib/domain'
import { formatNumber, statValueClass } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import { streakConfigCopy } from '~/lib/streak'
import type { DashboardResultOf } from '~/server/fns'
import { requireYear } from '~/server/guards'
import type { YearData } from '~/server/year'
import opsCss from '~/styles/ops.css?url'

function parseYear(raw: string): number | null {
  if (!/^\d{4}$/.test(raw)) return null
  const year = Number(raw)
  return year >= 2008 && year <= 2100 ? year : null
}

export const Route = createFileRoute('/year/$year')({
  head: ({ params }) => {
    const year = parseYear(params.year) ?? new Date().getFullYear()
    return {
      meta: shareMeta(
        `${year} in review`,
        `${year} in numbers: PRs, landed lines, best day, best month, top repo, streak and repos.`,
        `/year/${year}.png`,
      ),
      links: [{ rel: 'stylesheet', href: opsCss }],
    }
  },
  loader: ({ params }) => {
    const year = parseYear(params.year)
    if (year === null) throw notFound()
    return requireYear(year)
  },
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="history" variant="all-time" />,
  component: YearPage,
})

function YearPage() {
  const result = Route.useLoaderData() as DashboardResultOf<YearData>
  if (result.error !== null || result.data === null) {
    return <OpsError message={result.error ?? 'Not signed in'} active="history" />
  }
  const data = result.data
  const maxMonth = Math.max(1, ...data.months.map((month) => month.landedWork))
  const range =
    data.startDay === data.endDay
      ? `${formatWeekLabel(data.startDay)} · ${data.timeZoneLabel}`
      : `${formatWeekLabel(data.startDay)} – ${formatWeekLabel(data.endDay)} · ${data.timeZoneLabel}`

  return (
    <OpsShell active="history">
      <header className="ops-head">
        <div className="ops-title-wrap ops-title-inline">
          <Link className="ops-back" to="/history">
            <IconBack /> History
          </Link>
          <h1 className="ops-title">Year in review</h1>
          <span className="ops-date">{range}</span>
        </div>
      </header>

      <section className="ops-tiles" aria-label={`${data.year} at a glance`}>
        <div className="ops-tile ops-tile-primary">
          <div className="ops-tile-top">
            <span className="ops-tile-label">PRs merged · {data.year}</span>
          </div>
          <div className={statValueClass(formatNumber(data.overall.landedWork))}>
            {formatNumber(data.overall.landedWork)}
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">
              {plural(data.overall.landedWork, 'pull request')} merged in {data.year}
            </span>
          </div>
        </div>
        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Landed lines</span>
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
            <span className="ops-tile-label">Repos</span>
          </div>
          <div className={statValueClass(formatNumber(data.repos))}>{formatNumber(data.repos)}</div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">repos with landed work</span>
          </div>
        </div>
        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Best streak</span>
          </div>
          <div className={statValueClass(formatNumber(data.bestStreak), plural(data.bestStreak, 'day'))}>
            {' '}
            {formatNumber(data.bestStreak)}
            <span className="ops-tile-unit">{plural(data.bestStreak, 'day')}</span>
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">Active days only · {streakConfigCopy(data.streakConfig)}</span>
          </div>
        </div>
      </section>

      <div className="ops-mid">
        <section className="ops-card ops-weeks ops-months ops-year-months">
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
                {data.months.map((month) => {
                  const height =
                    month.landedWork === 0 ? 0 : Math.max(4, Math.round((month.landedWork / maxMonth) * 100))
                  return (
                    <div
                      className="ops-month"
                      key={month.month}
                      title={`${month.label}: ${month.landedWork} landed, ${formatNumber(month.landedLines)} lines`}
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
                {data.months.map((month) => (
                  <span key={month.month}>{month.label}</span>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="ops-card ops-repos">
          <header className="ops-card-head">
            <h2>Highlights</h2>
            <span>{data.year}</span>
          </header>
          <table className="ops-table">
            <tbody>
              <tr>
                <td className="repo">Best day</td>
                <td className="num">
                  {data.bestDay
                    ? `${formatDayLabel(data.bestDay.day)} — ${formatNumber(data.bestDay.landedWork)} ${plural(data.bestDay.landedWork, 'PR')}`
                    : '—'}
                </td>
              </tr>
              <tr>
                <td className="repo">Best month</td>
                <td className="num">
                  {data.bestMonth
                    ? `${data.bestMonth.label} — ${formatNumber(data.bestMonth.landedWork)} ${plural(data.bestMonth.landedWork, 'PR')}`
                    : '—'}
                </td>
              </tr>
              <tr>
                <td className="repo">Top repo</td>
                <td className="num">
                  {data.topRepo ? (
                    <Link
                      className="ops-repo-link"
                      to="/repo/$name"
                      params={{ name: repoSlug(data.topRepo.repo) }}
                    >
                      {data.topRepo.repoName} — {formatNumber(data.topRepo.landedWork)}{' '}
                      {plural(data.topRepo.landedWork, 'PR')}
                    </Link>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
              <tr>
                <td className="repo">Active days</td>
                <td className="num">{formatNumber(data.activeDays)}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>

      <section className="ops-card ops-repos">
        <header className="ops-card-head">
          <h2>By repo</h2>
          <span>{data.year}</span>
        </header>
        {data.repoTotals.length === 0 ? (
          <p className="ops-quiet-sub">Quiet year — nothing landed yet.</p>
        ) : (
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
          </table>
        )}
      </section>
    </OpsShell>
  )
}
