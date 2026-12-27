import { Link } from '@tanstack/react-router'
import { type ReactNode, useEffect } from 'react'
import { IconChart, IconDoc, IconHome, IconLogout } from '~/components/variants/icons'

export function OpsShell({
  active,
  children,
}: {
  active?: 'today' | 'history' | 'digest'
  children: ReactNode
}) {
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
            <img src="/cairn-mark.svg" alt="" width={40} height={40} />
          </Link>
          <nav className="ops-nav" aria-label="Views">
            <Link
              className={`ops-nav-item${active === 'today' ? ' is-active' : ''}`}
              to="/"
              title="Today"
              aria-current={active === 'today' ? 'page' : undefined}
            >
              <IconHome />
              <span className="ops-nav-label">Today</span>
            </Link>
            <Link
              className={`ops-nav-item${active === 'history' ? ' is-active' : ''}`}
              to="/history"
              title="History"
              aria-current={active === 'history' ? 'page' : undefined}
            >
              <IconChart />
              <span className="ops-nav-label">History</span>
            </Link>
            <Link
              className={`ops-nav-item${active === 'digest' ? ' is-active' : ''}`}
              to="/digest"
              title="Weekly digest"
              aria-current={active === 'digest' ? 'page' : undefined}
            >
              <IconDoc />
              <span className="ops-nav-label">Digest</span>
            </Link>
          </nav>
          <form className="ops-rail-foot" method="post" action="/auth/logout">
            <button className="ops-logout" type="submit" title="Sign out" aria-label="Sign out">
              <IconLogout />
            </button>
          </form>
        </aside>
        <div className="ops-main">{children}</div>
      </div>
    </div>
  )
}

export function OpsLoading({ active }: { active?: 'today' | 'history' | 'digest' }) {
  return (
    <OpsShell active={active}>
      <div className="ops-loading" role="status" aria-live="polite">
        <div className="ops-loading-head">
          <span className="ops-skeleton ops-skeleton-title" />
          <span className="ops-skeleton ops-skeleton-date" />
        </div>
        <div className="ops-loading-tiles">
          {[0, 1, 2, 3].map((index) => (
            <span className="ops-skeleton ops-skeleton-tile" key={index} />
          ))}
        </div>
        <div className="ops-loading-cards">
          <span className="ops-skeleton ops-skeleton-card" />
          <span className="ops-skeleton ops-skeleton-card" />
        </div>
        <span className="ops-sr">Loading landed work…</span>
      </div>
    </OpsShell>
  )
}

export function OpsError({
  message,
  active = 'today',
}: {
  message: string
  active?: 'today' | 'history' | 'digest'
}) {
  return (
    <OpsShell active={active}>
      <div className="ops-error" role="alert">
        <h1>GitHub is having a moment</h1>
        <p className="ops-error-lede">
          Cairn could not load your merged pull requests. Try again in a minute.
        </p>
        <div className="ops-error-actions">
          <button className="ops-btn" type="button" onClick={() => window.location.reload()}>
            Retry
          </button>
          <a className="ops-inline-link" href="/auth/logout">
            Sign out
          </a>
        </div>
        <details className="ops-error-details">
          <summary>Technical details</summary>
          <p className="ops-error-message">{message}</p>
        </details>
      </div>
    </OpsShell>
  )
}
