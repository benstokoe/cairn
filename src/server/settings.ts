import fs from 'node:fs/promises'
import path from 'node:path'
import { normalizeGoal, type RepoGoal } from '~/lib/goals'
import { DEFAULT_STREAK_CONFIG, normalizeStreakConfig, type StreakConfig } from '~/lib/streak'
import { cacheDir } from './config'

export type RepoPreference = {
  hidden?: boolean
  displayName?: string
  goal?: RepoGoal
}

export type SettingsStore = {
  repos: Record<string, RepoPreference>
  streak?: StreakConfig
}

const SETTINGS_KEY = 'cairn:settings'

export type KvStore = {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
}

function isKv(value: unknown): value is KvStore {
  return (
    Boolean(value) &&
    typeof (value as KvStore).get === 'function' &&
    typeof (value as KvStore).put === 'function'
  )
}

export async function kvStore(): Promise<KvStore | null> {
  try {
    const fromProcess = (process.env as Record<string, unknown> | undefined)?.CAIRN_KV
    if (isKv(fromProcess)) return fromProcess
  } catch {
    // no process.env on Workers
  }
  try {
    const specifier = ['cloudflare', 'workers'].join(':')
    const mod = (await import(/* @vite-ignore */ specifier)) as { env?: Record<string, unknown> }
    const binding = mod.env?.CAIRN_KV
    if (isKv(binding)) return binding
  } catch {
    // not running on Workers
  }
  return null
}

function userKey(login: string): string {
  return login.trim().toLowerCase()
}

function settingsFile(login: string): string {
  const safe = userKey(login).replace(/[^a-z0-9-]+/g, '') || 'default'
  return path.join(cacheDir(), `settings-${safe}.json`)
}

function normalizePreference(value: unknown): RepoPreference {
  const pref: RepoPreference = {}
  if (!value || typeof value !== 'object') return pref
  if ((value as RepoPreference).hidden) pref.hidden = true
  const rawName = (value as RepoPreference).displayName
  const name = typeof rawName === 'string' ? rawName.trim() : ''
  if (name) pref.displayName = name
  const goal = normalizeGoal((value as RepoPreference).goal)
  if (goal) pref.goal = goal
  return pref
}

function normalizeStore(raw: unknown): SettingsStore {
  const repos: Record<string, RepoPreference> = {}
  const source = raw && typeof raw === 'object' ? (raw as SettingsStore).repos : undefined
  if (source && typeof source === 'object') {
    for (const [key, value] of Object.entries(source)) {
      const pref = normalizePreference(value)
      if (pref.hidden || pref.displayName || pref.goal) repos[key.toLowerCase()] = pref
    }
  }
  const store: SettingsStore = { repos }
  const streak = raw && typeof raw === 'object' ? (raw as SettingsStore).streak : undefined
  if (streak && typeof streak === 'object') store.streak = normalizeStreakConfig(streak)
  return store
}

export async function readSettings(login: string): Promise<SettingsStore> {
  const kv = await kvStore()
  if (kv) {
    try {
      const raw = await kv.get(`${SETTINGS_KEY}:${userKey(login)}`)
      return raw ? normalizeStore(JSON.parse(raw)) : { repos: {} }
    } catch (error) {
      console.warn(`cairn: settings read from KV failed: ${(error as Error).message}`)
    }
  }
  try {
    const raw = await fs.readFile(settingsFile(login), 'utf8')
    return normalizeStore(JSON.parse(raw))
  } catch {
    return { repos: {} }
  }
}

export async function writeSettings(login: string, store: SettingsStore): Promise<void> {
  const normalized = normalizeStore(store)
  const kv = await kvStore()
  if (kv) {
    await kv.put(`${SETTINGS_KEY}:${userKey(login)}`, JSON.stringify(normalized))
    return
  }
  const file = settingsFile(login)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify(normalized, null, 2))
}

export async function setRepoPreference(
  login: string,
  fullName: string,
  preference: RepoPreference,
): Promise<void> {
  const store = await readSettings(login)
  const key = fullName.toLowerCase()
  const next = normalizePreference(preference)
  if (next.hidden || next.displayName || next.goal) store.repos[key] = next
  else delete store.repos[key]
  await writeSettings(login, store)
}

export async function setStreakSettings(login: string, config: StreakConfig): Promise<StreakConfig> {
  const store = await readSettings(login)
  const normalized = normalizeStreakConfig(config)
  store.streak = normalized
  await writeSettings(login, store)
  return normalized
}

export function streakConfigFor(store: SettingsStore): StreakConfig {
  return store.streak ?? DEFAULT_STREAK_CONFIG
}

export function preferenceFor(store: SettingsStore, fullName: string): RepoPreference {
  return store.repos[fullName.toLowerCase()] ?? {}
}
