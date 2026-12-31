import { plural, TIME_ZONE, weekStart } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { goalPeriodLabel, goalProgressCopy } from '~/lib/goals'
import { type CrossedMilestone, crossedToday, type Milestones } from '~/lib/milestones'
import { type NewRecord, newRecords } from '~/lib/records'
import type { AllTimeData } from './alltime'
import type { DashboardData } from './dashboard'

export const PUSH_DEEPLINKS = {
  today: 'cairn://today',
  records: 'cairn://records',
  milestones: 'cairn://milestones',
  settings: 'cairn://settings',
} as const

export const STREAK_RISK_HOUR = 20

export type PushEventKind = 'goal-met' | 'record-broken' | 'milestone-crossed' | 'streak-at-risk'

export type PushEvent = {
  key: string
  kind: PushEventKind
  title: string
  body: string
  deeplink: string
}

export type PushEventInput = {
  now: Date
  dashboard: DashboardData
  allTime: AllTimeData
  milestones: Milestones
}

const londonHourFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  hourCycle: 'h23',
})

export function londonHour(now: Date): number {
  return Number(londonHourFormatter.format(now))
}

function recordCopy(record: NewRecord): string {
  switch (record.kind) {
    case 'day':
      return `${formatNumber(record.value)} ${plural(record.value, 'PR')} merged today — your best day yet.`
    case 'day-lines':
      return `${formatNumber(record.value)} landed lines today — your best day yet.`
    case 'week':
      return `${formatNumber(record.value)} ${plural(record.value, 'PR')} this week — your best week yet.`
    case 'streak':
      return `${formatNumber(record.value)}-day streak — your longest yet.`
  }
}

function milestoneCopy(entry: CrossedMilestone): string {
  switch (entry.kind) {
    case 'prs':
      return `${formatNumber(entry.threshold)} ${plural(entry.threshold, 'PR')} merged all-time.`
    case 'lines':
      return `${formatNumber(entry.threshold)} landed lines all-time.`
    case 'streak':
      return `${formatNumber(entry.threshold)}-day streak.`
  }
}

export function detectPushEvents(input: PushEventInput): PushEvent[] {
  const { now, dashboard, allTime, milestones } = input
  const today = dashboard.today
  const events: PushEvent[] = []

  const weekly = dashboard.goal
  if (weekly.target > 0 && weekly.landedWork >= weekly.target) {
    events.push({
      key: `goal:weekly:${weekStart(today)}:${weekly.target}`,
      kind: 'goal-met',
      title: 'Weekly goal met',
      body: `This week: ${formatNumber(weekly.landedWork)} of ${formatNumber(weekly.target)} ${plural(weekly.target, 'PR', 'PRs')}.`,
      deeplink: PUSH_DEEPLINKS.today,
    })
  }

  for (const progress of dashboard.repoGoals) {
    if (progress.goal.target <= 0 || progress.current < progress.goal.target) continue
    events.push({
      key: `goal:repo:${progress.repo.toLowerCase()}:${progress.goal.metric}:${progress.goal.period}:${progress.periodStart}:${progress.goal.target}`,
      kind: 'goal-met',
      title: `Goal met · ${progress.displayName}`,
      body: `${goalProgressCopy(progress)} this ${goalPeriodLabel(progress.goal.period)}.`,
      deeplink: PUSH_DEEPLINKS.today,
    })
  }

  const records = newRecords({
    today: allTime.today,
    earliestDay: allTime.earliestDay,
    days: allTime.days,
    weeks: allTime.weeks,
  })
  for (const record of records) {
    events.push({
      key: `record:${allTime.today}:${record.kind}`,
      kind: 'record-broken',
      title: 'New record',
      body: recordCopy(record),
      deeplink: PUSH_DEEPLINKS.records,
    })
  }

  for (const entry of crossedToday(milestones)) {
    events.push({
      key: `milestone:${milestones.today}:${entry.id}`,
      kind: 'milestone-crossed',
      title: 'Milestone crossed',
      body: milestoneCopy(entry),
      deeplink: PUSH_DEEPLINKS.milestones,
    })
  }

  const todayWork = allTime.days.find((day) => day.day === today)?.landedWork ?? 0
  const streak = allTime.streak
  if (streak > 0 && todayWork === 0 && londonHour(now) >= STREAK_RISK_HOUR) {
    events.push({
      key: `streak:${today}`,
      kind: 'streak-at-risk',
      title: 'Streak open',
      body: `${formatNumber(streak)}-day streak — no merged PR today yet.`,
      deeplink: PUSH_DEEPLINKS.today,
    })
  }

  const seen = new Set<string>()
  return events.filter((event) => {
    if (seen.has(event.key)) return false
    seen.add(event.key)
    return true
  })
}
