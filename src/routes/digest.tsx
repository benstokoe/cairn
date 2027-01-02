import { createFileRoute, Link } from '@tanstack/react-router'
import { DigestNarrativeCard } from '~/components/ops/DigestNarrative'
import { MergePills } from '~/components/ops/MergePills'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { IconBack } from '~/components/variants/icons'
import { formatDayLabel, plural, repoSlug } from '~/lib/domain'
import { formatNumber, statValueClass } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import { streakConfigCopy } from '~/lib/streak'
import { requireDigest } from '~/server/guards'
import digestNarrativeCss from '~/styles/digest-narrative.css?url'
import opsCss from '~/styles/ops.css?url'

export const Route = createFileRoute('/digest')({
  head: () => ({
    meta: shareMeta(
      'Weekly digest',
      "Last week's landed work: PRs, lines, repos, best day and streak.",
      'week.png',
    ),
    links: [
      { rel: 'stylesheet', href: opsCss },
      { rel: 'stylesheet', href: digestNarrativeCss },
    ],
  }),
  loader: () => requireDigest(),
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="digest" variant="digest" />,
  component: DigestPage,
})

function DigestPage() {
  const result = Route.useLoaderData()
  if (result.error !== null || result.data === null) {
    return <OpsError message={result.error ?? 'Not signed in'} active="digest" />
  }
  const digest = result.data
  const maxDay = Math.max(1, ...digest.days.map((day) => day.landedWork))

  return (
    <OpsShell active="digest">
      <header className="ops-head">
        <div className="ops-title-wrap ops-title-inline">
          <Link className="ops-back" to="/history">
            <IconBack /> History
          </Link>
          <h1 className="ops-title">Weekly digest</h1>
          <span className="ops-date">
            {formatDayLabel(digest.weekStart)} – {formatDayLabel(digest.weekEnd)} · {digest.timeZoneLabel}
          </span>
        </div>
      </header>

      <DigestNarrativeCard initial={digest.narrative} />

      <section className="ops-tiles" aria-label="Last week at a glance">
        <div className="ops-tile ops-tile-primary">
          <div className="ops-tile-top">
            <span className="ops-tile-label">PRs merged</span>
          </div>
          <div className={statValueClass(formatNumber(digest.landedWork))}>
            {formatNumber(digest.landedWork)}
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">{plural(digest.landedWork, 'pull request')} last week</span>
          </div>
        </div>
        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Landed lines</span>
          </div>
          <div className={statValueClass(formatNumber(digest.landedLines))}>
            {formatNumber(digest.landedLines)}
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
          <div className={statValueClass(formatNumber(digest.repos.length))}>
            {formatNumber(digest.repos.length)}
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">repos with landed work</span>
          </div>
        </div>
        <div className="ops-tile">
          <div className="ops-tile-top">
            <span className="ops-tile-label">Streak</span>
          </div>
          <div className={statValueClass(formatNumber(digest.streak), plural(digest.streak, 'day'))}>
            {' '}
            {formatNumber(digest.streak)}
            <span className="ops-tile-unit">{plural(digest.streak, 'day')}</span>
          </div>
          <div className="ops-tile-foot">
            <span className="ops-tile-sub">Active days only · {streakConfigCopy(digest.streakConfig)}</span>
          </div>
        </div>
      </section>

      <div className="ops-mid">
        <div className="ops-digest-left">
          <section className="ops-card ops-weeks ops-digest-days">
            <header className="ops-card-head">
              <h2>Day by day</h2>
              <span>Last week</span>
            </header>
            <div className="ops-bars ops-bars-seven">
              {digest.days.map((day) => {
                const height =
                  day.landedWork === 0 ? 0 : Math.max(8, Math.round((day.landedWork / maxDay) * 100))
                return (
                  <div className="ops-bar-col" key={day.day}>
                    <span className="ops-bar-value">{day.landedWork}</span>
                    <span className="ops-bar-track">
                      <span className="ops-bar-fill" style={{ transform: `scaleY(${height / 100})` }} />
                    </span>
                    <span className="ops-bar-label">{formatDayLabel(day.day).split(' ')[0]}</span>
                  </div>
                )
              })}
            </div>
            <p className="ops-digest-best">
              Best day:{' '}
              {digest.bestDay
                ? `${formatDayLabel(digest.bestDay.day)} — ${formatNumber(digest.bestDay.landedWork)} ${plural(digest.bestDay.landedWork, 'PR')}, ${formatNumber(digest.bestDay.landedLines)} lines`
                : 'quiet week — nothing landed'}
            </p>
          </section>

          <section className="ops-card">
            <header className="ops-card-head">
              <h2>Biggest merges</h2>
              <span>Landed lines</span>
            </header>
            {digest.topPrs.length === 0 ? (
              <p className="ops-quiet-sub">Quiet week — nothing landed.</p>
            ) : (
              <MergePills prs={digest.topPrs} timeZone={digest.timeZone} />
            )}
          </section>
        </div>

        <section className="ops-card ops-repos">
          <header className="ops-card-head">
            <h2>By repo</h2>
            <span>Last week</span>
          </header>
          {digest.repos.length === 0 ? (
            <p className="ops-quiet-sub">Quiet week — nothing landed.</p>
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
                {digest.repos.map((repo) => (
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
                              transform: `scaleX(${repo.landedWork / Math.max(1, digest.landedWork)})`,
                            }}
                          />
                        </span>
                        <em>{Math.round((repo.landedWork / Math.max(1, digest.landedWork)) * 100)}%</em>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      <p className="ops-digest-foot">
        Covers the last full Monday–Sunday week. Emailed weekly through Resend when configured.
      </p>
    </OpsShell>
  )
}
