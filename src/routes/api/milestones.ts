import { createFileRoute } from '@tanstack/react-router'
import { SESSION_EXPIRED_COPY } from '~/lib/auth'
import { errorMessage, isSessionExpiredError } from '~/server/fns'
import { loadMilestones } from '~/server/milestones'
import { clearSessionCookie, sessionFromCookieHeader } from '~/server/session'

export const Route = createFileRoute('/api/milestones')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
        try {
          const data = await loadMilestones(session.token)
          return Response.json(data)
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
