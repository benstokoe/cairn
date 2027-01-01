import { createHmac } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_STREAK_CONFIG } from '~/lib/streak'
import { readPersisted, writePersisted } from './cache'
import { type DashboardData, readSnapshot, writeSnapshot } from './dashboard'
import { handleGitHubWebhook, invalidateMergedPull, verifyGitHubSignature } from './github-webhook'
import { recordTrackedRepos } from './tracked-store'

let dir = ''
const SECRET = 'webhook-test-secret'

function fixture(): DashboardData {
  return {
    generatedAt: '2026-12-31T12:00:00.000Z',
    today: '2026-12-31',
    gridStart: '2026-10-05',
    timeZone: 'Europe/London',
    timeZoneLabel: 'London',
    streakConfig: DEFAULT_STREAK_CONFIG,
    days: [],
    weeks: [],
    todaySummary: { day: '2026-12-31', landedWork: 0, landedLines: 0, repos: [], prs: [] },
    streak: 0,
    weekSoFar: { days: [], landedWork: 0, landedLines: 0 },
    repoTotals: [],
    overall: { landedWork: 0, landedLines: 0 },
    trackedRepos: [],
    publicRepos: [],
    goal: { target: 20, landedWork: 0 },
    repoGoals: [],
  }
}

function signature(payload: string, secret = SECRET): string {
  return `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`
}

function webhookRequest(event: string, body: string, signed = true): Request {
  return new Request('https://cairn.test/api/github/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': event,
      ...(signed ? { 'x-hub-signature-256': signature(body) } : {}),
    },
    body,
  })
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-webhook-'))
  process.env.CAIRN_CACHE_DIR = dir
  process.env.GITHUB_WEBHOOK_SECRET = SECRET
  delete process.env.CAIRN_KV
})

afterEach(async () => {
  delete process.env.CAIRN_CACHE_DIR
  delete process.env.GITHUB_WEBHOOK_SECRET
  delete process.env.CAIRN_KV
  await fs.rm(dir, { recursive: true, force: true })
})

describe('GitHub webhook', () => {
  it('checks method, secret and signature', async () => {
    const get = await handleGitHubWebhook(
      new Request('https://cairn.test/api/github/webhook', { method: 'GET' }),
    )
    expect(get.status).toBe(405)

    delete process.env.GITHUB_WEBHOOK_SECRET
    const unconfigured = await handleGitHubWebhook(webhookRequest('ping', '{}'))
    expect(unconfigured.status).toBe(500)
    process.env.GITHUB_WEBHOOK_SECRET = SECRET

    const bad = await handleGitHubWebhook(webhookRequest('ping', '{}', false))
    expect(bad.status).toBe(401)
    expect(await bad.json()).toEqual({ error: 'Invalid signature' })

    const signatureBody = '{"zen":"keep it logically awesome"}'
    expect(await verifyGitHubSignature(signatureBody, signature(signatureBody), SECRET)).toBe(true)
    expect(await verifyGitHubSignature(signatureBody, signature(signatureBody, 'wrong'), SECRET)).toBe(false)
    expect(await verifyGitHubSignature(signatureBody, null, SECRET)).toBe(false)
    expect(await verifyGitHubSignature(signatureBody, 'sha256=not-hex', SECRET)).toBe(false)
  })

  it('answers pings, ignores unrelated events and rejects invalid JSON', async () => {
    const ping = await handleGitHubWebhook(webhookRequest('ping', '{}'))
    expect(ping.status).toBe(200)
    expect(await ping.json()).toEqual({ ok: true, event: 'ping' })

    const issues = await handleGitHubWebhook(webhookRequest('issues', '{}'))
    expect(await issues.json()).toEqual({ ok: true, ignored: true })

    const closedUnmerged = await handleGitHubWebhook(
      webhookRequest(
        'pull_request',
        JSON.stringify({
          action: 'closed',
          repository: { full_name: 'org/repo' },
          pull_request: { merged: false },
        }),
      ),
    )
    expect(await closedUnmerged.json()).toEqual({ ok: true, ignored: true })

    const invalid = await handleGitHubWebhook(webhookRequest('pull_request', '{not json'))
    expect(invalid.status).toBe(400)
  })

  it('invalidates only logins tracking the repo or its owner', async () => {
    await recordTrackedRepos('alice', ['org/repo'])
    await recordTrackedRepos('carol', ['org/other'])
    await recordTrackedRepos('bob', ['other/repo'])
    for (const login of ['alice', 'carol', 'bob']) {
      await writePersisted(`repos:v3:${login}`, { login }, 60_000)
      await writeSnapshot(fixture(), login)
    }
    await writePersisted('repo:v3:alice:org/repo', { ok: true }, 60_000)
    await writePersisted('pulls:v3:alice:org/repo', { ok: true }, 60_000)
    await writePersisted('pulls:v3:bob:other/repo', { ok: true }, 60_000)

    const payload = JSON.stringify({
      action: 'closed',
      repository: { full_name: 'org/repo' },
      pull_request: { merged: true },
    })
    const response = await handleGitHubWebhook(webhookRequest('pull_request', payload))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, invalidated: true, repo: 'org/repo' })

    for (const key of [
      'repos:v3:alice',
      'repo:v3:alice:org/repo',
      'pulls:v3:alice:org/repo',
      'repos:v3:carol',
    ]) {
      expect(await readPersisted(key)).toBeNull()
    }
    expect(await readSnapshot('alice')).toBeNull()
    expect(await readSnapshot('carol')).toBeNull()
    expect(await readPersisted('repos:v3:bob')).toEqual({ login: 'bob' })
    expect(await readPersisted('pulls:v3:bob:other/repo')).toEqual({ ok: true })
    expect(await readSnapshot('bob')).not.toBeNull()
  })

  it('returns matched logins from invalidateMergedPull and ignores empty repos', async () => {
    await recordTrackedRepos('dave', ['empty/repo'])
    expect(await invalidateMergedPull('')).toEqual([])
    expect(await invalidateMergedPull('empty/repo')).toEqual(['dave'])
    expect(await invalidateMergedPull('nobody/none')).toEqual([])
  })
})
