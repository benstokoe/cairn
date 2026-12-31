import { addDays, weekStart } from './domain'

export type GoalMetric = 'prs' | 'lines'
export type GoalPeriod = 'week' | 'month'

export type RepoGoal = {
  metric: GoalMetric
  period: GoalPeriod
  target: number
}

export type RepoGoalProgress = {
  repo: string
  repoName: string
  displayName: string
  goal: RepoGoal
  current: number
  periodStart: string
  periodEnd: string
}

export type GoalDayInput = {
  day: string
  prs: { repo: string; landedLines: number }[]
}

export const GOAL_METRICS: GoalMetric[] = ['prs', 'lines']
export const GOAL_PERIODS: GoalPeriod[] = ['week', 'month']
export const GOAL_MAX_TARGET = 1_000_000

export function normalizeGoal(raw: unknown): RepoGoal | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const { metric, period, target } = raw as Record<string, unknown>
  if (metric !== 'prs' && metric !== 'lines') return undefined
  if (period !== 'week' && period !== 'month') return undefined
  if (typeof target !== 'number' || !Number.isFinite(target)) return undefined
  const rounded = Math.floor(target)
  if (rounded < 1 || rounded > GOAL_MAX_TARGET) return undefined
  return { metric, period, target: rounded }
}

export function goalPeriodRange(period: GoalPeriod, today: string): { start: string; end: string } {
  if (period === 'week') {
    const start = weekStart(today)
    return { start, end: addDays(start, 6) }
  }
  const [year, month] = today.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const prefix = today.slice(0, 7)
  return {
    start: `${prefix}-01`,
    end: `${prefix}-${String(lastDay).padStart(2, '0')}`,
  }
}

export function goalProgressFor(
  goal: RepoGoal,
  repo: string,
  days: GoalDayInput[],
  today: string,
): { current: number; periodStart: string; periodEnd: string } {
  const { start, end } = goalPeriodRange(goal.period, today)
  const key = repo.toLowerCase()
  let current = 0
  for (const day of days) {
    if (day.day < start || day.day > end) continue
    for (const pr of day.prs) {
      if (pr.repo.toLowerCase() !== key) continue
      current += goal.metric === 'lines' ? pr.landedLines : 1
    }
  }
  return { current, periodStart: start, periodEnd: end }
}

export function goalMetricLabel(metric: GoalMetric): string {
  return metric === 'lines' ? 'landed lines' : 'PRs'
}

export function goalUnit(metric: GoalMetric, count: number): string {
  if (metric === 'lines') return 'lines'
  return count === 1 ? 'PR' : 'PRs'
}

export function goalPeriodLabel(period: GoalPeriod): string {
  return period === 'week' ? 'week' : 'month'
}

export function goalProgressCopy(progress: RepoGoalProgress): string {
  const { goal, current } = progress
  const target = Math.max(1, goal.target)
  const unit = goalUnit(goal.metric, target)
  if (current >= target) return `${current} of ${target} ${unit} · met`
  return `${current} of ${target} ${unit}`
}
