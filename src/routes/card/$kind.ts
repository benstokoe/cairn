import { createFileRoute } from '@tanstack/react-router'
import { buildCardSvg, cardInput, parseCardPath } from '~/server/card'
import { loadDashboard, readSnapshot } from '~/server/dashboard'
import { sessionFromCookieHeader } from '~/server/session'

export const Route = createFileRoute('/card/$kind')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const kind = parseCardPath(params.kind)
        if (!kind) {
          return new Response('Not found', {
            status: 404,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        }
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
        const svg = buildCardSvg(cardInput(data, kind))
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
