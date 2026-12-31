import { addDays, type RepoSource, timeZoneLabel, toDayString } from './domain'
import { DEFAULT_STREAK_CONFIG, type StreakConfig, streakRuns } from './streak'

export type YearPullInput = {
  repo: string
  repoName: string
  mergedAt: string
  landedLines: number
  source: RepoSource
}

export type YearMonth = {
  month: string
  label: string
  landedWork: number
  landedLines: number
}

export type YearRepo = {
  repo: string
  repoName: string
  landedWork: number
  landedLines: number
  source: RepoSource
}

export type YearBestDay = {
  day: string
  landedWork: number
  landedLines: number
}

export type YearData = {
  generatedAt: string
  year: number
  today: string
  startDay: string
  endDay: string
  isCurrentYear: boolean
  overall: { landedWork: number; landedLines: number }
  repos: number
  repoTotals: YearRepo[]
  months: YearMonth[]
  bestDay: YearBestDay | null
  bestMonth: YearMonth | null
  topRepo: YearRepo | null
  bestStreak: number
  activeDays: number
  timeZone: string
  timeZoneLabel: string
  streakConfig: StreakConfig
}

function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  )
}

export function summarizeYear(
  year: number,
  today: string,
  pulls: YearPullInput[],
  options: { streakConfig?: StreakConfig; timeZone?: string } = {},
): YearData {
  const config = options.streakConfig ?? DEFAULT_STREAK_CONFIG
  const timeZone = options.timeZone ?? config.timeZone
  const startDay = `${year}-01-01`
  const isCurrentYear = today.startsWith(`${year}-`)
  const endDay = isCurrentYear ? today : `${year}-12-31`
  const lastMonth = Number(endDay.slice(5, 7))
  const prefix = `${year}-`

  const dayMap = new Map<string, { landedWork: number; landedLines: number }>()
  const repoMap = new Map<string, YearRepo>()
  const monthMap = new Map<number, YearMonth>()
  for (let month = 1; month <= lastMonth; month++) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    monthMap.set(month, {
      month: key,
      label: monthLabel(year, month),
      landedWork: 0,
      landedLines: 0,
    })
  }

  let landedWork = 0
  let landedLines = 0
  for (const pull of pulls) {
    const day = toDayString(new Date(pull.mergedAt), timeZone)
    if (!day.startsWith(prefix) || day > today || day > endDay) continue
    landedWork += 1
    landedLines += pull.landedLines

    const dayEntry = dayMap.get(day) ?? { landedWork: 0, landedLines: 0 }
    dayEntry.landedWork += 1
    dayEntry.landedLines += pull.landedLines
    dayMap.set(day, dayEntry)

    const monthEntry = monthMap.get(Number(day.slice(5, 7)))
    if (monthEntry) {
      monthEntry.landedWork += 1
      monthEntry.landedLines += pull.landedLines
    }

    const repoEntry = repoMap.get(pull.repo) ?? {
      repo: pull.repo,
      repoName: pull.repoName,
      landedWork: 0,
      landedLines: 0,
      source: pull.source,
    }
    repoEntry.landedWork += 1
    repoEntry.landedLines += pull.landedLines
    repoMap.set(pull.repo, repoEntry)
  }

  const repoTotals = [...repoMap.values()].sort(
    (a, b) => b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.repo.localeCompare(b.repo),
  )
  const months = [...monthMap.values()]
  const bestBy = <T extends { landedWork: number; landedLines: number }>(items: T[]): T | null => {
    let best: T | null = null
    for (const item of items) {
      if (item.landedWork === 0) continue
      if (
        !best ||
        item.landedWork > best.landedWork ||
        (item.landedWork === best.landedWork && item.landedLines > best.landedLines)
      ) {
        best = item
      }
    }
    return best
  }

  let bestDay: YearBestDay | null = null
  for (const [day, entry] of dayMap) {
    if (
      !bestDay ||
      entry.landedWork > bestDay.landedWork ||
      (entry.landedWork === bestDay.landedWork && entry.landedLines > bestDay.landedLines)
    ) {
      bestDay = { day, landedWork: entry.landedWork, landedLines: entry.landedLines }
    }
  }

  const asOf = today <= endDay ? today : endDay
  const runs = streakRuns([...dayMap.keys()], asOf, config)
  const bestStreak = runs.reduce((best, run) => Math.max(best, run.length), 0)

  return {
    generatedAt: new Date().toISOString(),
    year,
    today,
    startDay,
    endDay,
    isCurrentYear,
    overall: { landedWork, landedLines },
    repos: repoTotals.length,
    repoTotals,
    months,
    bestDay,
    bestMonth: bestBy(months),
    topRepo: repoTotals[0] ?? null,
    bestStreak,
    activeDays: dayMap.size,
    timeZone,
    timeZoneLabel: timeZoneLabel(timeZone),
    streakConfig: config,
  }
}
