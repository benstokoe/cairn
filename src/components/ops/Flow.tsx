import { IconChart, IconDoc, IconFlow, IconRepo } from '~/components/variants/icons'
import { formatWeekLabel, plural, weekStart } from '~/lib/domain'
import { formatAgeDays, formatDuration } from '~/lib/flow'
import { formatNumber, statValueClass } from '~/lib/format'
import type { FlowData } from '~/server/flow'

const createdFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
})

function formatCreatedDay(createdAt: string): string {
  const timestamp = Date.parse(createdAt)
  if (!Number.isFinite(timestamp)) return 'unknown'
  return createdFormatter.format(new Date(timestamp))
}

function sharePercent(share: number): string {
  const clamped = Math.max(0, Math.min(1, share))
  if (clamped === 0) return '0%'
  const percent = clamped * 100
  if (percent < 1) return '<1%'
  return `${Math.round(percent)}%`
}

function Unavailable() {
  return <p className="flow-unavailable">GitHub data is not available right now. Refresh in a minute.</p>
}

function Empty({ title, children }: { title: string; children: string }) {
  return (
    <div className="flow-empty">
      <p className="flow-empty-title">{title}</p>
      <p className="flow-empty-copy">{children}</p>
    </div>
  )
}

function Tiles({ data }: { data: FlowData }) {
  const { merged, reviews, open, waiting } = data
  const oldestOpen = open.prs.find((pr) => pr.ageDays !== null) ?? null

  const medianFoot = merged.unavailable
    ? 'GitHub data unavailable right now'
    : merged.allTime.count > 0
      ? `p75 ${formatDuration(merged.allTime.p75Ms)} · ${formatNumber(merged.allTime.count)} ${plural(merged.allTime.count, 'merged PR')}`
      : merged.totalMerged > 0
        ? 'Merged PRs are missing timestamps'
        : 'No merged PRs yet'

  const mergedFoot = merged.unavailable
    ? 'GitHub data unavailable right now'
    : `Last 12 weeks · ${formatNumber(merged.totalMerged)} all time`

  const reviewsFoot = reviews.unavailable
    ? 'GitHub data unavailable right now'
    : reviews.total === 0
      ? "No reviews on others' PRs yet"
      : `${formatNumber(reviews.reviews)} ${plural(reviews.reviews, 'review')} · ${formatNumber(reviews.comments)} ${plural(reviews.comments, 'comment')} given`

  const openFoot = open.unavailable
    ? 'GitHub data unavailable right now'
    : waiting.unavailable
      ? 'Review requests unavailable right now'
      : `${formatNumber(waiting.total)} waiting on your review`

  return (
    <div className="ops-tiles flow-tiles">
      <div className="ops-tile ops-tile-primary">
        <div className="ops-tile-top">
          <span className="ops-tile-label">Median time to merge</span>
          <span className="ops-tile-icon is-warm">
            <IconFlow />
          </span>
        </div>
        <div className={statValueClass(merged.unavailable ? '—' : formatDuration(merged.allTime.medianMs))}>
          {' '}
          {merged.unavailable ? '—' : formatDuration(merged.allTime.medianMs)}
        </div>
        <div className="ops-tile-foot">
          <span className="ops-tile-sub">{medianFoot}</span>
        </div>
      </div>

      <div className="ops-tile">
        <div className="ops-tile-top">
          <span className="ops-tile-label">PRs merged</span>
          <span className="ops-tile-icon">
            <IconChart />
          </span>
        </div>
        <div className={statValueClass(merged.unavailable ? '—' : formatNumber(merged.windowMerged))}>
          {merged.unavailable ? '—' : formatNumber(merged.windowMerged)}
        </div>
        <div className="ops-tile-foot">
          <span className="ops-tile-sub">{mergedFoot}</span>
        </div>
      </div>

      <div className="ops-tile">
        <div className="ops-tile-top">
          <span className="ops-tile-label">PRs reviewed</span>
          <span className="ops-tile-icon">
            <IconDoc />
          </span>
        </div>
        <div className={statValueClass(reviews.unavailable ? '—' : formatNumber(reviews.prsReviewed))}>
          {reviews.unavailable ? '—' : formatNumber(reviews.prsReviewed)}
        </div>
        <div className="ops-tile-foot">
          <span className="ops-tile-sub">{reviewsFoot}</span>
        </div>
      </div>

      <div className="ops-tile">
        <div className="ops-tile-top">
          <span className="ops-tile-label">Open PRs</span>
          <span className="ops-tile-icon">
            <IconRepo />
          </span>
        </div>
        <div className={statValueClass(open.unavailable ? '—' : formatNumber(open.total))}>
          {open.unavailable ? '—' : formatNumber(open.total)}
        </div>
        <div className="ops-tile-foot">
          <span className="ops-tile-sub">{openFoot}</span>
          {open.unavailable ? null : (
            <span className="ops-tile-sub ops-tile-quiet">
              {oldestOpen ? `Oldest open ${formatAgeDays(oldestOpen.ageDays)}` : 'Nothing open right now'}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function MergeWeeks({ data }: { data: FlowData }) {
  const { merged } = data
  const currentWeekStart = weekStart(data.today)
  const maxMerged = Math.max(1, ...merged.weeks.map((week) => week.merged))
  const summary = merged.unavailable
    ? 'GitHub data unavailable right now'
    : merged.allTime.count > 0
      ? `All time median ${formatDuration(merged.allTime.medianMs)} · p75 ${formatDuration(merged.allTime.p75Ms)}`
      : 'No merged PRs with timestamps yet'

  return (
    <section className="ops-card flow-card flow-weeks" aria-labelledby="flow-weeks-title">
      <header className="ops-card-head">
        <h2 id="flow-weeks-title">Time to merge</h2>
        <span>{summary}</span>
      </header>
      {merged.unavailable ? (
        <Unavailable />
      ) : (
        <>
          <div className="flow-week-head" aria-hidden="true">
            <span>Week</span>
            <span>Merged</span>
            <span className="flow-week-head-num">Median</span>
            <span className="flow-week-head-num">p75</span>
          </div>
          <ol className="flow-week-list">
            {merged.weeks.map((week) => {
              const isCurrent = week.startDay === currentWeekStart
              const ratio = week.merged === 0 ? 0 : Math.max(0.04, week.merged / maxMerged)
              return (
                <li
                  className={`flow-week-row${isCurrent ? ' is-current' : ''}`}
                  key={week.startDay}
                  aria-current={isCurrent ? 'true' : undefined}
                >
                  <span className="flow-week-label">
                    <span>{formatWeekLabel(week.startDay)}</span>
                    {isCurrent ? <span className="flow-week-now">This week</span> : null}
                  </span>
                  <span
                    className="flow-week-volume"
                    title={`Week of ${formatWeekLabel(week.startDay)}: ${week.merged} merged`}
                  >
                    <span className="flow-week-track" aria-hidden="true">
                      <span className="flow-week-fill" style={{ transform: `scaleX(${ratio})` }} />
                    </span>
                    <span className="flow-week-count">{formatNumber(week.merged)}</span>
                  </span>
                  <span className="flow-week-stat">
                    <span className="flow-week-stat-label">Median</span>
                    {formatDuration(week.medianMs)}
                  </span>
                  <span className="flow-week-stat">
                    <span className="flow-week-stat-label">p75</span>
                    {formatDuration(week.p75Ms)}
                  </span>
                </li>
              )
            })}
          </ol>
          <p className="flow-note">Time from opened to merged · weeks start Monday · all tracked repos</p>
        </>
      )}
    </section>
  )
}

function SizeCard({ data }: { data: FlowData }) {
  const { merged } = data
  const sizes = merged.sizes
  const summary = merged.unavailable
    ? 'GitHub data unavailable right now'
    : sizes.total > 0
      ? `Last 12 weeks · median ${formatNumber(sizes.medianLines ?? 0)} · p75 ${formatNumber(sizes.p75Lines ?? 0)} lines`
      : 'Last 12 weeks · landed lines'

  return (
    <section className="ops-card flow-card flow-size" aria-labelledby="flow-size-title">
      <header className="ops-card-head">
        <h2 id="flow-size-title">PR size</h2>
        <span>{summary}</span>
      </header>
      {merged.unavailable ? (
        <Unavailable />
      ) : sizes.total === 0 ? (
        <Empty title="No merged PRs in the last 12 weeks">Size buckets fill in as pull requests merge.</Empty>
      ) : (
        <table className="ops-table flow-size-table">
          <thead>
            <tr>
              <th>Landed lines</th>
              <th className="num">PRs</th>
              <th className="bar-col">Share</th>
            </tr>
          </thead>
          <tbody>
            {sizes.buckets.map((bucket) => (
              <tr key={bucket.id}>
                <td>{bucket.label}</td>
                <td className="num">{formatNumber(bucket.count)}</td>
                <td className="bar-col">
                  <span className="ops-table-share">
                    <span className="ops-share-track">
                      <span
                        className="ops-share-fill"
                        style={{ transform: `scaleX(${Math.min(1, Math.max(0, bucket.share))})` }}
                      />
                    </span>
                    <em>{sharePercent(bucket.share)}</em>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="repo">All sizes</td>
              <td className="num">{formatNumber(sizes.total)}</td>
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
      )}
    </section>
  )
}

function ReviewsCard({ data }: { data: FlowData }) {
  const { reviews } = data
  const currentWeekStart = weekStart(data.today)
  const weekly = reviews.weekly
  const maxCount = Math.max(1, ...weekly.map((week) => week.count))
  const summary = reviews.unavailable
    ? 'GitHub data unavailable right now'
    : "On other people's PRs · all time"

  return (
    <section className="ops-card flow-card flow-reviews" aria-labelledby="flow-reviews-title">
      <header className="ops-card-head">
        <h2 id="flow-reviews-title">Reviews given</h2>
        <span>{summary}</span>
      </header>
      {reviews.unavailable ? (
        <Unavailable />
      ) : reviews.total === 0 ? (
        <Empty title="No reviews on other people's PRs yet">
          Reviews and comments you leave on pull requests by other people will show up here.
        </Empty>
      ) : (
        <>
          <ol className="flow-review-bars" aria-label="Reviews and comments given per week">
            {weekly.map((week) => {
              const height = week.count === 0 ? 0 : Math.max(8, Math.round((week.count / maxCount) * 100))
              const isCurrent = week.startDay === currentWeekStart
              return (
                <li
                  className={`flow-review-col${isCurrent ? ' is-current' : ''}`}
                  key={week.startDay}
                  title={`Week of ${formatWeekLabel(week.startDay)}: ${week.count} given`}
                >
                  <span className="flow-review-value" aria-hidden="true">
                    {week.count}
                  </span>
                  <span className="flow-review-track" aria-hidden="true">
                    <span className="flow-review-fill" style={{ transform: `scaleY(${height / 100})` }} />
                  </span>
                  <span className="ops-sr">
                    Week of {formatWeekLabel(week.startDay)}: {week.count} given
                  </span>
                </li>
              )
            })}
          </ol>
          <div className="flow-review-axis" aria-hidden="true">
            <span>{formatWeekLabel(weekly[0]?.startDay ?? data.startDay)}</span>
            <span>This week</span>
          </div>
          <div className="ops-analytics-stats flow-review-stats">
            <div>
              <span className="ops-stat-label">PRs reviewed</span>
              <strong>{formatNumber(reviews.prsReviewed)}</strong>
            </div>
            <div>
              <span className="ops-stat-label">Reviews</span>
              <strong>{formatNumber(reviews.reviews)}</strong>
            </div>
            <div>
              <span className="ops-stat-label">Comments</span>
              <strong>{formatNumber(reviews.comments)}</strong>
            </div>
          </div>
          <p className="flow-note">
            Bars show the last 12 weeks · totals cover every review and comment given
          </p>
        </>
      )}
    </section>
  )
}

function OpenCard({ data }: { data: FlowData }) {
  const { open } = data
  const oldestOpen = open.prs.find((pr) => pr.ageDays !== null) ?? null
  const summary = open.unavailable
    ? 'GitHub data unavailable right now'
    : `${formatNumber(open.total)} open${oldestOpen ? ` · oldest ${formatAgeDays(oldestOpen.ageDays)}` : ''}`

  return (
    <section className="ops-card flow-card flow-open" aria-labelledby="flow-open-title">
      <header className="ops-card-head">
        <h2 id="flow-open-title">Open pull requests</h2>
        <span>{summary}</span>
      </header>
      {open.unavailable ? (
        <Unavailable />
      ) : open.total === 0 ? (
        <Empty title="No open pull requests">Every pull request you opened is merged or closed.</Empty>
      ) : (
        <>
          <ul className="flow-aging" aria-label="Open pull requests by age">
            {open.buckets.map((bucket) => (
              <li
                className={`flow-aging-item${bucket.count > 0 ? ' is-on' : ''}`}
                key={bucket.id}
                title={`${bucket.label}: ${bucket.count} ${plural(bucket.count, 'PR')} · ${sharePercent(bucket.share)} of open`}
              >
                <span className="flow-aging-label">{bucket.label}</span>
                <span className="flow-aging-count">{bucket.count}</span>
              </li>
            ))}
          </ul>
          <ul className="flow-pr-list">
            {open.prs.map((pr) => {
              const stale = pr.ageDays !== null && pr.ageDays >= 14
              return (
                <li key={`${pr.repo}#${pr.number}`}>
                  <a className="flow-pr" href={pr.url} target="_blank" rel="noreferrer">
                    <span className="flow-pr-main">
                      <span className="flow-pr-title">{pr.title}</span>
                      <span className="flow-pr-meta">
                        {pr.repoName} #{pr.number} · opened {formatCreatedDay(pr.createdAt)}
                        {pr.isDraft ? (
                          <>
                            {' · '}
                            <span className="flow-draft">Draft</span>
                          </>
                        ) : null}
                      </span>
                    </span>
                    <span
                      className={`flow-pr-age${stale ? ' is-stale' : ''}`}
                      title={`Opened ${formatCreatedDay(pr.createdAt)}`}
                    >
                      {formatAgeDays(pr.ageDays)}
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

function WaitingCard({ data }: { data: FlowData }) {
  const { waiting } = data
  const summary = waiting.unavailable
    ? 'GitHub data unavailable right now'
    : `${formatNumber(waiting.total)} ${plural(waiting.total, 'request')}`

  return (
    <section className="ops-card flow-card flow-waiting" aria-labelledby="flow-waiting-title">
      <header className="ops-card-head">
        <h2 id="flow-waiting-title">Waiting on your review</h2>
        <span>{summary}</span>
      </header>
      {waiting.unavailable ? (
        <Unavailable />
      ) : waiting.total === 0 ? (
        <Empty title="Nothing waiting on you">
          No pull requests have requested your review right now. New requests will show up here with their
          age.
        </Empty>
      ) : (
        <ul className="flow-pr-list">
          {waiting.prs.map((pr) => {
            const stale = pr.ageDays !== null && pr.ageDays >= 14
            return (
              <li key={`${pr.repo}#${pr.number}`}>
                <a className="flow-pr" href={pr.url} target="_blank" rel="noreferrer">
                  <span className="flow-pr-main">
                    <span className="flow-pr-title">{pr.title}</span>
                    <span className="flow-pr-meta">
                      {pr.repoName} #{pr.number} · {pr.author}
                    </span>
                  </span>
                  <span
                    className={`flow-pr-age${stale ? ' is-stale' : ''}`}
                    title={`Opened ${formatCreatedDay(pr.createdAt)}`}
                  >
                    {formatAgeDays(pr.ageDays)}
                  </span>
                </a>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function FlowView({ data }: { data: FlowData }) {
  return (
    <>
      <Tiles data={data} />
      <MergeWeeks data={data} />
      <div className="ops-mid flow-mid">
        <SizeCard data={data} />
        <ReviewsCard data={data} />
      </div>
      <div className="ops-mid flow-lists">
        <OpenCard data={data} />
        <WaitingCard data={data} />
      </div>
    </>
  )
}
