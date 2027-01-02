/// <reference types="vite/client" />
import { createRootRoute, HeadContent, Scripts } from '@tanstack/react-router'
import { type ReactNode, useEffect, useState } from 'react'
import appCss from '~/styles/app.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      {
        name: 'viewport',
        content:
          'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
      },
      { name: 'color-scheme', content: 'light dark' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-title', content: 'Cairn' },
      { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
      { title: 'Cairn' },
      {
        name: 'description',
        content: 'How much software has landed, measured from GitHub.',
      },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      {
        rel: 'preload',
        href: '/fonts/gabarito-latin.woff2',
        as: 'font',
        type: 'font/woff2',
        crossOrigin: 'anonymous',
      },
      {
        rel: 'preload',
        href: '/fonts/sora-700-latin.woff2',
        as: 'font',
        type: 'font/woff2',
        crossOrigin: 'anonymous',
      },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' },
      { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png' },
      { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
      { rel: 'manifest', href: '/manifest.webmanifest' },
    ],
  }),
  shellComponent: RootDocument,
  notFoundComponent: () => (
    <div className="ops">
      <div className="ops-main">
        <div className="ops-error">
          <h1>Not found</h1>
          <p className="ops-error-message">That page does not exist.</p>
        </div>
      </div>
    </div>
  ),
})

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        <meta name="theme-color" content="#f4efe6" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#0b0c0e" media="(prefers-color-scheme: dark)" />
      </head>
      <body>
        {children}
        {import.meta.env.DEV ? <DataModeToggle /> : null}
        <Scripts />
      </body>
    </html>
  )
}

const DATA_MODES = ['live', 'demo', 'worst', 'empty', 'one'] as const

function readDataMode(): string {
  const match = /(?:^|;\s*)cairn_data=(demo|worst|empty|one)(?:;|$)/.exec(document.cookie)
  return match ? match[1] : 'live'
}

function setDataMode(mode: string) {
  // biome-ignore lint/suspicious/noDocumentCookie: dev-only fixture switch, needs a plain cookie read by the server
  document.cookie = mode === 'live' ? 'cairn_data=; path=/; max-age=0' : `cairn_data=${mode}; path=/`
  window.location.reload()
}

function DataModeToggle() {
  const [current, setCurrent] = useState('live')
  useEffect(() => {
    setCurrent(readDataMode())
  }, [])
  return (
    <fieldset
      style={{
        margin: 0,
        border: 'none',
        position: 'fixed',
        left: '50%',
        bottom: '12px',
        transform: 'translateX(-50%)',
        display: 'flex',
        gap: '4px',
        padding: '4px',
        borderRadius: '10px',
        background: 'rgba(17, 17, 18, 0.88)',
        color: '#f4efe6',
        boxShadow: '0 6px 20px rgba(0, 0, 0, 0.35)',
        font: '500 11px/1 ui-sans-serif, system-ui, sans-serif',
        zIndex: 2147483000,
        maxWidth: 'calc(100vw - 16px)',
        overflowX: 'auto',
      }}
    >
      <legend
        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}
      >
        Data fixture mode
      </legend>
      {DATA_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          aria-pressed={current === mode}
          onClick={() => setDataMode(mode)}
          style={{
            appearance: 'none',
            border: 'none',
            borderRadius: '7px',
            padding: '7px 9px',
            background: current === mode ? '#f4efe6' : 'transparent',
            color: current === mode ? '#111112' : 'inherit',
            font: 'inherit',
            cursor: 'pointer',
          }}
        >
          {mode}
        </button>
      ))}
    </fieldset>
  )
}
