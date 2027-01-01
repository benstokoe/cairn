import { clearAllTimeMemo } from './alltime'
import { clearDashboardMemo, loadDashboard } from './dashboard'
import { redactToken, viewerLogin } from './github'
import { clearRefreshPending, listPendingRefreshes, markRefreshPending } from './refresh-queue'
import {
  listGitHubTokenLogins,
  migrateLegacyGitHubToken,
  normalizeLogin,
  readGitHubToken,
} from './token-store'
import { clearYearMemo } from './year'

export type CronLoginResult =
  | { refreshed: true; login: string; today: string; generatedAt: string; pending?: boolean }
  | { refreshed: false; login: string; reason: 'no-token' | 'failed'; error?: string }

export type CronRefreshSummary = {
  logins: number
  refreshed: number
  failed: number
  skipped: number
  results: CronLoginResult[]
}

export async function refreshLoginSnapshot(login: string, now = new Date()): Promise<CronLoginResult> {
  const normalized = normalizeLogin(login)
  const token = await readGitHubToken(normalized)
  if (!token) {
    console.warn(`cairn: nightly snapshot skipped for ${normalized} — no GitHub token stored; sign in once.`)
    await clearRefreshPending(normalized)
    return { refreshed: false, login: normalized, reason: 'no-token' }
  }
  clearDashboardMemo(normalized)
  clearAllTimeMemo(normalized)
  clearYearMemo(normalized)
  try {
    const data = await loadDashboard(token, now, { login: normalized, forceRefresh: true })
    const pending = data.refreshPending === true
    if (pending) await markRefreshPending(normalized)
    else await clearRefreshPending(normalized)
    console.log(
      pending
        ? `cairn: nightly snapshot partially refreshed for ${normalized} ${data.today}; more batches pending`
        : `cairn: nightly snapshot refreshed for ${normalized} ${data.today}`,
    )
    return {
      refreshed: true,
      login: normalized,
      today: data.today,
      generatedAt: data.generatedAt,
      ...(pending ? { pending: true } : {}),
    }
  } catch (error) {
    const message = redactToken(error instanceof Error ? error.message : String(error), token)
    console.error(`cairn: nightly snapshot refresh failed for ${normalized}: ${message}`)
    return { refreshed: false, login: normalized, reason: 'failed', error: message }
  }
}

async function storedLogins(): Promise<string[]> {
  const existing = await listGitHubTokenLogins()
  if (existing.length > 0) return existing
  const migrated = await migrateLegacyGitHubToken(async (token) => {
    const login = (await viewerLogin(token)).trim().toLowerCase()
    return login || null
  })
  return migrated ? [migrated.login] : []
}

async function mapBounded<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const concurrency = Math.max(1, Math.min(limit, items.length || 1))
  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next++
      results[index] = await work(items[index])
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  return results
}

export async function refreshSnapshots(
  now = new Date(),
  options: { logins?: string[]; concurrency?: number } = {},
): Promise<CronRefreshSummary> {
  const source = options.logins ?? (await storedLogins())
  const logins = [...new Set(source.map(normalizeLogin).filter(Boolean))]
  if (logins.length === 0) {
    console.warn('cairn: nightly snapshot skipped — no GitHub token stored yet; sign in once.')
    return { logins: 0, refreshed: 0, failed: 0, skipped: 0, results: [] }
  }
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 3, 10))
  const results = await mapBounded(logins, concurrency, (login) => refreshLoginSnapshot(login, now))
  return {
    logins: logins.length,
    refreshed: results.filter((result) => result.refreshed).length,
    failed: results.filter((result) => !result.refreshed && result.reason === 'failed').length,
    skipped: results.filter((result) => !result.refreshed && result.reason === 'no-token').length,
    results,
  }
}

export async function refreshSnapshot(now = new Date(), login?: string): Promise<CronRefreshSummary> {
  return refreshSnapshots(now, login ? { logins: [login] } : {})
}

export async function resumePendingRefreshes(now = new Date()): Promise<CronRefreshSummary | null> {
  const logins = await listPendingRefreshes()
  if (logins.length === 0) return null
  const summary = await refreshSnapshots(now, { logins })
  console.log(
    `cairn: pending refresh cron logins=${summary.logins} refreshed=${summary.refreshed} failed=${summary.failed} skipped=${summary.skipped}`,
  )
  return summary
}
