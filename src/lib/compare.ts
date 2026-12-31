import { daysBetween } from './domain'

export type CompareRange = { from: string; to: string }

export type ComparePr = { repo: string; repoName: string; landedLines: number }
export type CompareDay = { day: string; prs: ComparePr[] }

export type CompareRepo = {
  repo: string
  repoName: string
  landedWork: number
  landedLines: number
}

export type PeriodStats = {
  from: string
  to: string
  rangeDays: number
  coveredDays: number
  landedWork: number
  landedLines: number
  activeDays: number
  repos: CompareRepo[]
  repoCount: number
}

export type DeltaDirection = 'up' | 'down' | 'flat'

export type MetricDelta = {
  a: number
  b: number
  diff: number
  pct: number | null
  direction: DeltaDirection
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const RANGE_PATTERN = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/
const MONTH_PATTERN = /^\d{4}-\d{2}$/

function isValidDay(day: string): boolean {
  if (!DAY_PATTERN.test(day)) return false
  const [year, month, date] = day.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, date))
  return parsed.toISOString().slice(0, 10) === day
}

export function parseRange(value: string | undefined | null): CompareRange | null {
  if (typeof value !== 'string') return null
  const match = RANGE_PATTERN.exec(value)
  if (!match) return null
  const [, from, to] = match
  if (!isValidDay(from) || !isValidDay(to)) return null
  if (from > to) return null
  return { from, to }
}

export function formatRange(range: CompareRange): string {
  return `${range.from}..${range.to}`
}

function monthBounds(month: string): CompareRange | null {
  if (!MONTH_PATTERN.test(month)) return null
  const [year, m] = month.split('-').map(Number)
  if (m < 1 || m > 12) return null
  const from = `${month}-01`
  const lastDate = new Date(Date.UTC(year, m, 0)).getUTCDate()
  return { from, to: `${month}-${String(lastDate).padStart(2, '0')}` }
}

export function monthRange(month: string): CompareRange | null {
  return monthBounds(month)
}

export function monthOfRange(range: CompareRange): string | null {
  const month = range.from.slice(0, 7)
  const bounds = monthBounds(month)
  if (!bounds) return null
  return bounds.from === range.from && bounds.to === range.to ? month : null
}

export function monthKey(day: string): string {
  return day.slice(0, 7)
}

export function previousMonth(month: string): string {
  const [year, m] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, m - 2, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

export function defaultCompareRanges(today: string): { a: CompareRange; b: CompareRange } {
  const current = monthKey(today)
  const lastFull = previousMonth(current)
  const previousFull = previousMonth(lastFull)
  const a = monthBounds(previousFull)
  const b = monthBounds(lastFull)
  if (a && b) return { a, b }
  const fallback = { from: today, to: today }
  return { a: fallback, b: fallback }
}

function laterDay(a: string, b: string): string {
  return a.localeCompare(b) >= 0 ? a : b
}

function earlierDay(a: string, b: string): string {
  return a.localeCompare(b) <= 0 ? a : b
}

export function summarizePeriod(
  days: CompareDay[],
  range: CompareRange,
  bounds: { earliestDay: string; today: string },
): PeriodStats {
  const rangeDays = daysBetween(range.from, range.to).length
  const from = laterDay(range.from, bounds.earliestDay)
  const to = earlierDay(range.to, bounds.today)
  const base: PeriodStats = {
    from: range.from,
    to: range.to,
    rangeDays,
    coveredDays: 0,
    landedWork: 0,
    landedLines: 0,
    activeDays: 0,
    repos: [],
    repoCount: 0,
  }
  if (from > to) return base

  const byDay = new Map(days.map((day) => [day.day, day]))
  const repoMap = new Map<string, CompareRepo>()
  let landedWork = 0
  let landedLines = 0
  let activeDays = 0
  for (const day of daysBetween(from, to)) {
    const summary = byDay.get(day)
    if (!summary || summary.prs.length === 0) continue
    activeDays += 1
    for (const pr of summary.prs) {
      landedWork += 1
      landedLines += pr.landedLines
      const current = repoMap.get(pr.repo) ?? {
        repo: pr.repo,
        repoName: pr.repoName,
        landedWork: 0,
        landedLines: 0,
      }
      current.landedWork += 1
      current.landedLines += pr.landedLines
      repoMap.set(pr.repo, current)
    }
  }
  const repos = [...repoMap.values()].sort(
    (a, b) => b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.repo.localeCompare(b.repo),
  )
  return {
    ...base,
    coveredDays: daysBetween(from, to).length,
    landedWork,
    landedLines,
    activeDays,
    repos,
    repoCount: repos.length,
  }
}

export function metricDelta(a: number, b: number): MetricDelta {
  const diff = b - a
  const pct = a === 0 ? null : Math.round((diff / a) * 100)
  return { a, b, diff, pct, direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat' }
}

export type RepoComparison = {
  repo: string
  repoName: string
  a: { landedWork: number; landedLines: number }
  b: { landedWork: number; landedLines: number }
}

export function compareRepos(a: PeriodStats, b: PeriodStats): RepoComparison[] {
  const merged = new Map<string, RepoComparison>()
  const ensure = (repo: string, repoName: string): RepoComparison => {
    const current = merged.get(repo) ?? {
      repo,
      repoName,
      a: { landedWork: 0, landedLines: 0 },
      b: { landedWork: 0, landedLines: 0 },
    }
    merged.set(repo, current)
    return current
  }
  for (const entry of a.repos) {
    const current = ensure(entry.repo, entry.repoName)
    current.a = { landedWork: entry.landedWork, landedLines: entry.landedLines }
  }
  for (const entry of b.repos) {
    const current = ensure(entry.repo, entry.repoName)
    current.b = { landedWork: entry.landedWork, landedLines: entry.landedLines }
  }
  return [...merged.values()].sort(
    (left, right) =>
      right.b.landedWork - left.b.landedWork ||
      right.a.landedWork - left.a.landedWork ||
      right.b.landedLines - left.b.landedLines ||
      left.repo.localeCompare(right.repo),
  )
}
