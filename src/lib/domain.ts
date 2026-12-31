import { currentStreakFromHasWork, DEFAULT_STREAK_CONFIG, type StreakConfig, TIME_ZONE } from './streak'

export { TIME_ZONE }
export const TIME_ZONE_LABEL = 'London'

export type RepoSource = 'owned' | 'contributed'

const dayFormatters = new Map<string, Intl.DateTimeFormat>()
const offsetFormatters = new Map<string, Intl.DateTimeFormat>()

function dayFormatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = dayFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    dayFormatters.set(timeZone, formatter)
  }
  return formatter
}

function offsetFormatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = offsetFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    offsetFormatters.set(timeZone, formatter)
  }
  return formatter
}

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value.trim() })
    return true
  } catch {
    return false
  }
}

export function timeZoneLabel(timeZone?: string | null): string {
  const normalized = typeof timeZone === 'string' && timeZone.trim() ? timeZone.trim() : TIME_ZONE
  if (normalized === 'UTC' || normalized === 'Etc/UTC' || normalized === 'GMT') return 'UTC'
  const segments = normalized.split('/')
  const last = (segments[segments.length - 1] ?? normalized).replace(/_/g, ' ')
  return last || normalized
}

function partMap(formatter: Intl.DateTimeFormat, date: Date): Record<string, string> {
  const map: Record<string, string> = {}
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') map[part.type] = part.value
  }
  return map
}

export function toDayString(date: Date, timeZone = TIME_ZONE): string {
  const parts = partMap(dayFormatterFor(timeZone), date)
  return `${parts.year}-${parts.month}-${parts.day}`
}

function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = partMap(offsetFormatterFor(timeZone), instant)
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  )
  const truncated = Math.floor(instant.getTime() / 1000) * 1000
  return asUtc - truncated
}

function parseDay(day: string): [number, number, number] {
  const [year, month, date] = day.split('-').map(Number)
  return [year, month, date]
}

function isoFromUtc(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function startOfDayUtc(day: string, timeZone = TIME_ZONE): Date {
  const [year, month, date] = parseDay(day)
  const midnightUtc = Date.UTC(year, month - 1, date)
  const firstGuess = new Date(midnightUtc - zoneOffsetMs(new Date(midnightUtc), timeZone))
  return new Date(midnightUtc - zoneOffsetMs(firstGuess, timeZone))
}

export function addDays(day: string, delta: number): string {
  const [year, month, date] = parseDay(day)
  return isoFromUtc(new Date(Date.UTC(year, month - 1, date + delta)))
}

export function dayOfWeek(day: string): number {
  const [year, month, date] = parseDay(day)
  const sundayBased = new Date(Date.UTC(year, month - 1, date)).getUTCDay()
  return (sundayBased + 6) % 7
}

export function weekStart(day: string): string {
  return addDays(day, -dayOfWeek(day))
}

export function daysBetween(from: string, to: string): string[] {
  const days: string[] = []
  let cursor = from
  while (cursor <= to) {
    days.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return days
}

export function formatDayLabel(day: string): string {
  const [year, month, date] = parseDay(day)
  const label = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(Date.UTC(year, month - 1, date)))
  return label.replace(',', '')
}

export function formatWeekLabel(day: string): string {
  const [year, month, date] = parseDay(day)
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(Date.UTC(year, month - 1, date)))
}

const LOCKFILES = new Set(['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb'])

export function isExcludedPath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/')
  const segments = normalized.split('/')
  const base = segments[segments.length - 1] ?? ''
  if (LOCKFILES.has(base)) return true
  if (/\.min\.[^./]+$/.test(base)) return true
  if (base.endsWith('.snap')) return true
  if (segments.includes('__snapshots__')) return true
  if (segments.includes('dist')) return true
  return false
}

export type ChangedFile = { filename: string; additions: number }

export function countLandedLines(files: ChangedFile[]): {
  landedLines: number
  excludedLines: number
  totalAdditions: number
} {
  let landedLines = 0
  let excludedLines = 0
  for (const file of files) {
    if (isExcludedPath(file.filename)) excludedLines += file.additions
    else landedLines += file.additions
  }
  return { landedLines, excludedLines, totalAdditions: landedLines + excludedLines }
}

export function computeStreak(
  hasWork: (day: string) => boolean,
  today: string,
  config: StreakConfig = DEFAULT_STREAK_CONFIG,
): number {
  return currentStreakFromHasWork(hasWork, today, config)
}

export function heatLevel(landedWork: number): 0 | 1 | 2 | 3 | 4 {
  if (landedWork <= 0) return 0
  if (landedWork === 1) return 1
  if (landedWork <= 3) return 2
  if (landedWork <= 6) return 3
  return 4
}

export function repoSlug(fullName: string): string {
  return fullName.split('/')[1] ?? fullName
}

export function plural(count: number, single: string, many = `${single}s`): string {
  return count === 1 ? single : many
}
