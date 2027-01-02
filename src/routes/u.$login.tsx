import { createFileRoute, notFound } from '@tanstack/react-router'
import { IconArrow, IconFlame } from '~/components/variants/icons'
import { formatDayLabel, plural } from '~/lib/domain'
import { formatNumber, formatShortDay, statValueClass } from '~/lib/format'
import { shareMeta } from '~/lib/meta'
import type { ProfileData } from '~/lib/profile'
import { getPublicProfile, type PublicProfileResult } from '~/server/profile'
import opsCss from '~/styles/ops.css?url'
import profileCss from '~/styles/profile.css?url'

function readLogin(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

function descriptionFor(result: PublicProfileResult | undefined, login: string): string {
  if (result?.status === 'ok') {
    const { totals, streak } = result.profile
    return `${formatNumber(totals.landedWork)} ${plural(totals.landedWork, 'PR')} merged in public repos over the last 12 weeks · ${streak}-day streak.`
  }
  return `Public GitHub work for @${login}, measured by Cairn.`
}

export const Route = createFileRoute('/u/$login')({
  head: ({ params, loaderData }) => {
    const result = loaderData as PublicProfileResult | undefined
    const login = result && result.status !== 'not-found' ? result.login : readLogin(params.login)
    return {
      meta: shareMeta(`@${login}`, descriptionFor(result, login), `/u/${encodeURIComponent(login)}.png`),
      links: [
        { rel: 'stylesheet', href: opsCss },
        { rel: 'stylesheet', href: profileCss },
      ],
    }
  },
  loader: async ({ params }) => {
    const result = await getPublicProfile({ data: { login: readLogin(params.login) } })
    if (result.status === 'not-found') throw notFound()
    return result
  },
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => (
    <div className="ops profile" role="status" aria-live="polite">
      <div className="profile-wrap">
        <ProfileBar />
        <p className="profile-loading">Loading public profile…</p>
      </div>
    </div>
  ),
  component: PublicProfilePage,
})

function PublicProfilePage() {
  const result = Route.useLoaderData() as PublicProfileResult
  if (result.status === 'ok') return <ProfileView profile={result.profile} />
  if (result.status === 'cold') return <ProfileCold login={result.login} />
  return null
}

function ProfileBar() {
  return (
    <header className="profile-bar">
      <a className="profile-brand" href="/" aria-label="Cairn home">
        <img src="/cairn-mark.svg" alt="" width={26} height={26} />
        <span className="profile-brand-name">Cairn</span>
      </a>
      <span className="profile-tag">Public profile</span>
    </header>
  )
}

function ProfileFoot({ login }: { login: string }) {
  return (
    <footer className="profile-foot">
      <p>Public repositories only. Private work never appears here.</p>
      <p className="profile-foot-links">
        <a href={`https://github.com/${encodeURIComponent(login)}`} target="_blank" rel="noreferrer">
          @{login} on GitHub
        </a>
        <span aria-hidden="true">·</span>
        <a href={`/u/${encodeURIComponent(login)}.png`}>Share card</a>
      </p>
    </footer>
  )
}

function ProfileCold({ login }: { login: string }) {
  return (
    <div className="ops profile">
      <div className="profile-wrap">
        <ProfileBar />
        <main className="profile-state">
          <p className="profile-eyebrow">Public profile</p>
          <h1 className="profile-name">@{login}</h1>
          <section className="ops-card profile-empty">
            <h2>This profile is warming up</h2>
            <p>
              Public totals appear once Cairn has measured recent work. Nothing private is ever shown here.
            </p>
          </section>
        </main>
      </div>
    </div>
  )
}

function ProfileView({ profile }: { profile: ProfileData }) {
  const { login, totals, thisYear, streak } = profile
  const year = thisYear.year
  const empty = totals.landedWork === 0
  const bestDay = profile.bestDay
  const bestMonth = profile.bestMonth

  return (
    <div className="ops profile">
      <div className="profile-wrap">
        <ProfileBar />
        <header className="profile-hero">
          <div className="profile-hero-main">
            <p className="profile-eyebrow">Public GitHub · last 12 weeks</p>
            <h1 className="profile-name">@{login}</h1>
            <p className="profile-lede">
              Landed work measured from public GitHub repositories. Updated {formatShortDay(profile.today)}.
            </p>
          </div>
          <div className={`profile-streak${streak > 0 ? '' : ' is-zero'}`}>
            <IconFlame size={18} />
            <span className="profile-streak-value">{formatNumber(streak)}</span>
            <span className="profile-streak-unit">{plural(streak, 'day')} streak</span>
          </div>
        </header>

        {empty ? (
          <section className="ops-card profile-empty">
            <h2>Nothing public to show yet</h2>
            <p>Cairn only counts merged pull requests in public repositories. Private work stays private.</p>
            <p>
              <a
                className="ops-inline-link"
                href={`https://github.com/${encodeURIComponent(login)}`}
                target="_blank"
                rel="noreferrer"
              >
                See @{login} on GitHub
              </a>
            </p>
          </section>
        ) : (
          <>
            <section className="ops-tiles" aria-label="Public totals">
              <div className="ops-tile ops-tile-primary">
                <div className="ops-tile-top">
                  <span className="ops-tile-label">PRs merged · last 12 weeks</span>
                </div>
                <div className={statValueClass(formatNumber(totals.landedWork))}>
                  {formatNumber(totals.landedWork)}
                </div>
                <div className="ops-tile-foot">
                  <span className="ops-tile-sub">
                    {plural(totals.landedWork, 'pull request')} in public repos
                  </span>
                </div>
              </div>
              <div className="ops-tile">
                <div className="ops-tile-top">
                  <span className="ops-tile-label">Landed lines</span>
                </div>
                <div className={statValueClass(formatNumber(totals.landedLines))}>
                  {formatNumber(totals.landedLines)}
                </div>
                <div className="ops-tile-foot">
                  <span className="ops-tile-sub">excluding lockfiles, generated &amp; snapshots</span>
                </div>
              </div>
              <div className="ops-tile">
                <div className="ops-tile-top">
                  <span className="ops-tile-label">This year · {year}</span>
                </div>
                <div className={statValueClass(formatNumber(thisYear.landedWork))}>
                  {formatNumber(thisYear.landedWork)}
                </div>
                <div className="ops-tile-foot">
                  <span className="ops-tile-sub">
                    {plural(thisYear.landedWork, 'PR')} merged in {year}
                  </span>
                </div>
              </div>
              <div className="ops-tile">
                <div className="ops-tile-top">
                  <span className="ops-tile-label">Active days</span>
                </div>
                <div className={statValueClass(formatNumber(totals.activeDays))}>
                  {formatNumber(totals.activeDays)}
                </div>
                <div className="ops-tile-foot">
                  <span className="ops-tile-sub">days with public merges</span>
                </div>
              </div>
            </section>

            <div className="profile-grid">
              <section className="ops-card profile-bests">
                <header className="ops-card-head">
                  <h2>Best day &amp; month</h2>
                  <span>Public repos</span>
                </header>
                <dl className="profile-bests-list">
                  <div className="profile-best">
                    <dt>Best day</dt>
                    <dd>
                      <span className="profile-best-value">
                        {bestDay ? formatDayLabel(bestDay.day) : '—'}
                      </span>
                      {bestDay ? (
                        <span className="profile-best-meta">
                          {bestDay.landedWork} {plural(bestDay.landedWork, 'PR')} ·{' '}
                          {formatNumber(bestDay.landedLines)} lines
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div className="profile-best">
                    <dt>Best month</dt>
                    <dd>
                      <span className="profile-best-value">{bestMonth ? bestMonth.label : '—'}</span>
                      {bestMonth ? (
                        <span className="profile-best-meta">
                          {bestMonth.landedWork} {plural(bestMonth.landedWork, 'PR')} ·{' '}
                          {formatNumber(bestMonth.landedLines)} lines
                        </span>
                      ) : null}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="ops-card ops-repos profile-repos">
                <header className="ops-card-head">
                  <h2>Top repos</h2>
                  <span>Last 12 weeks</span>
                </header>
                <table className="ops-table">
                  <thead>
                    <tr>
                      <th>Repo</th>
                      <th className="num">PRs</th>
                      <th className="num">Lines</th>
                      <th className="bar-col">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profile.topRepos.map((repo) => (
                      <tr key={repo.repo}>
                        <td className="repo">
                          <a
                            className="ops-repo-link"
                            href={`https://github.com/${repo.repo}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {repo.repoName}
                          </a>
                        </td>
                        <td className="num">{formatNumber(repo.landedWork)}</td>
                        <td className="num">{formatNumber(repo.landedLines)}</td>
                        <td className="bar-col">
                          <span className="ops-table-share">
                            <span className="ops-share-track">
                              <span
                                className="ops-share-fill"
                                style={{
                                  transform: `scaleX(${repo.landedWork / Math.max(1, totals.landedWork)})`,
                                }}
                              />
                            </span>
                            <em>{Math.round((repo.landedWork / Math.max(1, totals.landedWork)) * 100)}%</em>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>

            <section className="ops-card ops-repos profile-highlights">
              <header className="ops-card-head">
                <h2>Recent highlights</h2>
                <span>Latest public pulls</span>
              </header>
              <ol className="profile-highlights-list">
                {profile.highlights.map((highlight) => (
                  <li key={`${highlight.repo}-${highlight.number}`}>
                    <a className="profile-highlight" href={highlight.url} target="_blank" rel="noreferrer">
                      <span className="profile-highlight-top">
                        <span className="profile-repo-tag">{highlight.repoName}</span>
                        <span className="profile-pr-num">#{highlight.number}</span>
                        <IconArrow size={13} />
                      </span>
                      <span className="profile-highlight-title">
                        {highlight.title || 'Untitled pull request'}
                      </span>
                      <span className="profile-highlight-meta">
                        {formatDayLabel(highlight.day)} · +{formatNumber(highlight.landedLines)} landed lines
                      </span>
                    </a>
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}

        <ProfileFoot login={login} />
      </div>
    </div>
  )
}
