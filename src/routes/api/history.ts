import { createFileRoute } from '@tanstack/react-router'
import { SESSION_EXPIRED_COPY } from '~/lib/auth'
import { loadDashboard } from '~/server/dashboard'
import { errorMessage, isSessionExpiredError } from '~/server/fns'
import { clearSessionCookie, sessionFromCookieHeader } from '~/server/session'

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
            timeZone: data.timeZone,
            timeZoneLabel: data.timeZoneLabel,
            streakConfig: data.streakConfig,
            gridStart: data.gridStart,
            days: data.days,
            weeks: data.weeks,
            repoTotals: data.repoTotals,
            overall: data.overall,
            streak: data.streak,
          })
        } catch (error) {
          if (isSessionExpiredError(error)) {
            return Response.json(
              { error: SESSION_EXPIRED_COPY },
              { status: 401, headers: { 'Set-Cookie': clearSessionCookie() } },
            )
          }
          return Response.json({ error: errorMessage(error) }, { status: 500 })
        }
      },
    },
  },
})
