/// <reference types="vite/client" />
import { HeadContent, Link, Scripts, createRootRoute, useRouterState } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { CairnMark } from '~/components/CairnMark'
import appCss from '~/styles/app.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Cairn' },
      {
        name: 'description',
        content: 'How much software has landed, measured from GitHub.',
      },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
    ],
  }),
  shellComponent: RootDocument,
  notFoundComponent: () => (
    <div className="error-panel">
      <h1 className="error-title">Not found</h1>
      <p className="error-message">That page does not exist.</p>
    </div>
  ),
})

function RootDocument({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const bare = pathname.startsWith('/design')
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {bare ? (
          children
        ) : (
          <div className="shell">
            <header className="topbar">
              <Link to="/" className="brand" aria-label="Cairn home">
                <CairnMark />
                <span>cairn</span>
              </Link>
              <nav className="nav" aria-label="Views">
                <Link
                  to="/"
                  className="nav-link"
                  activeProps={{ className: 'nav-link is-active' }}
                  activeOptions={{ exact: true }}
                >
                  Today
                </Link>
                <Link to="/history" className="nav-link" activeProps={{ className: 'nav-link is-active' }}>
                  History
                </Link>
              </nav>
            </header>
            <main className="page">{children}</main>
          </div>
        )}
        <Scripts />
      </body>
    </html>
  )
}
