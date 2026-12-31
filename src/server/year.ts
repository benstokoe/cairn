import { toDayString } from '~/lib/domain'
import { streakConfigSignature } from '~/lib/streak'
import { summarizeYear, type YearData } from '~/lib/year'
import { listAllMergedPrs, listTrackedRepos, viewerLogin } from './github'
import { readSettings, streakConfigFor } from './settings'

const MEMO_TTL = 30 * 1000
let yearMemo: { key: string; loadedAt: number; data: YearData } | null = null

export function clearYearMemo(): void {
  yearMemo = null
}

export type { YearBestDay, YearData, YearMonth, YearRepo } from '~/lib/year'

export async function loadYear(token: string, year: number, now = new Date()): Promise<YearData> {
  const login = await viewerLogin(token)
  const config = streakConfigFor(await readSettings(login))
  const today = toDayString(now, config.timeZone)
  const key = `${year}:${today}:${login}:${streakConfigSignature(config)}`
  if (yearMemo && yearMemo.key === key && Date.now() - yearMemo.loadedAt < MEMO_TTL) return yearMemo.data
  const repos = await listTrackedRepos(token, now)
  const pullLists = await Promise.all(repos.map((repo) => listAllMergedPrs(repo, token)))
  const data = summarizeYear(year, today, pullLists.flat(), {
    streakConfig: config,
    timeZone: config.timeZone,
  })
  yearMemo = { key, loadedAt: Date.now(), data }
  return data
}
