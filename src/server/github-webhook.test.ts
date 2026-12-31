import { createHmac } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cached, readPersisted, writePersisted } from './cache'
import type { DashboardData } from './dashboard'
import { handleGitHubWebhook, verifyGitHubSignature } from './github-webhook'
import { runWithRequestScope } from './request-scope'

const SECRET = 'test-webhook-secret'
const WEBHOOK_PATH = '/api/github/webhook'

let dir = ''
let previousSecret: string | undefined

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-webhook-'))
  process.env.CAIRN_CACHE_DIR = dir
  previousSecret = process.env.GITHUB_WEBHOOK_SECRET
  process.env.GITHUB_WEBHOOK_SECRET = SECRET
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  if (previousSecret === undefined) delete process.env.GITHUB_WEBHOOK_SECRET
  else process.env.GITHUB_WEBHOOK_SECRET = previousSecret
  await fs.rm(dir, { recursive: true, force: true })
})

function sign(payload: string, secret = SECRET): string {
  return `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`
}

function mergedPayload(repo = 'benstokoe/cairn', merged = true): string {
  return JSON.stringify({
    action: 'closed',
    repository: { full_name: repo },
    pull_request: { merged, number: 12 },
  })
}

function webhookRequest(
  payload: string,
  options: { signature?: string | null; event?: string; method?: string } = {},
): Request {
  const headers = new Headers({ 'content-type': 'application/json' })
  if (options.signature !== null) {
    headers.set('x-hub-signature-256', options.signature ?? sign(payload))
  }
  if (options.event !== undefined) headers.set('x-github-event', options.event)
  return new Request(`https://cairn.example${WEBHOOK_PATH}`, {
    method: options.method ?? 'POST',
    headers,
    body: options.method === 'GET' ? undefined : payload,
  })
}

describe('GitHub webhook signature verification', () => {
  it('accepts a valid sha256 signature', async () => {
    const payload = mergedPayload('benstokoe/other')
    expect(await verifyGitHubSignature(payload, sign(payload), SECRET)).toBe(true)
  })

  it('rejects an invalid signature', async () => {
    const payload = mergedPayload('benstokoe/other')
    expect(await verifyGitHubSignature(payload, `sha256=${'0'.repeat(64)}`, SECRET)).toBe(false)
    expect(await verifyGitHubSignature(payload, sign(payload, 'wrong-secret'), SECRET)).toBe(false)
  })

  it('rejects a missing or malformed signature header', async () => {
    const payload = mergedPayload('benstokoe/other')
    expect(await verifyGitHubSignature(payload, null, SECRET)).toBe(false)
    expect(await verifyGitHubSignature(payload, '', SECRET)).toBe(false)
    expect(await verifyGitHubSignature(payload, 'sha1=deadbeef', SECRET)).toBe(false)
    expect(await verifyGitHubSignature(payload, 'sha256=short', SECRET)).toBe(false)
  })

  it('returns 401 for invalid and missing signatures without touching caches', async () => {
    const key = `pulls:benstokoe/webhook-unauthorized-${Date.now()}`
    await writePersisted(key, 'cached-pulls', 60_000)

    const invalid = await handleGitHubWebhook(
      webhookRequest(mergedPayload('benstokoe/webhook-unauthorized'), {
        signature: `sha256=${'a'.repeat(64)}`,
        event: 'pull_request',
      }),
    )
    expect(invalid.status).toBe(401)
    expect(await readPersisted(key)).toBe('cached-pulls')

    const missing = await handleGitHubWebhook(
      webhookRequest(mergedPayload('benstokoe/webhook-unauthorized'), {
        signature: null,
        event: 'pull_request',
      }),
    )
    expect(missing.status).toBe(401)
    expect(await readPersisted(key)).toBe('cached-pulls')
  })

  it('returns 500 when the webhook secret is not configured', async () => {
    delete process.env.GITHUB_WEBHOOK_SECRET
    const response = await handleGitHubWebhook(
      webhookRequest(mergedPayload('benstokoe/other'), { event: 'pull_request' }),
    )
    expect(response.status).toBe(500)
  })
})

describe('GitHub webhook invalidation', () => {
  it('invalidates cached pulls and the dashboard snapshot for a merged PR', async () => {
    const repo = 'benstokoe/cairn'
    const pullKey = `pulls:${repo}`
    const snapshotKey = 'dashboard-snapshot'
    const snapshot = { today: '2026-12-31', trackedRepos: [repo] } as DashboardData

    await writePersisted(pullKey, [{ number: 11, mergedAt: '2026-12-30T10:00:00.000Z' }], 60_000)
    await writePersisted(snapshotKey, snapshot, 60_000)
    expect(await readPersisted(pullKey)).not.toBeNull()

    const response = await handleGitHubWebhook(webhookRequest(mergedPayload(repo), { event: 'pull_request' }))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, invalidated: true, repo })

    expect(await readPersisted(pullKey)).toBeNull()
    expect(await readPersisted(snapshotKey)).toBeNull()

    let fetches = 0
    const fresh = await runWithRequestScope(
      () =>
        cached(pullKey, { ttlMs: 60_000 }, async () => {
          fetches += 1
          return [{ number: 12, mergedAt: '2026-12-31T09:00:00.000Z' }]
        }),
      { waitUntil: () => {} },
    )
    expect(fetches).toBe(1)
    expect(fresh).toEqual([{ number: 12, mergedAt: '2026-12-31T09:00:00.000Z' }])
  })

  it('ignores a closed unmerged PR and leaves caches intact', async () => {
    const repo = 'benstokoe/cairn'
    const pullKey = `pulls:${repo}`
    const snapshotKey = 'dashboard-snapshot'
    await writePersisted(pullKey, 'cached-pulls', 60_000)
    await writePersisted(snapshotKey, { today: '2026-12-31' }, 60_000)

    const response = await handleGitHubWebhook(
      webhookRequest(mergedPayload(repo, false), { event: 'pull_request' }),
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, ignored: true })
    expect(await readPersisted(pullKey)).toBe('cached-pulls')
    expect(await readPersisted(snapshotKey)).toEqual({ today: '2026-12-31' })
  })

  it('ignores non-merge and non-pull_request events', async () => {
    const key = 'pulls:benstokoe/cairn'
    await writePersisted(key, 'cached-pulls', 60_000)

    const opened = await handleGitHubWebhook(
      webhookRequest(JSON.stringify({ action: 'opened', repository: { full_name: 'benstokoe/cairn' } }), {
        event: 'pull_request',
      }),
    )
    expect(opened.status).toBe(200)
    expect(await opened.json()).toEqual({ ok: true, ignored: true })

    const push = await handleGitHubWebhook(
      webhookRequest(JSON.stringify({ ref: 'refs/heads/main' }), { event: 'push' }),
    )
    expect(push.status).toBe(200)
    expect(await push.json()).toEqual({ ok: true, ignored: true })

    const ping = await handleGitHubWebhook(
      webhookRequest(JSON.stringify({ zen: 'Keep it logically awesome.' }), { event: 'ping' }),
    )
    expect(ping.status).toBe(200)
    expect(await ping.json()).toEqual({ ok: true, event: 'ping' })

    expect(await readPersisted(key)).toBe('cached-pulls')
  })

  it('returns 400 for invalid JSON and 405 for non-POST requests', async () => {
    const badJson = await handleGitHubWebhook(webhookRequest('{not json', { event: 'pull_request' }))
    expect(badJson.status).toBe(400)

    const get = await handleGitHubWebhook(webhookRequest('', { event: 'pull_request', method: 'GET' }))
    expect(get.status).toBe(405)
  })
})
