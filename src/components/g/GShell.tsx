import { Link } from '@tanstack/react-router'
import { type ReactNode, useEffect } from 'react'
import { IconLogout } from '~/components/variants/icons'

export function GShell({ active, children }: { active: 'today' | 'history'; children: ReactNode }) {
  useEffect(() => {
    const noop = () => {}
    document.addEventListener('touchstart', noop, { passive: true })
    return () => document.removeEventListener('touchstart', noop)
  }, [])

  return (
    <div className="g">
      <header className="g-bar">
        <Link className="g-brand" to="/design/g">
          <img src="/cairn-mark.svg" alt="" width={28} height={28} />
          <span>Cairn</span>
        </Link>
        <nav className="g-nav" aria-label="Views">
          <Link
            to="/design/g"
            aria-current={active === 'today' ? 'page' : undefined}
            activeOptions={{ exact: true }}
          >
            Today
          </Link>
          <Link to="/design/g/history" aria-current={active === 'history' ? 'page' : undefined}>
            History
          </Link>
          <Link to="/digest">Digest</Link>
        </nav>
        <form method="post" action="/auth/logout">
          <button className="g-logout" type="submit" title="Sign out" aria-label="Sign out">
            <IconLogout />
          </button>
        </form>
      </header>
      <main className="g-main">{children}</main>
    </div>
  )
}

export function GError({ message, active }: { message: string; active: 'today' | 'history' }) {
  return (
    <GShell active={active}>
      <h1 className="g-h1">Cairn could not load GitHub data</h1>
      <p className="g-note">{message}</p>
      <p className="g-note">
        If your GitHub session expired, <a href="/auth/logout">sign out</a> and sign in again.
      </p>
    </GShell>
  )
}
