import { createFileRoute } from '@tanstack/react-router'
import { loadDashboard, readSnapshot } from '~/server/dashboard'
import { sessionFromCookieHeader } from '~/server/session'
import { buildShareSvg, renderSharePng, todayCard, weekCard } from '~/server/share'

export const Route = createFileRoute('/share/$kind')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const kind = params.kind
        if (kind !== 'today.png' && kind !== 'week.png') {
          return new Response('Not found', { status: 404 })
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
        if (!data)
          return new Response('Open Cairn while signed in once to warm the share card.', { status: 404 })
        const card = kind === 'today.png' ? todayCard(data) : weekCard(data)
        const png = await renderSharePng(buildShareSvg(card))
        return new Response(png as unknown as BodyInit, {
          headers: {
            'Content-Type': 'image/png',
            'Cache-Control': 'public, max-age=300',
          },
        })
      },
    },
  },
})
