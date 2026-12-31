import fs from 'node:fs/promises'
import path from 'node:path'
import { cacheDir } from './config'
import { kvStore } from './settings'

export type CheckinsStore = {
  days: Record<string, string>
}

const CHECKINS_KEY = 'cairn:checkins'
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function userKey(login: string): string {
  return login.trim().toLowerCase()
}

function checkinsFile(login: string): string {
  const safe = userKey(login).replace(/[^a-z0-9-]+/g, '') || 'default'
  return path.join(cacheDir(), `checkins-${safe}.json`)
}

export function checkinsKey(login: string): string {
  return `${CHECKINS_KEY}:${userKey(login)}`
}

export function normalizeCheckins(raw: unknown): CheckinsStore {
  const days: Record<string, string> = {}
  const source = raw && typeof raw === 'object' ? (raw as { days?: unknown }).days : undefined
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    for (const [day, checkedInAt] of Object.entries(source)) {
      if (!DAY_PATTERN.test(day)) continue
      if (typeof checkedInAt !== 'string' || Number.isNaN(Date.parse(checkedInAt))) continue
      days[day] = checkedInAt
    }
  }
  return { days }
}

export function checkinAt(store: CheckinsStore, day: string): string | null {
  const checkedInAt = store.days[day]
  return typeof checkedInAt === 'string' ? checkedInAt : null
}

export async function readCheckins(login: string): Promise<CheckinsStore> {
  const kv = await kvStore()
  if (kv) {
    try {
      const raw = await kv.get(checkinsKey(login))
      return raw ? normalizeCheckins(JSON.parse(raw)) : { days: {} }
    } catch (error) {
      console.warn(`cairn: checkins read from KV failed: ${(error as Error).message}`)
    }
  }
  try {
    const raw = await fs.readFile(checkinsFile(login), 'utf8')
    return normalizeCheckins(JSON.parse(raw))
  } catch {
    return { days: {} }
  }
}

export async function writeCheckins(login: string, store: CheckinsStore): Promise<void> {
  const normalized = normalizeCheckins(store)
  const kv = await kvStore()
  if (kv) {
    await kv.put(checkinsKey(login), JSON.stringify(normalized))
    return
  }
  const file = checkinsFile(login)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify(normalized, null, 2))
}

export async function recordCheckin(
  login: string,
  day: string,
  now = new Date(),
): Promise<{ day: string; checkedInAt: string; created: boolean }> {
  if (!DAY_PATTERN.test(day)) {
    throw new Error('Check-in day must be an ISO day like 2026-12-31.')
  }
  const store = await readCheckins(login)
  const existing = checkinAt(store, day)
  if (existing) return { day, checkedInAt: existing, created: false }
  const checkedInAt = now.toISOString()
  store.days[day] = checkedInAt
  await writeCheckins(login, store)
  return { day, checkedInAt, created: true }
}
