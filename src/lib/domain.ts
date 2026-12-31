export const TIME_ZONE = 'Europe/London'
export const TIME_ZONE_LABEL = 'London'

export type RepoSource = 'owned' | 'contributed'

const dayFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const offsetFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

function partMap(formatter: Intl.DateTimeFormat, date: Date): Record<string, string> {
  const map: Record<string, string> = {}
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') map[part.type] = part.value
  }
  return map
}

export function toDayString(date: Date): string {
  const parts = partMap(dayFormatter, date)
  return `${parts.year}-${parts.month}-${parts.day}`
}

function londonOffsetMs(instant: Date): number {
  const parts = partMap(offsetFormatter, instant)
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

export function startOfDayUtc(day: string): Date {
  const [year, month, date] = parseDay(day)
  const midnightUtc = Date.UTC(year, month - 1, date)
  const firstGuess = new Date(midnightUtc - londonOffsetMs(new Date(midnightUtc)))
  return new Date(midnightUtc - londonOffsetMs(firstGuess))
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

export function computeStreak(hasWork: (day: string) => boolean, today: string): number {
  let cursor = hasWork(today) ? today : addDays(today, -1)
  let streak = 0
  while (hasWork(cursor)) {
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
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
