import { createFileRoute } from '@tanstack/react-router'
import { badgeInput, buildBadgeSvg, parseBadgeStat } from '~/server/badge'
import { loadDashboard, readSnapshot } from '~/server/dashboard'
import { sessionFromCookieHeader } from '~/server/session'

export const Route = createFileRoute('/badge.svg')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const stat = parseBadgeStat(url.searchParams.get('stat'))
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        let data = null
        if (session) {
          try {
            data = await loadDashboard(session.token)
          } catch {
            data = await readSnapshot()
          }
        } else {
          data = await readSnapshot()
        }
        const svg = buildBadgeSvg(badgeInput(data, stat))
        return new Response(svg, {
          headers: {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
          },
        })
      },
    },
  },
})
