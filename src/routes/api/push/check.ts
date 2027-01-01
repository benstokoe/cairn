import { createFileRoute } from '@tanstack/react-router'
import { SESSION_EXPIRED_COPY } from '~/lib/auth'
import { errorMessage, isSessionExpiredError } from '~/server/fns'
import { evaluatePushForLogin } from '~/server/push-service'
import { clearSessionCookie, sessionFromCookieHeader } from '~/server/session'
import { resolveSessionLogin } from '~/server/session-login'

export const Route = createFileRoute('/api/push/check')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
        try {
          const login = await resolveSessionLogin(session)
          const summary = await evaluatePushForLogin(login)
          return Response.json({
            configured: summary.configured,
            skipped: summary.skipped ?? null,
            events: summary.events,
            sent: summary.sent,
            removedDevices: summary.removedDevices,
            errors: summary.errors,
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
