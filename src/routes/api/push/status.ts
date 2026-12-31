import { createFileRoute } from '@tanstack/react-router'
import { SESSION_EXPIRED_COPY } from '~/lib/auth'
import { apnsCredentials, missingApnsSecrets } from '~/server/apns'
import { errorMessage, isSessionExpiredError } from '~/server/fns'
import { readPushRegistration } from '~/server/push-store'
import { clearSessionCookie, sessionFromCookieHeader } from '~/server/session'
import { resolveSessionLogin } from '~/server/session-login'

export const Route = createFileRoute('/api/push/status')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
        try {
          const login = await resolveSessionLogin(session)
          const registration = await readPushRegistration(login)
          return Response.json({
            configured: apnsCredentials() !== null,
            missing: missingApnsSecrets(),
            devices: registration?.devices.length ?? 0,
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
