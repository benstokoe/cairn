import fs from 'node:fs/promises'
import path from 'node:path'
import type { SlackFrequency } from '~/lib/slack'
import { cacheDir } from './config'
import { kvStore } from './kv'
import { normalizeLogin } from './token-store'

export const SLACK_CONFIG_KEY = 'cairn:slack:config'
export const SLACK_LAST_SENT_KEY = 'cairn:slack:last-sent'
export const SLACK_CONFIG_PREFIX = 'cairn:slack:config:'
export const SLACK_LAST_SENT_PREFIX = 'cairn:slack:last-sent:'
const GITHUB_TOKEN_KEY = 'cairn:github-token'

export type SlackConfig = {
  webhookUrl: string
  frequency: SlackFrequency
  enabled: boolean
  updatedAt: string
}

export type SlackLastSent = {
  marker: string
  period: SlackFrequency
  sentAt: string
}

function cacheFile(fileName: string): string {
  return path.join(cacheDir(), fileName)
}

function loginKey(login: string): string {
  return normalizeLogin(login)
}

function safeLogin(login: string): string {
  return loginKey(login).replace(/[^a-z0-9._-]/g, '_') || 'unknown'
}

function normalizeConfig(raw: unknown): SlackConfig | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const webhookUrl = typeof value.webhookUrl === 'string' ? value.webhookUrl.trim() : ''
  if (!webhookUrl) return null
  return {
    webhookUrl,
    frequency: value.frequency === 'weekly' ? 'weekly' : 'daily',
    enabled: value.enabled !== false,
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date(0).toISOString(),
  }
}

function normalizeLastSent(raw: unknown): SlackLastSent | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const marker = typeof value.marker === 'string' ? value.marker.trim() : ''
  if (!marker) return null
  return {
    marker,
    period: value.period === 'weekly' ? 'weekly' : 'daily',
    sentAt: typeof value.sentAt === 'string' ? value.sentAt : '',
  }
}

function parseToken(raw: unknown): string | null {
  if (typeof raw === 'string') {
    const token = raw.trim()
    return token || null
  }
  if (raw && typeof raw === 'object') {
    const token = (raw as { token?: unknown }).token
    if (typeof token === 'string' && token.trim()) return token.trim()
  }
  return null
}

async function readJson(key: string, file: string): Promise<unknown> {
  const kv = await kvStore()
  if (kv) {
    try {
      const raw = await kv.get(key)
      if (raw) return JSON.parse(raw)
    } catch (error) {
      console.warn(`cairn: ${key} read from KV failed: ${(error as Error).message}`)
    }
  }
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'))
  } catch {
    return null
  }
}

async function writeJson(key: string, file: string, value: unknown, mode?: number): Promise<void> {
  const kv = await kvStore()
  if (kv) {
    await kv.put(key, JSON.stringify(value))
    return
  }
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify(value, null, 2), mode ? { mode } : undefined)
  if (mode) await fs.chmod(file, mode).catch(() => {})
}

export async function readSlackConfig(): Promise<SlackConfig | null> {
  return normalizeConfig(await readJson(SLACK_CONFIG_KEY, cacheFile('slack-config.json')))
}

export async function writeSlackConfig(config: SlackConfig): Promise<void> {
  await writeJson(SLACK_CONFIG_KEY, cacheFile('slack-config.json'), normalizeConfig(config), 0o600)
}

export async function readSlackLastSent(): Promise<SlackLastSent | null> {
  return normalizeLastSent(await readJson(SLACK_LAST_SENT_KEY, cacheFile('slack-last-sent.json')))
}

export async function writeSlackLastSent(entry: SlackLastSent): Promise<void> {
  await writeJson(SLACK_LAST_SENT_KEY, cacheFile('slack-last-sent.json'), normalizeLastSent(entry), 0o600)
}

export async function storedGitHubToken(): Promise<string | null> {
  return parseToken(await readJson(GITHUB_TOKEN_KEY, cacheFile('github-token.json')))
}

export async function readSlackConfigFor(login: string): Promise<SlackConfig | null> {
  const key = loginKey(login)
  return normalizeConfig(
    await readJson(`${SLACK_CONFIG_PREFIX}${key}`, cacheFile(`slack-config-${safeLogin(key)}.json`)),
  )
}

export async function writeSlackConfigFor(login: string, config: SlackConfig): Promise<void> {
  const key = loginKey(login)
  await writeJson(
    `${SLACK_CONFIG_PREFIX}${key}`,
    cacheFile(`slack-config-${safeLogin(key)}.json`),
    normalizeConfig(config),
    0o600,
  )
}

export async function readSlackLastSentFor(login: string): Promise<SlackLastSent | null> {
  const key = loginKey(login)
  return normalizeLastSent(
    await readJson(`${SLACK_LAST_SENT_PREFIX}${key}`, cacheFile(`slack-last-sent-${safeLogin(key)}.json`)),
  )
}

export async function writeSlackLastSentFor(login: string, entry: SlackLastSent): Promise<void> {
  const key = loginKey(login)
  await writeJson(
    `${SLACK_LAST_SENT_PREFIX}${key}`,
    cacheFile(`slack-last-sent-${safeLogin(key)}.json`),
    normalizeLastSent(entry),
    0o600,
  )
}

export async function migrateLegacySlackConfig(login: string): Promise<boolean> {
  const existing = await readSlackConfigFor(login)
  if (!existing) {
    const legacy = await readSlackConfig()
    if (legacy) await writeSlackConfigFor(login, legacy)
  }
  if (!(await readSlackLastSentFor(login))) {
    const legacyLast = await readSlackLastSent()
    if (legacyLast) await writeSlackLastSentFor(login, legacyLast)
  }
  return Boolean(await readSlackConfigFor(login))
}
