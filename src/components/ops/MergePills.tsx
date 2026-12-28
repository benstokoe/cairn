import { TIME_ZONE } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import type { PrSummary } from '~/server/dashboard'

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
})

export function MergePills({ prs }: { prs: PrSummary[] }) {
  return (
    <ul className="ops-pills">
      {prs.map((pr) => (
        <li key={`${pr.repo}#${pr.number}`}>
          <a className="ops-pill" href={pr.url} target="_blank" rel="noreferrer">
            <span className="ops-pill-text">
              <span className="ops-pill-title">{pr.title}</span>
              <span className="ops-pill-meta">
                {pr.repoName} #{pr.number} · {timeFormatter.format(new Date(pr.mergedAt))}
              </span>
            </span>
            <span className="ops-pill-lines">+{formatNumber(pr.landedLines)}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}
