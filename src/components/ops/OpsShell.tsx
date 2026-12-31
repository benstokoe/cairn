import { Link } from '@tanstack/react-router'
import { type ReactNode, useEffect } from 'react'
import {
  IconChart,
  IconCompare,
  IconDoc,
  IconFlag,
  IconFlow,
  IconHome,
  IconLogout,
  IconSettings,
} from '~/components/variants/icons'

export function OpsShell({
  active,
  children,
}: {
  active?: 'today' | 'history' | 'flow' | 'compare' | 'milestones' | 'digest' | 'settings'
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
              className={`ops-nav-item${active === 'flow' ? ' is-active' : ''}`}
              to="/flow"
              title="Flow"
              aria-current={active === 'flow' ? 'page' : undefined}
            >
              <IconFlow />
              <span className="ops-nav-label">Flow</span>
            </Link>
            <Link
              className={`ops-nav-item${active === 'compare' ? ' is-active' : ''}`}
              to="/compare"
              title="Compare"
              aria-current={active === 'compare' ? 'page' : undefined}
            >
              <IconCompare />
              <span className="ops-nav-label">Compare</span>
            </Link>
            <Link
              className={`ops-nav-item${active === 'milestones' ? ' is-active' : ''}`}
              to="/milestones"
              title="Milestones"
              aria-current={active === 'milestones' ? 'page' : undefined}
            >
              <IconFlag />
              <span className="ops-nav-label">Milestones</span>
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
            <Link
              className={`ops-nav-item${active === 'settings' ? ' is-active' : ''}`}
              to="/settings"
              title="Settings"
              aria-current={active === 'settings' ? 'page' : undefined}
            >
              <IconSettings />
              <span className="ops-nav-label">Settings</span>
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

export type OpsLoadingVariant =
  'today' | 'history' | 'flow' | 'all-time' | 'milestones' | 'digest' | 'repo' | 'day' | 'settings'

function LoadingTiles({ count = 4 }: { count?: number }) {
  return (
    <div className={`ops-loading-tiles${count === 3 ? ' is-three' : ''}`}>
      {Array.from({ length: count }, (_, index) => (
        <span className="ops-skeleton ops-skeleton-tile" key={index} />
      ))}
    </div>
  )
}

export function OpsLoading({
  active,
  variant = 'today',
}: {
  active?: 'today' | 'history' | 'flow' | 'compare' | 'milestones' | 'digest' | 'settings'
  variant?: OpsLoadingVariant
}) {
  const back = variant === 'digest' || variant === 'repo' || variant === 'day'
  const toggle = variant === 'history' || variant === 'all-time'
  return (
    <OpsShell active={active}>
      <div className="ops-loading" role="status" aria-live="polite" data-variant={variant}>
        <header className="ops-head">
          <div className={`ops-title-wrap${back ? ' ops-title-inline' : ''}`}>
            {back ? <span className="ops-skeleton ops-skeleton-back" /> : null}
            <span className="ops-skeleton ops-skeleton-title" />
            <span className="ops-skeleton ops-skeleton-date" />
          </div>
          {toggle ? <span className="ops-skeleton ops-skeleton-toggle" /> : null}
        </header>
        {variant === 'history' ? (
          <>
            <div className="ops-loading-pair">
              <span className="ops-skeleton ops-skeleton-card" />
              <span className="ops-skeleton ops-skeleton-card" />
            </div>
            <span className="ops-skeleton ops-skeleton-card is-chart" />
            <span className="ops-skeleton ops-skeleton-card" />
          </>
        ) : variant === 'flow' ? (
          <>
            <LoadingTiles />
            <span className="ops-skeleton ops-skeleton-card is-chart" />
            <div className="ops-loading-pair">
              <span className="ops-skeleton ops-skeleton-card" />
              <span className="ops-skeleton ops-skeleton-card" />
            </div>
            <div className="ops-loading-pair">
              <span className="ops-skeleton ops-skeleton-card" />
              <span className="ops-skeleton ops-skeleton-card" />
            </div>
          </>
        ) : variant === 'all-time' ? (
          <>
            <LoadingTiles />
            <span className="ops-skeleton ops-skeleton-card is-records" />
            <span className="ops-skeleton ops-skeleton-card is-chart" />
            <span className="ops-skeleton ops-skeleton-card" />
          </>
        ) : variant === 'milestones' ? (
          <>
            <span className="ops-skeleton ops-skeleton-card is-chart" />
            <LoadingTiles count={3} />
            <span className="ops-skeleton ops-skeleton-card" />
          </>
        ) : variant === 'digest' ? (
          <>
            <LoadingTiles />
            <div className="ops-loading-cards">
              <div className="ops-loading-stack">
                <span className="ops-skeleton ops-skeleton-card is-chart" />
                <span className="ops-skeleton ops-skeleton-card is-chart" />
              </div>
              <span className="ops-skeleton ops-skeleton-card" />
            </div>
          </>
        ) : variant === 'repo' ? (
          <>
            <LoadingTiles count={3} />
            <span className="ops-skeleton ops-skeleton-card is-chart" />
            <span className="ops-skeleton ops-skeleton-card" />
          </>
        ) : variant === 'day' ? (
          <>
            <span className="ops-skeleton ops-skeleton-card is-chart" />
            <span className="ops-skeleton ops-skeleton-card" />
          </>
        ) : variant === 'settings' ? (
          <>
            <span className="ops-skeleton ops-skeleton-card is-table" />
          </>
        ) : (
          <>
            <LoadingTiles />
            <div className="ops-loading-cards">
              <span className="ops-skeleton ops-skeleton-card is-analytics" />
              <div className="ops-loading-stack">
                <span className="ops-skeleton ops-skeleton-card is-today" />
                <span className="ops-skeleton ops-skeleton-card is-week" />
              </div>
            </div>
            <span className="ops-skeleton ops-skeleton-card is-table" />
          </>
        )}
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
  active?: 'today' | 'history' | 'flow' | 'compare' | 'milestones' | 'digest' | 'settings'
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
