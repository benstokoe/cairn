import { createFileRoute, Link } from '@tanstack/react-router'
import { MergePills } from '~/components/ops/MergePills'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { WeekStrip } from '~/components/ops/WeekStrip'
import { IconBack } from '~/components/variants/icons'
import { formatDayLabel, plural, repoSlug } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import type { DayDetail } from '~/server/alltime'
import type { DashboardResultOf } from '~/server/fns'
import { requireDayDetail } from '~/server/guards'
import opsCss from '~/styles/ops.css?url'

export const Route = createFileRoute('/day/$day')({
  head: ({ params }) => {
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(params.day)
    return {
      meta: shareMeta(valid ? formatDayLabel(params.day) : 'Day', 'Every pull request merged that day.'),
      links: [{ rel: 'stylesheet', href: opsCss }],
    }
  },
  loader: ({ params }) => requireDayDetail(params.day),
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="history" variant="day" />,
  component: DayPage,
})

function DayPage() {
  const result = Route.useLoaderData() as DashboardResultOf<DayDetail>
  const { day } = Route.useParams()
  if (result.error !== null || result.data === null) {
    return <OpsError message={result.error ?? 'Not signed in'} active="history" />
  }
  const summary = result.data
  return (
    <OpsShell active="history">
      <header className="ops-head">
        <div className="ops-title-wrap ops-title-inline">
          <Link className="ops-back" to="/history" search={{ day }}>
            <IconBack /> History
          </Link>
          <h1 className="ops-title">{formatDayLabel(day)}</h1>
          <span className="ops-date">
            {formatNumber(summary.landedWork)} {plural(summary.landedWork, 'PR')} ·{' '}
            {formatNumber(summary.landedLines)} landed lines
          </span>
        </div>
      </header>

      {(() => {
        const dayTotal = Math.max(1, summary.landedWork)
        return summary.landedWork === 0 ? (
          <section className="ops-card ops-quiet ops-day-quiet">
            <div className="ops-day-quiet-copy">
              <p className="ops-quiet-title">Quiet day — nothing landed</p>
              <p className="ops-quiet-sub">A calm day. The week around it tells the story.</p>
              <div className="ops-quiet-links">
                <Link className="ops-inline-link" to="/history">
                  Back to History
                </Link>
                <Link className="ops-inline-link" to="/all-time">
                  See all time
                </Link>
              </div>
            </div>
            <div className="ops-day-quiet-week">
              <div className="ops-week">
                <span className="ops-week-label">That week</span>
                <WeekStrip days={summary.weekDays} highlight={day} />
                <p className="ops-week-sum">
                  {formatNumber(summary.weekLandedWork)} landed · {formatNumber(summary.weekLandedLines)}{' '}
                  landed lines
                </p>
              </div>
              {summary.weekTop.length > 0 ? (
                <div className="ops-day-pills">
                  <span className="ops-week-label">Biggest merges that week</span>
                  <MergePills prs={summary.weekTop} timeZone={summary.timeZone} />
                </div>
              ) : null}
            </div>
          </section>
        ) : (
          <>
            <section className="ops-card ops-repos ops-day-repos">
              <header className="ops-card-head">
                <h2>By repo</h2>
                <span>{formatDayLabel(day)}</span>
              </header>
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
                  {summary.repos.map((repo) => (
                    <tr key={repo.repo}>
                      <td className="repo">
                        <Link
                          className="ops-repo-link"
                          to="/repo/$name"
                          params={{ name: repoSlug(repo.repo) }}
                        >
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
                              style={{ transform: `scaleX(${repo.landedWork / dayTotal})` }}
                            />
                          </span>
                          <em>{Math.round((repo.landedWork / dayTotal) * 100)}%</em>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="repo">Overall</td>
                    <td className="num">{formatNumber(summary.landedWork)}</td>
                    <td className="num">{formatNumber(summary.landedLines)}</td>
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

            <section className="ops-card ops-merges-card">
              <header className="ops-card-head">
                <h2>Every merge</h2>
                <span>
                  {summary.landedWork} {plural(summary.landedWork, 'PR')}
                </span>
              </header>
              <MergePills prs={summary.prs} timeZone={summary.timeZone} />
            </section>
          </>
        )
      })()}
    </OpsShell>
  )
}
