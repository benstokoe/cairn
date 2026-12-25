import type { CSSProperties } from 'react'
import { TIME_ZONE } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import type { PrSummary } from '~/server/dashboard'

const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
})

export function Stones({ prs }: { prs: PrSummary[] }) {
  const maxLines = Math.max(1, ...prs.map((pr) => pr.landedLines))
  return (
    <ol className="g-stones">
      {prs.map((pr, index) => (
        <li
          key={`${pr.repo}#${pr.number}`}
          style={
            {
              '--size': Math.sqrt(pr.landedLines / maxLines),
              '--order': Math.min(prs.length - 1 - index, 10),
            } as CSSProperties
          }
        >
          <a className="g-stone" href={pr.url} target="_blank" rel="noreferrer">
            <span className="g-stone-text">
              <span className="g-stone-title">{pr.title}</span>
              <span className="g-stone-meta">
                {pr.repoName} #{pr.number} · {timeFormatter.format(new Date(pr.mergedAt))}
              </span>
            </span>
            <span className="g-stone-lines">+{formatNumber(pr.landedLines)}</span>
          </a>
        </li>
      ))}
    </ol>
  )
}
