import { createFileRoute } from '@tanstack/react-router'
import { loadDashboard } from '~/server/dashboard'
import { errorMessage } from '~/server/fns'
import { sessionFromCookieHeader } from '~/server/session'

export const Route = createFileRoute('/api/history')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
        try {
          const data = await loadDashboard(session.token)
          return Response.json({
            generatedAt: data.generatedAt,
            today: data.today,
            gridStart: data.gridStart,
            days: data.days,
            weeks: data.weeks,
            repoTotals: data.repoTotals,
            overall: data.overall,
            streak: data.streak,
          })
        } catch (error) {
          return Response.json({ error: errorMessage(error) }, { status: 500 })
        }
      },
    },
  },
})
