import { createFileRoute } from '@tanstack/react-router'
import { SESSION_EXPIRED_COPY } from '~/lib/auth'
import { readCheckins } from '~/server/checkins'
import { loadDashboard } from '~/server/dashboard'
import { errorMessage, isSessionExpiredError } from '~/server/fns'
import { clearSessionCookie, sessionFromCookieHeader } from '~/server/session'
import { resolveSessionLogin } from '~/server/session-login'
import { widgetTodayResponse } from '~/server/widget'

export const Route = createFileRoute('/api/today')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
        try {
          const login = await resolveSessionLogin(session)
          const data = await loadDashboard(session.token, new Date(), { login })
          const checkins = await readCheckins(login)
          return Response.json(widgetTodayResponse(data, checkins))
        } catch (error) {
          if (isSessionExpiredError(error)) {
            return Response.json(
              { error: SESSION_EXPIRED_COPY },
              { status: 401, headers: { 'Set-Cookie': clearSessionCookie() } },
            )
          }
          return Response.json(
            { error: errorMessage(error).split(session.token).join('[redacted]') },
            { status: 500 },
          )
        }
      },
    },
  },
})
