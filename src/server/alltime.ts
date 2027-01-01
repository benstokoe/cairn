import {
  addDays,
  daysBetween,
  startOfDayUtc,
  TIME_ZONE,
  timeZoneLabel,
  toDayString,
  weekStart,
} from '~/lib/domain'
import { goalProgressFor, type RepoGoalProgress } from '~/lib/goals'
import { currentStreak, type StreakConfig, streakConfigSignature, streakRuns } from '~/lib/streak'
import type { DaySummary, PrSummary, RepoTotal, WeekSummary } from './dashboard'
import { listAllMergedPrs, listAllMergedPullDays, listTrackedRepos, viewerLogin } from './github'
import { preferenceFor, readSettings, streakConfigFor } from './settings'

export type AllTimeData = {
  generatedAt: string
  today: string
  earliestDay: string
  days: DaySummary[]
  weeks: WeekSummary[]
  repoTotals: RepoTotal[]
  overall: { landedWork: number; landedLines: number }
  bestDay: DaySummary | null
  activeDays: number
  streak: number
  timeZone: string
  timeZoneLabel: string
  streakConfig: StreakConfig
}

export type RepoDetail = {
  repo: string
  repoName: string
  displayName: string
  today: string
  prs: PrSummary[]
  days: DaySummary[]
  weeks: WeekSummary[]
  overall: { landedWork: number; landedLines: number }
  bestDay: DaySummary | null
  goal: RepoGoalProgress | null
}

export type DayDetail = DaySummary & {
  weekStartDay: string
  weekDays: { day: string; landedWork: number; isFuture: boolean }[]
  weekLandedWork: number
  weekLandedLines: number
  weekTop: PrSummary[]
  timeZone: string
  timeZoneLabel: string
}

export type DigestData = {
  weekStart: string
  weekEnd: string
  landedWork: number
  landedLines: number
  repos: RepoTotal[]
  bestDay: DaySummary | null
  streak: number
  days: { day: string; landedWork: number; landedLines: number }[]
  topPrs: PrSummary[]
  prs: PrSummary[]
  timeZone: string
  timeZoneLabel: string
  streakConfig: StreakConfig
}

const MEMO_TTL = 30 * 1000
const HISTORY_WEEKS = 12

const allTimeMemos = new Map<string, { key: string; loadedAt: number; data: AllTimeData }>()
const streakMemos = new Map<string, { key: string; loadedAt: number; streak: number }>()

function loginKey(login: string): string {
  return login.trim().toLowerCase()
}

export function clearAllTimeMemo(login?: string): void {
  if (!login) {
    allTimeMemos.clear()
    streakMemos.clear()
    return
  }
  const key = loginKey(login)
  const prefix = `${key}|`
  allTimeMemos.delete(key)
  streakMemos.delete(key)
  for (const memoKey of [...allTimeMemos.keys()]) {
    if (memoKey.startsWith(prefix)) allTimeMemos.delete(memoKey)
  }
  for (const memoKey of [...streakMemos.keys()]) {
    if (memoKey.startsWith(prefix)) streakMemos.delete(memoKey)
  }
}

function summarizeDay(day: string, prs: PrSummary[]): DaySummary {
  const sorted = [...prs].sort((a, b) => b.mergedAt.localeCompare(a.mergedAt))
  const repoMap = new Map<string, RepoTotal>()
  for (const pr of sorted) {
    const current = repoMap.get(pr.repo) ?? {
      repo: pr.repo,
      repoName: pr.repoName,
      landedWork: 0,
      landedLines: 0,
      source: pr.source,
    }
    current.landedWork += 1
    current.landedLines += pr.landedLines
    repoMap.set(pr.repo, current)
  }
  return {
    day,
    landedWork: sorted.length,
    landedLines: sorted.reduce((sum, pr) => sum + pr.landedLines, 0),
    repos: [...repoMap.values()].sort(
      (a, b) => b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.repo.localeCompare(b.repo),
    ),
    prs: sorted,
  }
}

function weekTotals(days: DaySummary[], fromStart: string, toEnd: string): WeekSummary[] {
  const dayMap = new Map(days.map((d) => [d.day, d]))
  const weeks: WeekSummary[] = []
  let cursor = weekStart(fromStart)
  const lastStart = weekStart(toEnd)
  while (cursor <= lastStart) {
    let landedWork = 0
    let landedLines = 0
    for (const weekDay of daysBetween(cursor, addDays(cursor, 6))) {
      const summary = dayMap.get(weekDay)
      if (!summary) continue
      landedWork += summary.landedWork
      landedLines += summary.landedLines
    }
    weeks.push({ startDay: cursor, landedWork, landedLines })
    cursor = addDays(cursor, 7)
  }
  return weeks
}

function repoAndOverall(days: DaySummary[]): {
  repoTotals: RepoTotal[]
  overall: { landedWork: number; landedLines: number }
} {
  const totals = new Map<string, RepoTotal>()
  for (const day of days) {
    for (const pr of day.prs) {
      const current = totals.get(pr.repo) ?? {
        repo: pr.repo,
        repoName: pr.repoName,
        landedWork: 0,
        landedLines: 0,
        source: pr.source,
      }
      current.landedWork += 1
      current.landedLines += pr.landedLines
      totals.set(pr.repo, current)
    }
  }
  const repoTotals = [...totals.values()].sort(
    (a, b) => b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.repo.localeCompare(b.repo),
  )
  const overall = repoTotals.reduce(
    (acc, repo) => ({
      landedWork: acc.landedWork + repo.landedWork,
      landedLines: acc.landedLines + repo.landedLines,
    }),
    { landedWork: 0, landedLines: 0 },
  )
  return { repoTotals, overall }
}

function bestOf(days: DaySummary[]): DaySummary | null {
  let best: DaySummary | null = null
  for (const day of days) {
    if (day.landedWork === 0) continue
    if (
      !best ||
      day.landedWork > best.landedWork ||
      (day.landedWork === best.landedWork && day.landedLines > best.landedLines)
    ) {
      best = day
    }
  }
  return best
}

export async function loadAllTime(
  token: string,
  now = new Date(),
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<AllTimeData> {
  const login = loginKey(options.login ?? (await viewerLogin(token)))
  const forceRefresh = options.forceRefresh === true
  const settings = await readSettings(login)
  const config = streakConfigFor(settings)
  const signature = streakConfigSignature(config)
  const today = toDayString(now, config.timeZone)
  const memoKey = `${login}|${signature}|${today}`
  const memo = allTimeMemos.get(login)
  if (!forceRefresh && memo && memo.key === memoKey && Date.now() - memo.loadedAt < MEMO_TTL) {
    return memo.data
  }

  const repos = await listTrackedRepos(token, now, { login, forceRefresh })
  const buckets = new Map<string, PrSummary[]>()
  let earliestDay = today
  const pullLists = await Promise.all(
    repos.map((repo) => listAllMergedPrs(repo, token, { login, forceRefresh })),
  )
  for (const pulls of pullLists) {
    for (const pull of pulls) {
      const day = toDayString(new Date(pull.mergedAt), config.timeZone)
      if (day > today) continue
      if (day < earliestDay) earliestDay = day
      const list = buckets.get(day) ?? []
      list.push({
        repo: pull.repo,
        repoName: pull.repoName,
        number: pull.number,
        title: pull.title,
        url: pull.url,
        mergedAt: pull.mergedAt,
        author: pull.author,
        landedLines: pull.landedLines,
        source: pull.source,
      })
      buckets.set(day, list)
    }
  }

  const days = daysBetween(weekStart(earliestDay), today).map((day) =>
    summarizeDay(day, buckets.get(day) ?? []),
  )
  const workedDays = days.filter((day) => day.landedWork > 0).map((day) => day.day)
  const streak = currentStreak(streakRuns(workedDays, today, config))
  const { repoTotals, overall } = repoAndOverall(days)

  const data: AllTimeData = {
    generatedAt: new Date().toISOString(),
    today,
    earliestDay,
    days,
    weeks: weekTotals(days, earliestDay, today),
    repoTotals,
    overall,
    bestDay: bestOf(days),
    activeDays: days.filter((d) => d.landedWork > 0).length,
    streak,
    timeZone: config.timeZone,
    timeZoneLabel: timeZoneLabel(config.timeZone),
    streakConfig: config,
  }
  allTimeMemos.set(login, { key: memoKey, loadedAt: Date.now(), data })
  return data
}

export async function loadAllTimeStreak(
  token: string,
  now = new Date(),
  context?: { login: string; config: StreakConfig; forceRefresh?: boolean },
): Promise<number> {
  const login = loginKey(context?.login ?? (await viewerLogin(token)))
  const forceRefresh = context?.forceRefresh === true
  const config = context?.config ?? streakConfigFor(await readSettings(login))
  const today = toDayString(now, config.timeZone)
  const memoKey = `${login}|${streakConfigSignature(config)}|${today}`
  const memo = streakMemos.get(login)
  if (!forceRefresh && memo && memo.key === memoKey && Date.now() - memo.loadedAt < MEMO_TTL) {
    return memo.streak
  }
  const repos = await listTrackedRepos(token, now, { login, forceRefresh })
  const worked = new Set<string>()
  const pullDays = await Promise.all(
    repos.map((repo) => listAllMergedPullDays(repo, token, { login, forceRefresh })),
  )
  for (const days of pullDays) {
    for (const mergedAt of days) {
      const day = toDayString(new Date(mergedAt), config.timeZone)
      if (day <= today) worked.add(day)
    }
  }
  const streak = currentStreak(streakRuns(worked, today, config))
  streakMemos.set(login, { key: memoKey, loadedAt: Date.now(), streak })
  return streak
}

export async function loadRepoDetail(
  token: string,
  repoName: string,
  now = new Date(),
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<RepoDetail | null> {
  const login = loginKey(options.login ?? (await viewerLogin(token)))
  const forceRefresh = options.forceRefresh === true
  const settings = await readSettings(login)
  const config = streakConfigFor(settings)
  const today = toDayString(now, config.timeZone)
  const repos = await listTrackedRepos(token, now, { login, forceRefresh })
  const repo = repos.find(
    (candidate) =>
      candidate.name.toLowerCase() === repoName.toLowerCase() ||
      candidate.fullName.toLowerCase() === repoName.toLowerCase() ||
      candidate.displayName.toLowerCase() === repoName.toLowerCase(),
  )
  if (!repo) return null

  const pulls = await listAllMergedPrs(repo, token, { login, forceRefresh })
  const buckets = new Map<string, PrSummary[]>()
  for (const pull of pulls) {
    const day = toDayString(new Date(pull.mergedAt), config.timeZone)
    if (day > today) continue
    const list = buckets.get(day) ?? []
    list.push({
      repo: pull.repo,
      repoName: pull.repoName,
      number: pull.number,
      title: pull.title,
      url: pull.url,
      mergedAt: pull.mergedAt,
      author: pull.author,
      landedLines: pull.landedLines,
      source: pull.source,
    })
    buckets.set(day, list)
  }
  const days = [...buckets.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, prs]) => summarizeDay(day, prs))
  const prs = days.flatMap((day) => day.prs)
  const gridStart = addDays(weekStart(today), -7 * (HISTORY_WEEKS - 1))
  const recentDays = days.filter((day) => day.day >= gridStart)
  const weeks = weekTotals(recentDays, gridStart, today)
  const earliest = days.length ? days[days.length - 1].day : today
  const allDays = daysBetween(weekStart(earliest), today).map((day) =>
    summarizeDay(day, buckets.get(day) ?? []),
  )

  const goal = preferenceFor(settings, repo.fullName).goal
  const goalProgress = goal ? goalProgressFor(goal, repo.fullName, days, today) : null

  return {
    repo: repo.fullName,
    repoName: repo.name,
    displayName: repo.displayName,
    today,
    prs,
    days,
    weeks,
    overall: {
      landedWork: prs.length,
      landedLines: prs.reduce((sum, pr) => sum + pr.landedLines, 0),
    },
    bestDay: bestOf(allDays),
    goal: goal
      ? {
          repo: repo.fullName,
          repoName: repo.name,
          displayName: repo.displayName,
          goal,
          current: goalProgress?.current ?? 0,
          periodStart: goalProgress?.periodStart ?? today,
          periodEnd: goalProgress?.periodEnd ?? today,
        }
      : null,
  }
}

export async function loadDayDetail(
  token: string,
  day: string,
  now = new Date(),
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<DayDetail> {
  const data = await loadAllTime(token, now, options)
  const found = data.days.find((entry) => entry.day === day)
  const summary = found ?? summarizeDay(day, [])
  const start = weekStart(day)
  const dayMap = new Map(data.days.map((entry) => [entry.day, entry]))
  const week = daysBetween(start, addDays(start, 6))
  return {
    ...summary,
    weekStartDay: start,
    weekDays: week.map((each) => ({
      day: each,
      landedWork: dayMap.get(each)?.landedWork ?? 0,
      isFuture: each > data.today,
    })),
    weekLandedWork: week.reduce((sum, each) => sum + (dayMap.get(each)?.landedWork ?? 0), 0),
    weekLandedLines: week.reduce((sum, each) => sum + (dayMap.get(each)?.landedLines ?? 0), 0),
    weekTop: week
      .flatMap((each) => dayMap.get(each)?.prs ?? [])
      .sort((a, b) => b.landedLines - a.landedLines)
      .slice(0, 2),
    timeZone: data.timeZone,
    timeZoneLabel: data.timeZoneLabel,
  }
}

export async function loadDigest(
  token: string,
  now = new Date(),
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<DigestData> {
  const data = await loadAllTime(token, now, options)
  const today = data.today
  const start = addDays(weekStart(today), -7)
  const end = addDays(start, 6)
  const dayMap = new Map(data.days.map((d) => [d.day, d]))
  const days = daysBetween(start, end).map((day) => {
    const summary = dayMap.get(day)
    return {
      day,
      landedWork: summary?.landedWork ?? 0,
      landedLines: summary?.landedLines ?? 0,
    }
  })
  const buckets = new Map<string, PrSummary[]>()
  for (const day of daysBetween(start, end)) {
    const summary = dayMap.get(day)
    if (summary) buckets.set(day, summary.prs)
  }
  const daySummaries = daysBetween(start, end).map((day) => summarizeDay(day, buckets.get(day) ?? []))
  const { repoTotals, overall } = repoAndOverall(daySummaries)
  const prs = [...buckets.values()]
    .flat()
    .sort(
      (a, b) =>
        b.landedLines - a.landedLines ||
        b.mergedAt.localeCompare(a.mergedAt) ||
        a.repo.localeCompare(b.repo) ||
        a.number - b.number,
    )
  const topPrs = prs.slice(0, 3)
  return {
    weekStart: start,
    weekEnd: end,
    landedWork: overall.landedWork,
    landedLines: overall.landedLines,
    repos: repoTotals,
    bestDay: bestOf(daySummaries),
    streak: data.streak,
    days,
    topPrs,
    prs,
    timeZone: data.timeZone,
    timeZoneLabel: data.timeZoneLabel,
    streakConfig: data.streakConfig,
  }
}

export function startOfDayIso(day: string, timeZone = TIME_ZONE): string {
  return startOfDayUtc(day, timeZone).toISOString()
}
