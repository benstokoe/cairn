import { clearDashboardMemo, loadDashboard } from './dashboard'
import { readStoredGitHubToken } from './github-token'

export type CronRefreshResult =
  | { refreshed: true; today: string; generatedAt: string }
  | { refreshed: false; reason: 'no-token' | 'failed'; error?: string }

function redact(message: string, token: string): string {
  return token ? message.split(token).join('[redacted]') : message
}

export async function refreshSnapshot(now = new Date()): Promise<CronRefreshResult> {
  const token = await readStoredGitHubToken()
  if (!token) {
    console.warn('cairn: nightly snapshot skipped — no GitHub token stored yet; sign in once.')
    return { refreshed: false, reason: 'no-token' }
  }
  clearDashboardMemo()
  try {
    const data = await loadDashboard(token, now, { forceRefresh: true })
    console.log(`cairn: nightly snapshot refreshed for ${data.today}`)
    return { refreshed: true, today: data.today, generatedAt: data.generatedAt }
  } catch (error) {
    const message = redact(error instanceof Error ? error.message : String(error), token)
    console.error(`cairn: nightly snapshot refresh failed: ${message}`)
    return { refreshed: false, reason: 'failed', error: message }
  }
}
