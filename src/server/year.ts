import { toDayString } from '~/lib/domain'
import { streakConfigSignature } from '~/lib/streak'
import { summarizeYear, type YearData } from '~/lib/year'
import { listTrackedRepos, loadMergedPullsForRepos, viewerLogin } from './github'
import { readSettings, streakConfigFor } from './settings'

const MEMO_TTL = 30 * 1000
const yearMemos = new Map<string, { key: string; loadedAt: number; data: YearData }>()

function loginKey(login: string): string {
  return login.trim().toLowerCase()
}

export function clearYearMemo(login?: string): void {
  if (!login) {
    yearMemos.clear()
    return
  }
  const key = loginKey(login)
  const prefix = `${key}|`
  yearMemos.delete(key)
  for (const memoKey of [...yearMemos.keys()]) {
    if (memoKey.startsWith(prefix)) yearMemos.delete(memoKey)
  }
}

export type { YearBestDay, YearData, YearMonth, YearRepo } from '~/lib/year'

export async function loadYear(
  token: string,
  year: number,
  now = new Date(),
  options: { login?: string; forceRefresh?: boolean; publicOnly?: boolean } = {},
): Promise<YearData> {
  const login = loginKey(options.login ?? (await viewerLogin(token)))
  const forceRefresh = options.forceRefresh === true
  const publicOnly = options.publicOnly === true
  const config = streakConfigFor(await readSettings(login))
  const today = toDayString(now, config.timeZone)
  const key = `${login}|${year}:${today}:${streakConfigSignature(config)}:${publicOnly ? 'public' : 'all'}`
  const memo = yearMemos.get(login)
  if (!forceRefresh && memo && memo.key === key && Date.now() - memo.loadedAt < MEMO_TTL) {
    return memo.data
  }
  const tracked = await listTrackedRepos(token, now, { login, forceRefresh })
  const repos = publicOnly ? tracked.filter((repo) => !repo.isPrivate) : tracked
  const pullResult = await loadMergedPullsForRepos(repos, token, { login, forceRefresh })
  const data = summarizeYear(year, today, pullResult.lists.flat(), {
    streakConfig: config,
    timeZone: config.timeZone,
  })
  if (!pullResult.partial) yearMemos.set(login, { key, loadedAt: Date.now(), data })
  return data
}
