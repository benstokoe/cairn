import { type Milestones, milestonesFor } from '~/lib/milestones'
import { loadAllTime } from './alltime'

export async function loadMilestones(
  token: string,
  now = new Date(),
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<Milestones> {
  const data = await loadAllTime(token, now, options)
  return milestonesFor({
    today: data.today,
    earliestDay: data.earliestDay,
    days: data.days.map((day) => ({
      day: day.day,
      landedWork: day.landedWork,
      landedLines: day.landedLines,
    })),
    streak: data.streak,
    streakConfig: data.streakConfig,
  })
}
