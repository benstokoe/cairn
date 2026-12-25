import { Link } from '@tanstack/react-router'
import { type ReactNode, useEffect } from 'react'
import { IconChart, IconDoc, IconHome, IconLogout } from '~/components/variants/icons'

export function OpsShell({
  active,
  children,
}: {
  active: 'today' | 'history' | 'digest'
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
            <Link
              className={`ops-nav-item${active === 'digest' ? ' is-active' : ''}`}
              to="/digest"
              title="Weekly digest"
              aria-current={active === 'digest' ? 'page' : undefined}
            >
              <IconDoc />
              <span className="ops-sr">Weekly digest</span>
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

export function OpsError({
  message,
  active = 'today',
}: {
  message: string
  active?: 'today' | 'history' | 'digest'
}) {
  return (
    <OpsShell active={active}>
      <div className="ops-error">
        <h1>Cairn could not load GitHub data</h1>
        <p className="ops-error-message">{message}</p>
        <p className="ops-error-hint">
          If your GitHub session expired, <a href="/auth/logout">sign out</a> and sign in again.
        </p>
      </div>
    </OpsShell>
  )
}
