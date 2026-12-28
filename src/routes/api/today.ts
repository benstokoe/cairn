import { createFileRoute } from '@tanstack/react-router'
import { loadDashboard } from '~/server/dashboard'
import { errorMessage } from '~/server/fns'
import { sessionFromCookieHeader } from '~/server/session'

export const Route = createFileRoute('/api/today')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
        try {
          const data = await loadDashboard(session.token)
          return Response.json({
            generatedAt: data.generatedAt,
            day: data.today,
            landedWork: data.todaySummary.landedWork,
            landedLines: data.todaySummary.landedLines,
            repos: data.todaySummary.repos,
            prs: data.todaySummary.prs,
            streak: data.streak,
            weekSoFar: data.weekSoFar,
          })
        } catch (error) {
          return Response.json({ error: errorMessage(error) }, { status: 500 })
        }
      },
    },
  },
})
