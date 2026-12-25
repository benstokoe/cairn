import { createFileRoute } from '@tanstack/react-router'
import { randomState } from '~/lib/auth'
import { callbackUrl, createStateCookie, oauthConfig } from '~/server/session'

export const Route = createFileRoute('/auth/login')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const config = oauthConfig()
        if (config.missing.length > 0) {
          return new Response(null, { status: 302, headers: { Location: '/login?error=config' } })
        }
        const app = new URL(request.url).searchParams.get('app') === '1'
        const state = app ? `${randomState()}.app` : randomState()
        const authorize = new URL(`${config.oauthBase}/login/oauth/authorize`)
        authorize.searchParams.set('client_id', config.clientId)
        authorize.searchParams.set('redirect_uri', callbackUrl(request.url))
        authorize.searchParams.set('scope', 'repo read:user')
        authorize.searchParams.set('state', state)
        const headers = new Headers()
        headers.set('Location', authorize.toString())
        headers.append('Set-Cookie', createStateCookie(state))
        return new Response(null, { status: 302, headers })
      },
    },
  },
})
