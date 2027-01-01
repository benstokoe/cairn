import { addDays, daysBetween, type RepoSource, timeZoneLabel, toDayString, weekStart } from '~/lib/domain'
import { goalProgressFor, type RepoGoalProgress } from '~/lib/goals'
import { currentStreak, type StreakConfig, streakConfigSignature, streakRuns } from '~/lib/streak'
import { loadAllTimeStreak } from './alltime'
import { type AllTimeSummary, summarizeAllTime } from './alltime-summary'
import { invalidatePersisted, readPersisted, writePersisted } from './cache'
import { readConfig } from './config'
import { listTrackedRepos, loadMergedPullsForRepos, viewerLogin } from './github'
import { preferenceFor, readSettings, streakConfigFor } from './settings'

export type PrSummary = {
  repo: string
  repoName: string
  number: number
  title: string
  url: string
  mergedAt: string
  author: string
  landedLines: number
  source: RepoSource
}

export type RepoTotal = {
  repo: string
  repoName: string
  landedWork: number
  landedLines: number
  source: RepoSource
}

export type DaySummary = {
  day: string
  landedWork: number
  landedLines: number
  repos: RepoTotal[]
  prs: PrSummary[]
}

export type WeekSummary = {
  startDay: string
  landedWork: number
  landedLines: number
}

export type DashboardData = {
  generatedAt: string
  today: string
  gridStart: string
  timeZone: string
  timeZoneLabel: string
  streakConfig: StreakConfig
  days: DaySummary[]
  weeks: WeekSummary[]
  todaySummary: DaySummary
  streak: number
  weekSoFar: {
    days: { day: string; landedWork: number; landedLines: number; isToday: boolean; isFuture: boolean }[]
    landedWork: number
    landedLines: number
  }
  repoTotals: RepoTotal[]
  overall: { landedWork: number; landedLines: number }
  trackedRepos: string[]
  publicRepos: string[]
  goal: { target: number; landedWork: number }
  repoGoals: RepoGoalProgress[]
  allTime?: AllTimeSummary
  refreshPending?: boolean
}

const HISTORY_WEEKS = 12
const MEMO_TTL = 30 * 1000

const memos = new Map<string, { key: string; loadedAt: number; data: DashboardData }>()
const memorySnapshots = new Map<string, DashboardData>()

function loginKey(login: string): string {
  return login.trim().toLowerCase()
}

export function clearDashboardMemo(login?: string): void {
  if (login) {
    const key = loginKey(login)
    memos.delete(key)
    for (const memoKey of [...memos.keys()]) {
      if (memoKey.startsWith(`${key}|`)) memos.delete(memoKey)
    }
    memorySnapshots.delete(key)
    return
  }
  memos.clear()
  memorySnapshots.clear()
}

export async function loadDashboard(
  token: string,
  now = new Date(),
  options: { login?: string; forceRefresh?: boolean } = {},
): Promise<DashboardData> {
  const login = loginKey(options.login ?? (await viewerLogin(token)))
  const forceRefresh = options.forceRefresh === true
  const settings = await readSettings(login)
  const config = streakConfigFor(settings)
  const today = toDayString(now, config.timeZone)
  const memoKey = `${login}|${streakConfigSignature(config)}|${today}`
  if (!forceRefresh) {
    const memo = memos.get(login)
    if (memo && memo.key === memoKey && Date.now() - memo.loadedAt < MEMO_TTL) return memo.data
  }

  const gridStart = addDays(weekStart(today), -7 * (HISTORY_WEEKS - 1))
  const repos = await listTrackedRepos(token, now, { login, forceRefresh })

  const buckets = new Map<string, PrSummary[]>()
  const pullResult = await loadMergedPullsForRepos(repos, token, { login, forceRefresh })
  const pullLists = pullResult.lists
  for (const pulls of pullLists) {
    for (const pull of pulls) {
      const day = toDayString(new Date(pull.mergedAt), config.timeZone)
      if (day < gridStart || day > today) continue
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

  const days: DaySummary[] = daysBetween(gridStart, today).map((day) =>
    summarizeDay(day, buckets.get(day) ?? []),
  )

  const weeks: WeekSummary[] = []
  for (let i = 0; i < HISTORY_WEEKS; i++) {
    const startDay = addDays(gridStart, i * 7)
    const weekDays = daysBetween(startDay, addDays(startDay, 6))
    let landedWork = 0
    let landedLines = 0
    for (const weekDay of weekDays) {
      const summary = days.find((d) => d.day === weekDay)
      if (!summary) continue
      landedWork += summary.landedWork
      landedLines += summary.landedLines
    }
    weeks.push({ startDay, landedWork, landedLines })
  }

  const todaySummary: DaySummary = days[days.length - 1] ?? summarizeDay(today, [])

  const dayMap = new Map(days.map((d) => [d.day, d]))
  const streak = await loadAllTimeStreak(token, now, { login, config, forceRefresh })
  const runtimeConfig = await readConfig()

  const monday = weekStart(today)
  const weekDays = daysBetween(monday, addDays(monday, 6))
  const weekSoFarDays = weekDays.map((day) => {
    const summary = dayMap.get(day)
    return {
      day,
      landedWork: summary?.landedWork ?? 0,
      landedLines: summary?.landedLines ?? 0,
      isToday: day === today,
      isFuture: day > today,
    }
  })
  const weekSoFar = {
    days: weekSoFarDays,
    landedWork: weekSoFarDays.filter((d) => !d.isFuture).reduce((sum, d) => sum + d.landedWork, 0),
    landedLines: weekSoFarDays.filter((d) => !d.isFuture).reduce((sum, d) => sum + d.landedLines, 0),
  }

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

  const repoGoals: RepoGoalProgress[] = []
  for (const repo of repos) {
    const goal = preferenceFor(settings, repo.fullName).goal
    if (!goal) continue
    const progress = goalProgressFor(goal, repo.fullName, days, today)
    repoGoals.push({
      repo: repo.fullName,
      repoName: repo.name,
      displayName: repo.displayName,
      goal,
      ...progress,
    })
  }
  repoGoals.sort((a, b) => a.displayName.localeCompare(b.displayName) || a.repo.localeCompare(b.repo))

  const data: DashboardData = {
    generatedAt: new Date().toISOString(),
    today,
    gridStart,
    timeZone: config.timeZone,
    timeZoneLabel: timeZoneLabel(config.timeZone),
    streakConfig: config,
    days,
    weeks,
    todaySummary,
    streak,
    weekSoFar,
    repoTotals,
    overall,
    trackedRepos: repos.map((repo) => repo.fullName),
    publicRepos: repos.filter((repo) => !repo.isPrivate).map((repo) => repo.fullName),
    goal: { target: runtimeConfig.weeklyGoalPrs, landedWork: weekSoFar.landedWork },
    repoGoals,
    allTime: summarizeAllTime(pullLists.flat(), today),
  }
  if (!pullResult.complete) data.refreshPending = true
  if (!pullResult.partial) {
    memos.set(login, { key: memoKey, loadedAt: Date.now(), data })
    await writeSnapshot(data, login)
  }
  return data
}

const SNAPSHOT_KEY = 'dashboard-snapshot'
const SNAPSHOT_PREFIX = 'dashboard-snapshot:v2:'
const SNAPSHOT_MAX_AGE = 24 * 60 * 60 * 1000

export function snapshotCacheKey(login: string): string {
  return `${SNAPSHOT_PREFIX}${loginKey(login)}`
}

export async function clearDashboardSnapshot(login?: string): Promise<void> {
  if (login) {
    const key = loginKey(login)
    memorySnapshots.delete(key)
    await invalidatePersisted(snapshotCacheKey(key))
    return
  }
  memorySnapshots.clear()
  await invalidatePersisted(SNAPSHOT_KEY)
}

export async function writeSnapshot(data: DashboardData, login?: string): Promise<void> {
  if (!login) {
    await writePersisted(SNAPSHOT_KEY, data, SNAPSHOT_MAX_AGE)
    return
  }
  const key = loginKey(login)
  memorySnapshots.set(key, data)
  await writePersisted(snapshotCacheKey(key), data, SNAPSHOT_MAX_AGE)
}

export async function readSnapshot(login?: string): Promise<DashboardData | null> {
  if (!login) {
    const data = await readPersisted<DashboardData>(SNAPSHOT_KEY)
    return data && typeof data.today === 'string' ? data : null
  }
  const key = loginKey(login)
  const memory = memorySnapshots.get(key)
  if (memory && typeof memory.today === 'string') return memory
  const data = await readPersisted<DashboardData>(snapshotCacheKey(key))
  return data && typeof data.today === 'string' ? data : null
}

export function publicDashboard(data: DashboardData): DashboardData {
  const publicSet = new Set((data.publicRepos ?? []).map((repo) => repo.toLowerCase()))
  const days: DaySummary[] = data.days.map((day) => {
    const prs = day.prs.filter((pr) => publicSet.has(pr.repo.toLowerCase()))
    const summary = summarizeDay(day.day, prs)
    return { ...summary, day: day.day }
  })
  const dayMap = new Map(days.map((day) => [day.day, day]))
  const weeks: WeekSummary[] = []
  for (const week of data.weeks) {
    let landedWork = 0
    let landedLines = 0
    for (const day of daysBetween(week.startDay, addDays(week.startDay, 6))) {
      const summary = dayMap.get(day)
      if (!summary) continue
      landedWork += summary.landedWork
      landedLines += summary.landedLines
    }
    weeks.push({ startDay: week.startDay, landedWork, landedLines })
  }
  const todaySummary = days[days.length - 1] ?? summarizeDay(data.today, [])
  const monday = weekStart(data.today)
  const weekDays = daysBetween(monday, addDays(monday, 6))
  const weekSoFarDays = weekDays.map((day) => {
    const summary = dayMap.get(day)
    return {
      day,
      landedWork: summary?.landedWork ?? 0,
      landedLines: summary?.landedLines ?? 0,
      isToday: day === data.today,
      isFuture: day > data.today,
    }
  })
  const weekSoFar = {
    days: weekSoFarDays,
    landedWork: weekSoFarDays.filter((d) => !d.isFuture).reduce((sum, d) => sum + d.landedWork, 0),
    landedLines: weekSoFarDays.filter((d) => !d.isFuture).reduce((sum, d) => sum + d.landedLines, 0),
  }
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
  const workedDays = days.filter((day) => day.landedWork > 0).map((day) => day.day)
  const streak = currentStreak(streakRuns(workedDays, data.today, data.streakConfig))
  return {
    ...data,
    days,
    weeks,
    todaySummary,
    streak,
    weekSoFar,
    repoTotals,
    overall,
    trackedRepos: data.publicRepos ?? [],
    repoGoals: data.repoGoals.filter((goal) => publicSet.has(goal.repo.toLowerCase())),
    goal: { ...data.goal, landedWork: weekSoFar.landedWork },
    allTime: undefined,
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
  const repos = [...repoMap.values()].sort(
    (a, b) => b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.repo.localeCompare(b.repo),
  )
  return {
    day,
    landedWork: sorted.length,
    landedLines: sorted.reduce((sum, pr) => sum + pr.landedLines, 0),
    repos,
    prs: sorted,
  }
}
