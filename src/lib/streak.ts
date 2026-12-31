export const TIME_ZONE = 'Europe/London'

export type StreakConfig = {
  timeZone: string
  restDays: number[]
  graceDays: number
  graceWindowDays: number
}

export type StreakRun = {
  startDay: string
  endDay: string
  length: number
  activeDays: string[]
  current: boolean
}

export const DEFAULT_STREAK_CONFIG: StreakConfig = {
  timeZone: TIME_ZONE,
  restDays: [5, 6],
  graceDays: 1,
  graceWindowDays: 7,
}

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const GRACE_DAYS_MAX = 7
export const GRACE_WINDOW_MIN = 1
export const GRACE_WINDOW_MAX = 30
export const TIME_ZONE_ERROR = 'Time zone must be a valid IANA time zone, like Europe/London.'
export const REST_DAYS_ERROR = 'Rest days must be days of the week.'
export const GRACE_DAYS_ERROR = `Grace days must be a whole number from 0 to ${GRACE_DAYS_MAX}.`
export const GRACE_WINDOW_ERROR = `Grace window must be a whole number from ${GRACE_WINDOW_MIN} to ${GRACE_WINDOW_MAX} days.`

const DAY_MS = 24 * 60 * 60 * 1000
const MONDAY_EPOCH_DAY = 4

export function isIanaTimeZone(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed) return false
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: trimmed })
    return true
  } catch {
    return false
  }
}

export function normalizeRestDays(raw: unknown): number[] | null {
  if (!Array.isArray(raw)) return null
  const seen = new Set<number>()
  for (const entry of raw) {
    if (typeof entry !== 'number' || !Number.isInteger(entry) || entry < 0 || entry > 6) return null
    seen.add(entry)
  }
  return [...seen].sort((a, b) => a - b)
}

export function normalizeStreakConfig(raw: unknown): StreakConfig {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const timeZone =
    typeof source.timeZone === 'string' && isIanaTimeZone(source.timeZone)
      ? source.timeZone.trim()
      : DEFAULT_STREAK_CONFIG.timeZone
  const restDays = normalizeRestDays(source.restDays) ?? [...DEFAULT_STREAK_CONFIG.restDays]
  const graceDays =
    typeof source.graceDays === 'number' &&
    Number.isInteger(source.graceDays) &&
    source.graceDays >= 0 &&
    source.graceDays <= GRACE_DAYS_MAX
      ? source.graceDays
      : DEFAULT_STREAK_CONFIG.graceDays
  const graceWindowDays =
    typeof source.graceWindowDays === 'number' &&
    Number.isInteger(source.graceWindowDays) &&
    source.graceWindowDays >= GRACE_WINDOW_MIN &&
    source.graceWindowDays <= GRACE_WINDOW_MAX
      ? source.graceWindowDays
      : DEFAULT_STREAK_CONFIG.graceWindowDays
  return { timeZone, restDays, graceDays, graceWindowDays }
}

export type StreakConfigValidation = { config: StreakConfig; error: null } | { config: null; error: string }

export function validateStreakConfig(raw: unknown): StreakConfigValidation {
  if (!raw || typeof raw !== 'object') {
    return { config: null, error: 'Streak settings are missing.' }
  }
  const source = raw as Record<string, unknown>
  if (!isIanaTimeZone(source.timeZone)) return { config: null, error: TIME_ZONE_ERROR }
  const restDays = normalizeRestDays(source.restDays)
  if (restDays === null) return { config: null, error: REST_DAYS_ERROR }
  const graceDays = source.graceDays
  if (
    typeof graceDays !== 'number' ||
    !Number.isInteger(graceDays) ||
    graceDays < 0 ||
    graceDays > GRACE_DAYS_MAX
  ) {
    return { config: null, error: GRACE_DAYS_ERROR }
  }
  const graceWindowDays = source.graceWindowDays
  if (
    typeof graceWindowDays !== 'number' ||
    !Number.isInteger(graceWindowDays) ||
    graceWindowDays < GRACE_WINDOW_MIN ||
    graceWindowDays > GRACE_WINDOW_MAX
  ) {
    return { config: null, error: GRACE_WINDOW_ERROR }
  }
  return {
    config: { timeZone: source.timeZone.trim(), restDays, graceDays, graceWindowDays },
    error: null,
  }
}

export function streakConfigSignature(config: StreakConfig = DEFAULT_STREAK_CONFIG): string {
  const normalized = normalizeStreakConfig(config)
  return [
    normalized.timeZone,
    normalized.restDays.join(','),
    normalized.graceDays,
    normalized.graceWindowDays,
  ].join('|')
}

export function restDaysLabel(restDays: number[]): string {
  const days = normalizeRestDays(restDays) ?? []
  if (days.length === 0) return 'No rest days'
  if (days.length === 7) return 'Every day is a rest day'
  return days.map((day) => WEEKDAY_LABELS[day]).join(', ')
}

export function streakConfigCopy(config: StreakConfig = DEFAULT_STREAK_CONFIG): string {
  const normalized = normalizeStreakConfig(config)
  const rest =
    normalized.restDays.length === 0 ? 'no rest days' : `rest days ${restDaysLabel(normalized.restDays)}`
  if (normalized.graceDays === 0) return `${rest} · no grace days`
  return `${rest} · ${normalized.graceDays} grace ${normalized.graceDays === 1 ? 'day' : 'days'} per ${normalized.graceWindowDays} ${normalized.graceWindowDays === 1 ? 'day' : 'days'}`
}

function epochDay(day: string): number {
  const [year, month, date] = day.split('-').map(Number)
  return Math.floor(Date.UTC(year, month - 1, date) / DAY_MS)
}

function dayFromEpoch(value: number): string {
  return new Date(value * DAY_MS).toISOString().slice(0, 10)
}

function addDay(day: string, delta: number): string {
  return dayFromEpoch(epochDay(day) + delta)
}

function weekday(day: string): number {
  return (((epochDay(day) - MONDAY_EPOCH_DAY) % 7) + 7) % 7
}

function graceBucket(day: string, windowDays: number): number {
  return Math.floor((epochDay(day) - MONDAY_EPOCH_DAY) / windowDays)
}

function isRest(day: string, config: StreakConfig): boolean {
  return config.restDays.includes(weekday(day))
}

function consumeMissed(
  grace: Map<number, number>,
  days: string[],
  config: StreakConfig,
): Map<number, number> | null {
  const next = new Map(grace)
  for (const day of days) {
    if (isRest(day, config)) continue
    const bucket = graceBucket(day, config.graceWindowDays)
    const used = (next.get(bucket) ?? 0) + 1
    if (used > config.graceDays) return null
    next.set(bucket, used)
  }
  return next
}

function gapDays(from: string, to: string): string[] {
  const days: string[] = []
  let cursor = addDay(from, 1)
  while (cursor < to) {
    days.push(cursor)
    cursor = addDay(cursor, 1)
  }
  return days
}

export function streakRuns(
  workedDays: Iterable<string>,
  today: string,
  configInput: StreakConfig = DEFAULT_STREAK_CONFIG,
): StreakRun[] {
  const config = normalizeStreakConfig(configInput)
  const worked = [...new Set(workedDays)].filter((day) => day <= today).sort()
  if (worked.length === 0) return []

  const newestFirst: { activeDays: string[]; grace: Map<number, number> }[] = []
  const newest = worked[worked.length - 1]
  const trailingMissed = gapDays(newest, today)
  const trailingGrace = consumeMissed(new Map<number, number>(), trailingMissed, config)
  let activeDays = [newest]
  let grace = trailingGrace ?? new Map<number, number>()
  let latest = newest

  for (let index = worked.length - 2; index >= 0; index--) {
    const day = worked[index]
    const missed = gapDays(day, latest)
    const nextGrace = consumeMissed(grace, missed, config)
    if (nextGrace === null) {
      newestFirst.push({ activeDays, grace })
      activeDays = [day]
      grace = new Map()
    } else {
      grace = nextGrace
      activeDays.push(day)
    }
    latest = day
  }
  newestFirst.push({ activeDays, grace })

  const newestCurrent = trailingGrace !== null

  const runs: StreakRun[] = []
  for (let index = newestFirst.length - 1; index >= 0; index--) {
    const entry = newestFirst[index]
    const days = [...entry.activeDays].reverse()
    runs.push({
      startDay: days[0],
      endDay: days[days.length - 1],
      length: days.length,
      activeDays: days,
      current: index === 0 && newestCurrent,
    })
  }
  return runs
}

export function currentStreak(runs: StreakRun[]): number {
  return runs.find((run) => run.current)?.length ?? 0
}

export function longestStreak(runs: StreakRun[]): StreakRun | null {
  let best: StreakRun | null = null
  for (const run of runs) {
    if (best === null || run.length >= best.length) best = run
  }
  return best
}

export function currentStreakFromHasWork(
  hasWork: (day: string) => boolean,
  today: string,
  configInput: StreakConfig = DEFAULT_STREAK_CONFIG,
): number {
  const config = normalizeStreakConfig(configInput)
  const todayWorked = hasWork(today)
  let streak = todayWorked ? 1 : 0
  let seenWork = todayWorked
  const graceUsed = new Map<number, number>()
  const todayEpoch = epochDay(today)

  for (let scanned = 1; scanned <= 40000; scanned++) {
    const cursor = dayFromEpoch(todayEpoch - scanned)
    if (hasWork(cursor)) {
      seenWork = true
      streak += 1
      continue
    }
    if (isRest(cursor, config)) continue
    const bucket = graceBucket(cursor, config.graceWindowDays)
    const used = (graceUsed.get(bucket) ?? 0) + 1
    if (used > config.graceDays) return stackStreak(streak, seenWork)
    graceUsed.set(bucket, used)
  }
  return stackStreak(streak, seenWork)
}

function stackStreak(streak: number, seenWork: boolean): number {
  return seenWork ? streak : 0
}
