import { TIME_ZONE } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import type { PrSummary } from '~/server/dashboard'

const timeFormatters = new Map<string, Intl.DateTimeFormat>()

function timeFormatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = timeFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
    })
    timeFormatters.set(timeZone, formatter)
  }
  return formatter
}

export function MergePills({ prs, timeZone = TIME_ZONE }: { prs: PrSummary[]; timeZone?: string }) {
  const timeFormatter = timeFormatterFor(timeZone)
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
