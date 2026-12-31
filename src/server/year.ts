import { toDayString } from '~/lib/domain'
import { summarizeYear, type YearData } from '~/lib/year'
import { mergedGeneration } from './cache'
import { listAllMergedPrs, listTrackedRepos } from './github'

const MEMO_TTL = 30 * 1000
let yearMemo: { generation: string | null; key: string; loadedAt: number; data: YearData } | null = null

export function clearYearMemo(): void {
  yearMemo = null
}

export type { YearBestDay, YearData, YearMonth, YearRepo } from '~/lib/year'

export async function loadYear(token: string, year: number, now = new Date()): Promise<YearData> {
  const today = toDayString(now)
  const key = `${year}:${today}`
  const generation = await mergedGeneration()
  if (
    yearMemo &&
    yearMemo.generation === generation &&
    yearMemo.key === key &&
    Date.now() - yearMemo.loadedAt < MEMO_TTL
  ) {
    return yearMemo.data
  }
  const repos = await listTrackedRepos(token, now)
  const pullLists = await Promise.all(repos.map((repo) => listAllMergedPrs(repo, token)))
  const data = summarizeYear(year, today, pullLists.flat())
  yearMemo = { generation, key, loadedAt: Date.now(), data }
  return data
}
