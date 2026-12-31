import { clearAllTimeMemo } from './alltime'
import {
  bumpMergedGeneration,
  invalidatePersisted,
  mergedGeneration,
  pullCacheKey,
  snapshotCacheKey,
} from './cache'
import { clearDashboardMemo } from './dashboard'
import { clearYearMemo } from './year'

const encoder = new TextEncoder()

type PullRequestWebhookPayload = {
  action?: string
  repository?: { full_name?: string }
  pull_request?: { merged?: boolean }
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store' },
  })
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

async function hmacHex(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload))
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function verifyGitHubSignature(
  payload: string,
  signatureHeader: string | null | undefined,
  secret: string,
): Promise<boolean> {
  if (!secret || !signatureHeader) return false
  const match = /^sha256=([0-9a-f]{64})$/i.exec(signatureHeader.trim())
  if (!match) return false
  const expected = await hmacHex(payload, secret)
  return safeEqual(expected, match[1].toLowerCase())
}

export async function invalidateMergedPull(repoFullName: string): Promise<void> {
  const generation = await mergedGeneration()
  clearDashboardMemo()
  clearAllTimeMemo()
  clearYearMemo()
  await Promise.all([
    invalidatePersisted(pullCacheKey(repoFullName, generation)),
    invalidatePersisted(pullCacheKey(repoFullName, null)),
    invalidatePersisted(snapshotCacheKey(generation)),
    invalidatePersisted(snapshotCacheKey(null)),
  ])
  await bumpMergedGeneration()
}

export function webhookSecret(): string | null {
  const secret = process.env.GITHUB_WEBHOOK_SECRET?.trim()
  return secret || null
}

export async function handleGitHubWebhook(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  const secret = webhookSecret()
  if (!secret) {
    return json({ error: 'GITHUB_WEBHOOK_SECRET is not configured' }, 500)
  }

  const body = await request.text()
  const signature = request.headers.get('x-hub-signature-256')
  if (!(await verifyGitHubSignature(body, signature, secret))) {
    return json({ error: 'Invalid signature' }, 401)
  }

  const event = request.headers.get('x-github-event')?.trim().toLowerCase() ?? ''
  if (event === 'ping') {
    return json({ ok: true, event: 'ping' })
  }
  if (event !== 'pull_request') {
    return json({ ok: true, ignored: true })
  }

  let payload: PullRequestWebhookPayload
  try {
    payload = JSON.parse(body) as PullRequestWebhookPayload
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }

  const repo = payload.repository?.full_name
  if (
    payload.action !== 'closed' ||
    payload.pull_request?.merged !== true ||
    typeof repo !== 'string' ||
    !repo.trim()
  ) {
    return json({ ok: true, ignored: true })
  }

  await invalidateMergedPull(repo.trim())
  return json({ ok: true, invalidated: true, repo: repo.trim() })
}
