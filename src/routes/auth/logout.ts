import { createFileRoute } from '@tanstack/react-router'
import { clearSessionCookie } from '~/server/session'

function logoutResponse(): Response {
  const headers = new Headers()
  headers.set('Location', '/login')
  headers.append('Set-Cookie', clearSessionCookie())
  return new Response(null, { status: 302, headers })
}

export const Route = createFileRoute('/auth/logout')({
  server: {
    handlers: {
      GET: async () => logoutResponse(),
      POST: async () => logoutResponse(),
    },
  },
})
