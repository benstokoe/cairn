import { isStreakAtRisk } from '~/lib/widget'
import { type CheckinsStore, checkinAt } from './checkins'
import type { DashboardData } from './dashboard'

export type WidgetTodaySource = Pick<
  DashboardData,
  | 'generatedAt'
  | 'today'
  | 'todaySummary'
  | 'streak'
  | 'weekSoFar'
  | 'goal'
  | 'timeZone'
  | 'timeZoneLabel'
  | 'streakConfig'
>

export function widgetTodayResponse(data: WidgetTodaySource, checkins: CheckinsStore) {
  const checkedInAt = checkinAt(checkins, data.today)
  return {
    generatedAt: data.generatedAt,
    day: data.today,
    timeZone: data.timeZone,
    timeZoneLabel: data.timeZoneLabel,
    streakConfig: data.streakConfig,
    landedWork: data.todaySummary.landedWork,
    landedLines: data.todaySummary.landedLines,
    repos: data.todaySummary.repos,
    prs: data.todaySummary.prs,
    streak: data.streak,
    weekSoFar: data.weekSoFar,
    goal: data.goal,
    checkedIn: checkedInAt !== null,
    checkedInAt,
    streakAtRisk: isStreakAtRisk(data.streak, data.todaySummary.landedWork),
  }
}
