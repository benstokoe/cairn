import { createFileRoute, Link } from '@tanstack/react-router'
import { OpsError, OpsShell } from '~/components/ops/OpsShell'
import { IconBack } from '~/components/variants/icons'
import { formatDayLabel, plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import type { DaySummary } from '~/server/dashboard'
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
  component: DayPage,
})

function DayPage() {
  const result = Route.useLoaderData() as DashboardResultOf<DaySummary>
  const { day } = Route.useParams()
  if (result.error !== null || result.data === null) {
    return <OpsError message={result.error ?? 'Not signed in'} active="history" />
  }
  const summary = result.data
  return (
    <OpsShell active="history">
      <header className="ops-head">
        <div className="ops-title-wrap">
          <Link className="ops-back" to="/history" search={{ day }}>
            <IconBack /> History
          </Link>
          <h1 className="ops-title">{formatDayLabel(day)}</h1>
        </div>
        <span className="ops-date">
          {formatNumber(summary.landedWork)} {plural(summary.landedWork, 'PR')} ·{' '}
          {formatNumber(summary.landedLines)} lines
        </span>
      </header>

      {summary.landedWork === 0 ? (
        <section className="ops-card ops-quiet ops-quiet-page">
          <div className="ops-quiet-num">0</div>
          <p className="ops-quiet-title">Quiet day — nothing landed</p>
          <p className="ops-quiet-sub">No merged pull requests this day.</p>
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
                </tr>
              </thead>
              <tbody>
                {summary.repos.map((repo) => (
                  <tr key={repo.repo}>
                    <td className="repo">
                      <Link className="ops-repo-link" to="/repo/$name" params={{ name: repo.repoName }}>
                        {repo.repoName}
                      </Link>
                    </td>
                    <td className="num">{formatNumber(repo.landedWork)}</td>
                    <td className="num">{formatNumber(repo.landedLines)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="ops-card ops-merges-card">
            <header className="ops-card-head">
              <h2>Every merge</h2>
              <span>
                {summary.landedWork} {plural(summary.landedWork, 'PR')}
              </span>
            </header>
            <ul className="ops-merges ops-merges-full">
              {summary.prs.map((pr) => (
                <li key={`${pr.repo}#${pr.number}`}>
                  <a className="ops-merge" href={pr.url} target="_blank" rel="noreferrer">
                    <span className="ops-merge-top">
                      <span className="ops-merge-repo">{pr.repoName}</span>
                      <span className="ops-merge-num">#{pr.number}</span>
                      <span className="ops-merge-lines">+{formatNumber(pr.landedLines)}</span>
                    </span>
                    <span className="ops-merge-title">{pr.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </OpsShell>
  )
}
