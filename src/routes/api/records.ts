import { createFileRoute } from '@tanstack/react-router'
import { SESSION_EXPIRED_COPY } from '~/lib/auth'
import { newRecords, personalRecords } from '~/lib/records'
import { loadAllTime } from '~/server/alltime'
import { errorMessage, isSessionExpiredError } from '~/server/fns'
import { clearSessionCookie, sessionFromCookieHeader } from '~/server/session'
import { resolveSessionLogin } from '~/server/session-login'

export const Route = createFileRoute('/api/records')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
        try {
          const login = await resolveSessionLogin(session)
          const data = await loadAllTime(session.token, new Date(), { login })
          const input = {
            today: data.today,
            earliestDay: data.earliestDay,
            days: data.days,
            weeks: data.weeks,
          }
          return Response.json({
            today: data.today,
            earliestDay: data.earliestDay,
            personalRecords: personalRecords(input),
            newRecords: newRecords(input),
          })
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
