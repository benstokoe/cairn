import { daysBetween, toDayString } from '~/lib/domain'
import { personalRecords } from '~/lib/records'

export type AllTimePull = {
  repo: string
  mergedAt: string
  landedLines: number
}

export type AllTimeSummary = {
  landedWork: number
  landedLines: number
  activeDays: number
  earliestDay: string
  repos: number
  longestStreak: number
}

export function summarizeAllTime(pulls: AllTimePull[], today: string): AllTimeSummary {
  const dayTotals = new Map<string, { landedWork: number; landedLines: number }>()
  const repos = new Set<string>()
  let earliestDay = today
  for (const pull of pulls) {
    const day = toDayString(new Date(pull.mergedAt))
    if (day > today) continue
    if (day < earliestDay) earliestDay = day
    repos.add(pull.repo)
    const current = dayTotals.get(day) ?? { landedWork: 0, landedLines: 0 }
    current.landedWork += 1
    current.landedLines += pull.landedLines
    dayTotals.set(day, current)
  }

  const days = daysBetween(earliestDay, today).map((day) => ({
    day,
    landedWork: dayTotals.get(day)?.landedWork ?? 0,
    landedLines: dayTotals.get(day)?.landedLines ?? 0,
  }))
  let landedWork = 0
  let landedLines = 0
  let activeDays = 0
  for (const day of days) {
    landedWork += day.landedWork
    landedLines += day.landedLines
    if (day.landedWork > 0) activeDays += 1
  }
  const records = personalRecords({ today, earliestDay, days, weeks: [] })
  return {
    landedWork,
    landedLines,
    activeDays,
    earliestDay,
    repos: repos.size,
    longestStreak: records.longestStreak?.length ?? 0,
  }
}
