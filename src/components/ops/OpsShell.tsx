import { Link } from '@tanstack/react-router'
import { type ReactNode, useEffect } from 'react'
import { CairnMark } from '~/components/CairnMark'
import { IconChart, IconHome } from '~/components/variants/icons'

export function OpsShell({ active, children }: { active: 'today' | 'history'; children: ReactNode }) {
  useEffect(() => {
    const noop = () => {}
    document.addEventListener('touchstart', noop, { passive: true })
    return () => document.removeEventListener('touchstart', noop)
  }, [])

  return (
    <div className="ops">
      <div className="ops-shell">
        <aside className="ops-rail" aria-label="Cairn">
          <Link className="ops-logo" to="/" aria-label="Cairn home">
            <CairnMark size={22} />
          </Link>
          <nav className="ops-nav" aria-label="Views">
            <Link
              className={`ops-nav-item${active === 'today' ? ' is-active' : ''}`}
              to="/"
              title="Today"
              aria-current={active === 'today' ? 'page' : undefined}
            >
              <IconHome />
              <span className="ops-sr">Today</span>
            </Link>
            <Link
              className={`ops-nav-item${active === 'history' ? ' is-active' : ''}`}
              to="/history"
              title="History"
              aria-current={active === 'history' ? 'page' : undefined}
            >
              <IconChart />
              <span className="ops-sr">History</span>
            </Link>
          </nav>
          <div className="ops-rail-foot" aria-hidden="true">
            <span />
          </div>
        </aside>
        <div className="ops-main">{children}</div>
      </div>
    </div>
  )
}

export function OpsError({ message }: { message: string }) {
  const tokenMissing = message.includes('GITHUB_TOKEN')
  return (
    <OpsShell active="today">
      <div className="ops-error">
        <h1>{tokenMissing ? 'Cairn needs a GitHub token' : 'Cairn could not load GitHub data'}</h1>
        <p className="ops-error-message">{message}</p>
        {tokenMissing ? (
          <p className="ops-error-hint">
            Start the server with <code>GITHUB_TOKEN=ghp_… bun dev</code>. The token stays on the server and
            never reaches the browser.
          </p>
        ) : null}
      </div>
    </OpsShell>
  )
}
