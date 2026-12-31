import { createFileRoute } from '@tanstack/react-router'
import { parseCookies, STATE_COOKIE } from '~/lib/auth'
import { recordGitHubToken } from '~/server/github-token'
import { exchangeCodeForToken } from '~/server/oauth'
import {
  callbackUrl,
  clearStateCookie,
  cookieHeaderFrom,
  createSessionCookie,
  createSessionValue,
  oauthConfig,
} from '~/server/session'

function fail(reason: string): Response {
  const headers = new Headers()
  headers.set('Location', `/login?error=${reason}`)
  headers.append('Set-Cookie', clearStateCookie())
  return new Response(null, { status: 302, headers })
}

export const Route = createFileRoute('/auth/callback')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const config = oauthConfig()
        if (config.missing.length > 0) return fail('config')

        const cookies = parseCookies(cookieHeaderFrom(request.headers))
        const savedState = cookies[STATE_COOKIE]
        const state = url.searchParams.get('state')
        const code = url.searchParams.get('code')
        if (!code || !state || !savedState || state !== savedState) return fail('state')

        let token: string | null = null
        try {
          token = await exchangeCodeForToken({
            code,
            redirectUri: callbackUrl(request.url),
            clientId: config.clientId,
            clientSecret: config.clientSecret,
            oauthBase: config.oauthBase,
          })
        } catch (error) {
          console.error('cairn: token exchange failed', error)
          return fail('exchange')
        }
        if (!token) return fail('token')
        try {
          await recordGitHubToken(token)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          console.warn(
            `cairn: could not store GitHub token for nightly snapshot: ${message.split(token).join('[redacted]')}`,
          )
        }

        const headers = new Headers()
        if (state.endsWith('.app')) {
          const target = new URL('cairn://auth')
          target.searchParams.set('session', await createSessionValue(token))
          headers.set('Location', target.toString())
        } else {
          headers.set('Location', '/')
          headers.append('Set-Cookie', await createSessionCookie(token))
        }
        headers.append('Set-Cookie', clearStateCookie())
        return new Response(null, { status: 302, headers })
      },
    },
  },
})
