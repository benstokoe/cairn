import fs from 'node:fs/promises'
import path from 'node:path'
import { addDays, daysBetween, startOfDayUtc, toDayString, weekStart } from '~/lib/domain'
import { loadAllTimeStreak } from './alltime'
import { cacheDir, readConfig } from './config'
import { listMergedPrs, listTrackedRepos } from './github'

export type PrSummary = {
  repo: string
  repoName: string
  number: number
  title: string
  url: string
  mergedAt: string
  author: string
  landedLines: number
}

export type RepoTotal = {
  repo: string
  repoName: string
  landedWork: number
  landedLines: number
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
  goal: { target: number; landedWork: number }
}

const HISTORY_WEEKS = 12
const MEMO_TTL = 30 * 1000

let memo: { today: string; loadedAt: number; data: DashboardData } | null = null

export async function loadDashboard(token: string, now = new Date()): Promise<DashboardData> {
  const today = toDayString(now)
  if (memo && memo.today === today && Date.now() - memo.loadedAt < MEMO_TTL) return memo.data

  const gridStart = addDays(weekStart(today), -7 * (HISTORY_WEEKS - 1))
  const sinceIso = startOfDayUtc(gridStart).toISOString()
  const repos = await listTrackedRepos(token, now)

  const buckets = new Map<string, PrSummary[]>()
  for (const repo of repos) {
    const pulls = await listMergedPrs(repo, sinceIso, token)
    for (const pull of pulls) {
      const day = toDayString(new Date(pull.mergedAt))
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
  const streak = await loadAllTimeStreak(token, now)
  const config = await readConfig()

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

  const data: DashboardData = {
    generatedAt: new Date().toISOString(),
    today,
    gridStart,
    days,
    weeks,
    todaySummary,
    streak,
    weekSoFar,
    repoTotals,
    overall,
    trackedRepos: repos.map((repo) => repo.fullName),
    goal: { target: config.weeklyGoalPrs, landedWork: weekSoFar.landedWork },
  }
  memo = { today, loadedAt: Date.now(), data }
  await writeSnapshot(data)
  return data
}

let memorySnapshot: DashboardData | null = null
let snapshotFileEnabled = true

export async function writeSnapshot(data: DashboardData): Promise<void> {
  memorySnapshot = data
  if (!snapshotFileEnabled) return
  try {
    const file = path.join(cacheDir(), 'dashboard-snapshot.json')
    await fs.mkdir(path.dirname(file), { recursive: true })
    const tmp = `${file}.${Math.random().toString(36).slice(2)}.tmp`
    await fs.writeFile(tmp, JSON.stringify(data))
    await fs.rename(tmp, file)
  } catch {
    snapshotFileEnabled = false
  }
}

export async function readSnapshot(): Promise<DashboardData | null> {
  if (memorySnapshot && typeof memorySnapshot.today === 'string') return memorySnapshot
  if (!snapshotFileEnabled) return null
  try {
    const raw = await fs.readFile(path.join(cacheDir(), 'dashboard-snapshot.json'), 'utf8')
    const data = JSON.parse(raw) as DashboardData
    return data && typeof data.today === 'string' ? data : null
  } catch {
    snapshotFileEnabled = false
    return null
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
