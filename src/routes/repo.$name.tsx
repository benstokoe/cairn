import { createFileRoute, Link } from '@tanstack/react-router'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { RepoGoalCard } from '~/components/ops/RepoGoals'
import { IconBack } from '~/components/variants/icons'
import { formatDayLabel, formatWeekLabel, plural, weekStart } from '~/lib/domain'
import { formatNumber, statValueClass } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import type { RepoDetail } from '~/server/alltime'
import type { DashboardResultOf } from '~/server/fns'
import { requireRepoDetail } from '~/server/guards'
import goalsCss from '~/styles/goals.css?url'
import opsCss from '~/styles/ops.css?url'

export const Route = createFileRoute('/repo/$name')({
  head: ({ params, loaderData }) => {
    const detail = (loaderData as { data?: RepoDetail | null } | undefined)?.data ?? null
    const name = detail?.displayName ?? detail?.repoName ?? params.name
    return {
      meta: shareMeta(name, `Merged pull requests and landed lines for ${name}.`),
      links: [
        { rel: 'stylesheet', href: opsCss },
        { rel: 'stylesheet', href: goalsCss },
      ],
    }
  },
  loader: ({ params }) => requireRepoDetail(params.name),
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="history" variant="repo" />,
  component: RepoPage,
})

function RepoPage() {
  const result = Route.useLoaderData() as DashboardResultOf<RepoDetail | null>
  const { name } = Route.useParams()
  if (result.error !== null || result.data === null) {
    return <OpsError message={result.error ?? 'Not signed in'} active="history" />
  }
  const detail = result.data
  if (detail === null) {
    return (
      <OpsShell active="history">
        <header className="ops-head">
          <div className="ops-title-wrap ops-title-inline">
            <Link className="ops-back" to="/history">
              <IconBack /> History
            </Link>
            <h1 className="ops-title">{name}</h1>
          </div>
        </header>
        <section className="ops-card ops-quiet ops-quiet-page">
          <p className="ops-quiet-title">Not a tracked repo</p>
          <p className="ops-quiet-sub">{name} is not in the tracked repo list right now.</p>
        </section>
      </OpsShell>
    )
  }

  const maxWeek = Math.max(1, ...detail.weeks.map((week) => week.landedWork))
  const currentWeekStart = weekStart(detail.today)

  return (
    <OpsShell active="history">
      <header className="ops-head">
        <div className="ops-title-wrap ops-title-inline">
          <Link className="ops-back" to="/history">
            <IconBack /> History
          </Link>
          <h1 className="ops-title">{detail.displayName}</h1>
          <span className="ops-date">All time · {detail.repo}</span>
        </div>
      </header>

      <section className="ops-tiles ops-tiles-three" aria-label="Repo totals">
        <div className="ops-tile ops-tile-primary">
          <div className="ops-tile-top">
            <span className="ops-tile-label">PRs merged · all time</span>
          </div>
          <div className={statValueClass(formatNumber(detail.overall.landedWork))}>
            {formatNumber(detail.overall.landedWork)}
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">{plural(detail.overall.landedWork, 'pull request')}</span>
          </div>
        </div>
        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Landed lines · all time</span>
          </div>
          <div className={statValueClass(formatNumber(detail.overall.landedLines))}>
            {formatNumber(detail.overall.landedLines)}
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub ops-tile-quiet">
              excluding lockfiles, generated &amp; snapshots
            </span>
          </div>
        </div>
        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Best day</span>
          </div>
          <div
            className={statValueClass(
              detail.bestDay ? formatNumber(detail.bestDay.landedWork) : '0',
              detail.bestDay ? formatDayLabel(detail.bestDay.day) : '',
            )}
          >
            {' '}
            {detail.bestDay ? formatNumber(detail.bestDay.landedWork) : '0'}
            <span className="ops-tile-unit">{detail.bestDay ? formatDayLabel(detail.bestDay.day) : ''}</span>
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">most PRs merged in one day</span>
          </div>
        </div>
      </section>

      <RepoGoalCard progress={detail.goal ?? null} repoName={detail.displayName} />

      <section className="ops-card ops-weeks">
        <header className="ops-card-head">
          <h2>Week by week</h2>
          <span>Merged PRs per week · outline = this week</span>
        </header>
        <div className="ops-bars ops-bars-weeks">
          {detail.weeks.map((week) => {
            const height =
              week.landedWork === 0 ? 0 : Math.max(8, Math.round((week.landedWork / maxWeek) * 100))
            return (
              <div
                className={`ops-bar-col${week.startDay === currentWeekStart ? ' is-current' : ''}`}
                key={week.startDay}
                title={`Week of ${formatWeekLabel(week.startDay)}: ${week.landedWork} landed, ${formatNumber(week.landedLines)} lines`}
              >
                <span className="ops-bar-value">{week.landedWork}</span>
                <span className="ops-bar-track">
                  <span className="ops-bar-fill" style={{ transform: `scaleY(${height / 100})` }} />
                </span>
                <span className="ops-bar-label">{formatWeekLabel(week.startDay)}</span>
                <span className="ops-bar-tick" aria-hidden="true">
                  {formatWeekLabel(week.startDay)}
                </span>
              </div>
            )
          })}
        </div>
      </section>

      <section className="ops-card ops-repos ops-repo-prs">
        <header className="ops-card-head">
          <h2>Pull requests</h2>
          <span>
            {detail.overall.landedWork} {plural(detail.overall.landedWork, 'PR')} · by day
          </span>
        </header>
        {detail.days.length === 0 ? (
          <p className="ops-quiet-sub">No merged pull requests yet for this repo.</p>
        ) : (
          <div className="ops-repo-days">
            {detail.days.map((day) => (
              <div className="ops-repo-day" key={day.day}>
                <div className="ops-repo-day-head">
                  <Link className="ops-repo-link" to="/day/$day" params={{ day: day.day }}>
                    {formatDayLabel(day.day)}
                  </Link>
                  <span>
                    {day.landedWork} {plural(day.landedWork, 'PR')} · {formatNumber(day.landedLines)} landed
                    lines
                  </span>
                </div>
                <ul className="ops-repo-pr-list">
                  {day.prs.map((pr) => (
                    <li key={`${pr.repo}#${pr.number}`}>
                      <a className="ops-repo-pr" href={pr.url} target="_blank" rel="noreferrer">
                        <span className="ops-repo-pr-num">#{pr.number}</span>
                        <span className="ops-repo-pr-title">{pr.title}</span>
                        <span className="ops-repo-pr-lines">+{formatNumber(pr.landedLines)}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>
    </OpsShell>
  )
}
