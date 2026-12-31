import { addDays, daysBetween, timeZoneLabel } from './domain'
import { DEFAULT_STREAK_CONFIG, type StreakConfig, streakRuns } from './streak'

export type MilestoneKind = 'prs' | 'lines' | 'streak'

export const MILESTONE_THRESHOLDS: Record<MilestoneKind, number[]> = {
  prs: [1, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000],
  lines: [1000, 10000, 50000, 100000, 250000, 500000, 1000000, 2500000, 5000000, 10000000],
  streak: [3, 7, 14, 30, 60, 100, 200, 365],
}

export type MilestoneDay = { day: string; landedWork: number; landedLines: number }

export type MilestonesInput = {
  today: string
  earliestDay: string
  days: MilestoneDay[]
  streak: number
  streakConfig?: StreakConfig
}

export type CrossedMilestone = {
  id: string
  kind: MilestoneKind
  threshold: number
  achievedDay: string
}

export type NextMilestone = {
  kind: MilestoneKind
  threshold: number
  current: number
  from: number
  remaining: number
  progress: number
  projectedDay: string | null
}

export type Milestones = {
  today: string
  earliestDay: string
  totals: { prs: number; lines: number }
  streak: number
  timeZone: string
  timeZoneLabel: string
  streakConfig: StreakConfig
  crossed: CrossedMilestone[]
  next: Record<MilestoneKind, NextMilestone>
  nextUp: NextMilestone
}

const KIND_ORDER: MilestoneKind[] = ['prs', 'lines', 'streak']

function cumulativeCrossings(kind: 'prs' | 'lines', days: MilestoneDay[], today: string): CrossedMilestone[] {
  const thresholds = MILESTONE_THRESHOLDS[kind]
  const sorted = days.filter((day) => day.day <= today).sort((a, b) => a.day.localeCompare(b.day))
  const crossed: CrossedMilestone[] = []
  let cumulative = 0
  let index = 0
  for (const day of sorted) {
    cumulative += kind === 'prs' ? day.landedWork : day.landedLines
    while (index < thresholds.length && cumulative >= thresholds[index]) {
      crossed.push({
        id: `${kind}-${thresholds[index]}`,
        kind,
        threshold: thresholds[index],
        achievedDay: day.day,
      })
      index += 1
    }
  }
  return crossed
}

function streakCrossings(days: MilestoneDay[], today: string, config: StreakConfig): CrossedMilestone[] {
  const thresholds = MILESTONE_THRESHOLDS.streak
  const worked = days.filter((day) => day.day <= today && day.landedWork > 0).map((day) => day.day)
  const runs = streakRuns(worked, today, config)
  const crossed: CrossedMilestone[] = []
  let index = 0
  for (const run of runs) {
    while (index < thresholds.length && run.length >= thresholds[index]) {
      crossed.push({
        id: `streak-${thresholds[index]}`,
        kind: 'streak',
        threshold: thresholds[index],
        achievedDay: run.activeDays[thresholds[index] - 1],
      })
      index += 1
    }
  }
  return crossed
}

function nextMilestone(
  kind: MilestoneKind,
  current: number,
  reached: number,
  elapsedDays: number,
  today: string,
): NextMilestone {
  const ladder = MILESTONE_THRESHOLDS[kind]
  let threshold = ladder.find((value) => value > current)
  if (threshold === undefined) {
    threshold = ladder[ladder.length - 1]
    while (threshold <= current) threshold *= 2
  }
  const from = [...ladder].reverse().find((value) => value <= reached) ?? 0
  const span = Math.max(1, threshold - from)
  const remaining = Math.max(0, threshold - current)
  const progress = Math.min(1, Math.max(0, (current - from) / span))
  let projectedDay: string | null = null
  if (kind !== 'streak' && elapsedDays > 0 && current > 0) {
    const perDay = current / elapsedDays
    projectedDay = addDays(today, Math.max(1, Math.ceil(remaining / perDay)))
  }
  return { kind, threshold, current, from, remaining, progress, projectedDay }
}

export function milestonesFor(input: MilestonesInput): Milestones {
  const { today, earliestDay } = input
  const streakConfig = input.streakConfig ?? DEFAULT_STREAK_CONFIG
  const prs = input.days.reduce((sum, day) => sum + day.landedWork, 0)
  const lines = input.days.reduce((sum, day) => sum + day.landedLines, 0)
  const elapsedDays = earliestDay <= today ? daysBetween(earliestDay, today).length : 1

  const crossed = [
    ...cumulativeCrossings('prs', input.days, today),
    ...cumulativeCrossings('lines', input.days, today),
    ...streakCrossings(input.days, today, streakConfig),
  ].sort(
    (a, b) =>
      a.achievedDay.localeCompare(b.achievedDay) ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
      a.threshold - b.threshold,
  )

  const streakReached = Math.max(
    input.streak,
    ...crossed.filter((entry) => entry.kind === 'streak').map((entry) => entry.threshold),
  )

  const next: Record<MilestoneKind, NextMilestone> = {
    prs: nextMilestone('prs', prs, prs, elapsedDays, today),
    lines: nextMilestone('lines', lines, lines, elapsedDays, today),
    streak: nextMilestone('streak', input.streak, streakReached, elapsedDays, today),
  }

  const nextUp = KIND_ORDER.reduce(
    (best, kind) => (next[kind].progress > best.progress ? next[kind] : best),
    next.prs,
  )

  return {
    today,
    earliestDay,
    totals: { prs, lines },
    streak: input.streak,
    timeZone: streakConfig.timeZone,
    timeZoneLabel: timeZoneLabel(streakConfig.timeZone),
    streakConfig,
    crossed,
    next,
    nextUp,
  }
}

export function crossedToday(milestones: Milestones): CrossedMilestone[] {
  return milestones.crossed.filter((entry) => entry.achievedDay === milestones.today)
}
