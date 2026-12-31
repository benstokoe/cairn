import { createFileRoute, redirect } from '@tanstack/react-router'
import { SESSION_EXPIRED_COPY, SESSION_EXPIRED_ERROR } from '~/lib/auth'
import { shareMeta } from '~/lib/meta'
import { getAuthInfo } from '~/server/fns'
import opsCss from '~/styles/ops.css?url'

const ERROR_COPY: Record<string, string> = {
  config: 'GitHub sign-in is not configured on this server.',
  state: 'That sign-in link expired or was tampered with. Try again.',
  token: 'GitHub did not return an access token. Try again.',
  exchange: 'Could not reach GitHub to finish sign-in. Try again.',
  [SESSION_EXPIRED_ERROR]: SESSION_EXPIRED_COPY,
}

export const Route = createFileRoute('/login')({
  head: () => ({
    meta: shareMeta('Sign in', 'A private dashboard for how much software you have shipped.', 'today.png'),
    links: [{ rel: 'stylesheet', href: opsCss }],
  }),
  validateSearch: (search: Record<string, unknown>): { error?: string } => {
    const error = search.error
    return typeof error === 'string' && error in ERROR_COPY ? { error } : {}
  },
  loader: async () => {
    const info = await getAuthInfo()
    if (info.authenticated) throw redirect({ to: '/' })
    return info
  },
  component: LoginPage,
})

function LoginPage() {
  const info = Route.useLoaderData()
  const { error } = Route.useSearch()

  return (
    <div className="ops ops-login">
      <main className="ops-login-wrap">
        <section className="ops-login-card">
          <img className="ops-login-mark" src="/cairn-mark.svg" alt="" width={72} height={72} />
          <h1 className="ops-login-title">Sign in to Cairn</h1>
          <p className="ops-login-sub">
            Cairn reads the pull requests you merged on GitHub and turns them into a calm view of what you
            shipped.
          </p>

          {error ? (
            <p className="ops-login-error" role="alert">
              {ERROR_COPY[error]}
            </p>
          ) : null}

          {info.configured ? (
            <a className="ops-login-btn" href="/auth/login">
              Sign in with GitHub
            </a>
          ) : (
            <p className="ops-login-error" role="alert">
              GitHub sign-in is not available right now. Try again later.
            </p>
          )}

          <p className="ops-login-note">
            Each account sees only its own GitHub data. Cairn only reads the pull requests you merged and
            never writes to GitHub.
          </p>
        </section>
      </main>
    </div>
  )
}
