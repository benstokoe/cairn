import { createFileRoute } from '@tanstack/react-router'
import { SESSION_EXPIRED_COPY } from '~/lib/auth'
import { toDayString } from '~/lib/domain'
import { recordCheckin } from '~/server/checkins'
import { errorMessage, isSessionExpiredError } from '~/server/fns'
import { viewerLogin } from '~/server/github'
import { clearSessionCookie, sessionFromCookieHeader } from '~/server/session'

export const Route = createFileRoute('/api/checkin')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
        try {
          const login = await viewerLogin(session.token)
          const day = toDayString(new Date())
          const result = await recordCheckin(login, day)
          return Response.json({
            day: result.day,
            checkedIn: true,
            checkedInAt: result.checkedInAt,
            created: result.created,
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
