import { Link } from '@tanstack/react-router'
import { plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import type { RepoTotal } from '~/server/dashboard'

export function Repos({ repos }: { repos: RepoTotal[] }) {
  const max = Math.max(1, ...repos.map((repo) => repo.landedWork))
  return (
    <ul className="g-repos">
      {repos.map((repo) => (
        <li key={repo.repo}>
          <Link to="/repo/$name" params={{ name: repo.repoName }}>
            <span className="g-repo-name">{repo.repoName}</span>
            <span className="g-repo-count">
              {formatNumber(repo.landedWork)} {plural(repo.landedWork, 'PR')}
            </span>
            <span className="g-repo-lines">+{formatNumber(repo.landedLines)}</span>
            <span className="g-repo-bar" aria-hidden="true">
              <span style={{ transform: `scaleX(${repo.landedWork / max})` }} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
