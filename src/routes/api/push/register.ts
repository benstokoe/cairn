import { createFileRoute } from '@tanstack/react-router'
import { SESSION_EXPIRED_COPY } from '~/lib/auth'
import { apnsCredentials, missingApnsSecrets } from '~/server/apns'
import { errorMessage, isSessionExpiredError } from '~/server/fns'
import {
  normalizeDeviceId,
  normalizePushEnvironment,
  normalizePushToken,
  registerPushDevice,
  unregisterPushDevice,
} from '~/server/push-store'
import { clearSessionCookie, sessionFromCookieHeader } from '~/server/session'
import { resolveSessionLogin } from '~/server/session-login'

async function parseBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json()
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function pushStatus(devices: number) {
  return {
    ok: true,
    configured: apnsCredentials() !== null,
    missing: missingApnsSecrets(),
    devices,
  }
}

export const Route = createFileRoute('/api/push/register')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
        const body = await parseBody(request)
        const token = normalizePushToken(body.token)
        if (!token) {
          return Response.json({ error: 'APNs token must be a hex string.' }, { status: 400 })
        }
        const rawDeviceId = body.deviceId === undefined ? 'default' : body.deviceId
        const deviceId = normalizeDeviceId(rawDeviceId)
        if (!deviceId) {
          return Response.json(
            { error: 'deviceId must be 1–128 characters of letters, numbers, dot, dash or underscore.' },
            { status: 400 },
          )
        }
        const environment = normalizePushEnvironment(body.environment)
        try {
          const login = await resolveSessionLogin(session)
          const registration = await registerPushDevice({
            login,
            githubToken: session.token,
            deviceId,
            token,
            environment,
          })
          return Response.json(pushStatus(registration.devices.length))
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
      DELETE: async ({ request }) => {
        const session = await sessionFromCookieHeader(request.headers.get('cookie'))
        if (!session) return Response.json({ error: 'Not signed in' }, { status: 401 })
        const body = await parseBody(request)
        const url = new URL(request.url)
        const rawDeviceId = body.deviceId ?? url.searchParams.get('deviceId') ?? 'default'
        const deviceId = normalizeDeviceId(rawDeviceId)
        if (!deviceId) {
          return Response.json(
            { error: 'deviceId must be 1–128 characters of letters, numbers, dot, dash or underscore.' },
            { status: 400 },
          )
        }
        try {
          const login = await resolveSessionLogin(session)
          const { registration, removed } = await unregisterPushDevice(login, deviceId)
          return Response.json({
            ...pushStatus(registration?.devices.length ?? 0),
            removed,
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
