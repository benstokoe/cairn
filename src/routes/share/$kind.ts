import { createFileRoute } from '@tanstack/react-router'
import { loadPublicDashboard } from '~/server/public-data'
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
        const { data } = await loadPublicDashboard(request, session)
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
