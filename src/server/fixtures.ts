import { addDays, type RepoSource, repoSlug, timeZoneLabel, toDayString, weekStart } from '~/lib/domain'
import {
  agingDistribution,
  type FlowReviewPr,
  flowWindow,
  flowWindowPulls,
  reviewSummary,
  sizeDistribution,
  timeToMergeStats,
  weeklyMerges,
} from '~/lib/flow'
import { goalProgressFor, type RepoGoal, type RepoGoalProgress } from '~/lib/goals'
import { milestonesFor } from '~/lib/milestones'
import { buildPublicProfile, type ProfileData } from '~/lib/profile'
import { newRecords, type RecordsInput } from '~/lib/records'
import { DEFAULT_STREAK_CONFIG } from '~/lib/streak'
import { summarizeYear } from '~/lib/year'
import type { AllTimeData, DayDetail, DigestData, RepoDetail } from './alltime'
import type { DashboardData, DaySummary, PrSummary, RepoTotal, WeekSummary } from './dashboard'
import type { DigestNarrative } from './digest-narrative'
import type { FlowData, FlowOpenItem, FlowWaitingItem } from './flow'
import type { RepoSetting, SettingsData } from './fns'
import type { PublicProfileResult } from './profile'
import type { SlackSettingsView } from './slack'

export type FixtureMode = 'demo' | 'worst' | 'empty' | 'one'

export type FixtureKind =
  | 'dashboard'
  | 'allTime'
  | 'repoDetail'
  | 'dayDetail'
  | 'digest'
  | 'year'
  | 'milestones'
  | 'flow'
  | 'settings'
  | 'slackSettings'
  | 'recordHighlights'
  | 'profile'

export type FixtureParams = { day?: string; name?: string; year?: number; login?: string }

const STREAK = DEFAULT_STREAK_CONFIG
const TZ = STREAK.timeZone
const GRID_WEEKS = 12

const LONG_TITLE =
  'feat(settlement-reconciliation): retry multi-currency invoice webhooks with idempotency keys, exponential back-off and dead-letter replay — https://example.com/workspaces/northwind-industries/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved'
const UNBREAKABLE_TITLE = `release-${'9f8e7d6c5b4a'.repeat(10)}`
const CJK_TITLE = '修复跨境多币种结算下账单对账重试队列的幂等性问题并补充回滚方案'
const RTL_TITLE = 'إصلاح إعادة محاولة طلبات الدفع متعددة العملات عند انتهاء مهلة بوابة الدفع'
const EMOJI_TITLE = '🦊✨ Ship the thing — v2 [FINAL] (approved by legal) 🚀'
const MARKUP_TITLE = '<img src=x onerror=alert(1)> **bold** `<code>` _italic_ & "quotes"'
const DIACRITIC_TITLE = 'Đặng Thị Ngọc Hân — cổng thông tin nội bộ cho toàn bộ chi nhánh'
const ONE_CHAR_TITLE = 'x'

const WORST_TITLES = [
  LONG_TITLE,
  CJK_TITLE,
  RTL_TITLE,
  EMOJI_TITLE,
  MARKUP_TITLE,
  ONE_CHAR_TITLE,
  DIACRITIC_TITLE,
  UNBREAKABLE_TITLE,
]

const WORST_AUTHORS = [
  'aleksandra-wisniewska-kowalczyk-charter',
  'x',
  'benstokoe',
  'dependabot[bot]',
  'يوسف-عبدالرحمن-المصري',
]

const DEMO_TITLES = [
  'Add weekly digest email',
  'Fix streak grace day off-by-one',
  'Polish heatmap empty state',
  'Cache repo list for 30 seconds',
  'Ship compare period picker',
  'Tighten personal records copy',
  'Handle GitHub rate limit back-off',
  'Add milestone callout to Today',
]

const DEMO_AUTHORS = ['benstokoe', 'mira', 'tomh', 'dependabot[bot]']

type RepoDef = {
  repo: string
  repoName: string
  description: string
  source: RepoSource
  goal?: RepoGoal
  hidden?: boolean
}

type SeedPr = {
  repo: string
  number: number
  title: string
  author: string
  lines: number
  hour?: number
}

type SeedDay = { day: string; work?: number; lines?: number; prs: SeedPr[] }

type OpenSeed = {
  repo: string
  number: number
  title: string
  author: string
  isDraft?: boolean
  ageHours: number
}

type Core = {
  today: string
  repos: RepoDef[]
  days: DaySummary[]
  weeks: WeekSummary[]
  repoTotals: RepoTotal[]
  overall: { landedWork: number; landedLines: number }
  earliestDay: string
  streak: number
  weeklyGoal: { target: number; landedWork: number }
  open: OpenSeed[]
  waiting: OpenSeed[]
}

const DEMO_REPOS: RepoDef[] = [
  {
    repo: 'benstokoe/cairn',
    repoName: 'cairn',
    description: 'How much software has landed, measured from GitHub.',
    source: 'owned',
    goal: { metric: 'prs', period: 'week', target: 8 },
  },
  {
    repo: 'benstokoe/stride',
    repoName: 'stride',
    description: 'Habit tracker for runners.',
    source: 'owned',
    goal: { metric: 'lines', period: 'month', target: 4000 },
  },
  {
    repo: 'acme/ledger',
    repoName: 'ledger',
    description: 'Double-entry ledger service.',
    source: 'contributed',
  },
]

const WORST_REPOS: RepoDef[] = [
  {
    repo: 'northwind-industries/enterprise-onboarding-platform-services-international',
    repoName: 'northwind-industries-enterprise-onboarding-platform-services-international',
    description:
      'Enterprise onboarding platform services, international settlement, reconciliation and compliance tooling for every regional subsidiary — https://example.com/docs/platforms/enterprise-onboarding/services/international',
    source: 'owned',
    goal: { metric: 'prs', period: 'week', target: 1000000 },
  },
  {
    repo: 'ב-הדגמה/מערכת-הנתונים-הפנימית',
    repoName: 'نور الهدى عبد الرحمن — منصة البيانات الداخلية',
    description: 'منصة البيانات الداخلية',
    source: 'contributed',
    goal: { metric: 'lines', period: 'month', target: 1 },
  },
  {
    repo: 'studio/design-system',
    repoName: '王秀英产品设计与工程平台服务',
    description: '产品设计与工程平台服务',
    source: 'owned',
  },
  {
    repo: 'studio/infra',
    repoName: 'Đặng Thị Ngọc Hân — cổng thông tin nội bộ',
    description: 'Cổng thông tin nội bộ cho toàn bộ chi nhánh.',
    source: 'contributed',
  },
  {
    repo: 'acme/🦊-fox-tools',
    repoName: '🦊 Fox Tools (Enterprise Edition) — FINAL v12 [approved by legal].app',
    description: 'Fox tools.',
    source: 'owned',
  },
  { repo: 'acme/a', repoName: 'x', description: '', source: 'contributed' },
]

const ONE_REPO: RepoDef[] = [{ repo: 'o/one', repoName: 'o', description: 'One repo.', source: 'owned' }]

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function nowIso(): string {
  return new Date().toISOString()
}

function rng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function emptyDay(day: string): DaySummary {
  return { day, landedWork: 0, landedLines: 0, repos: [], prs: [] }
}

function prAt(day: string, pr: SeedPr, byRepo: Map<string, RepoDef>): PrSummary {
  const repo = byRepo.get(pr.repo)
  const hour = pr.hour ?? 9 + (pr.number % 9)
  return {
    repo: pr.repo,
    repoName: repo?.repoName ?? pr.repo.split('/')[1] ?? pr.repo,
    number: pr.number,
    title: pr.title,
    url: `https://github.com/${pr.repo}/pull/${pr.number}`,
    mergedAt: `${day}T${pad2(hour)}:${pad2((pr.number * 7) % 60)}:00.000Z`,
    author: pr.author,
    landedLines: pr.lines,
    source: repo?.source ?? 'owned',
  }
}

function toDay(seed: SeedDay, byRepo: Map<string, RepoDef>): DaySummary {
  const prs = seed.prs
    .map((pr) => prAt(seed.day, pr, byRepo))
    .sort((a, b) => b.mergedAt.localeCompare(a.mergedAt))
  const repoMap = new Map<string, RepoTotal>()
  for (const pr of prs) {
    const entry = repoMap.get(pr.repo) ?? {
      repo: pr.repo,
      repoName: pr.repoName,
      landedWork: 0,
      landedLines: 0,
      source: pr.source,
    }
    entry.landedWork += 1
    entry.landedLines += pr.landedLines
    repoMap.set(pr.repo, entry)
  }
  return {
    day: seed.day,
    landedWork: seed.work ?? prs.length,
    landedLines: seed.lines ?? prs.reduce((sum, pr) => sum + pr.landedLines, 0),
    repos: [...repoMap.values()],
    prs,
  }
}

function aggregateWeeks(days: DaySummary[]): WeekSummary[] {
  const map = new Map<string, WeekSummary>()
  for (const day of days) {
    const start = weekStart(day.day)
    const week = map.get(start) ?? { startDay: start, landedWork: 0, landedLines: 0 }
    week.landedWork += day.landedWork
    week.landedLines += day.landedLines
    map.set(start, week)
  }
  return [...map.values()].sort((a, b) => a.startDay.localeCompare(b.startDay))
}

function aggregateRepos(days: DaySummary[]): RepoTotal[] {
  const map = new Map<string, RepoTotal>()
  for (const day of days) {
    for (const total of day.repos) {
      const entry = map.get(total.repo) ?? { ...total, landedWork: 0, landedLines: 0 }
      entry.landedWork += total.landedWork
      entry.landedLines += total.landedLines
      map.set(total.repo, entry)
    }
  }
  return [...map.values()].sort(
    (a, b) => b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.repo.localeCompare(b.repo),
  )
}

function bestOf(days: DaySummary[]): DaySummary | null {
  let best: DaySummary | null = null
  for (const day of days) {
    if (day.landedWork === 0 && day.landedLines === 0) continue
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

function buildCore(mode: FixtureMode): Core {
  const today = toDayString(new Date(), TZ)
  const ago = (offset: number) => addDays(today, -offset)
  const empty: Core = {
    today,
    repos: [],
    days: [],
    weeks: [],
    repoTotals: [],
    overall: { landedWork: 0, landedLines: 0 },
    earliestDay: today,
    streak: 0,
    weeklyGoal: { target: 0, landedWork: 0 },
    open: [],
    waiting: [],
  }
  if (mode === 'empty') return empty

  if (mode === 'one') {
    const byRepo = new Map(ONE_REPO.map((repo) => [repo.repo, repo]))
    const seeds: SeedDay[] = [
      { day: today, prs: [{ repo: 'o/one', number: 1, title: 'x', author: 'a', lines: 1 }] },
    ]
    return finishCore({
      today,
      repos: ONE_REPO,
      seeds,
      streak: 1,
      weeklyGoal: { target: 1, landedWork: 1 },
      byRepo,
    })
  }

  if (mode === 'demo') {
    const byRepo = new Map(DEMO_REPOS.map((repo) => [repo.repo, repo]))
    const random = rng(7)
    const seeds: SeedDay[] = []
    let number = 400
    for (let offset = 0; offset <= 70; offset += 1) {
      if (offset !== 0 && offset % 2 !== 0 && offset % 7 !== 3) continue
      const count = offset === 0 ? 4 : 1 + Math.floor(random() * 3)
      const prs: SeedPr[] = []
      for (let index = 0; index < count; index += 1) {
        number += 1 + Math.floor(random() * 5)
        const repo = DEMO_REPOS[Math.floor(random() * DEMO_REPOS.length)]
        prs.push({
          repo: repo.repo,
          number,
          title: DEMO_TITLES[number % DEMO_TITLES.length],
          author: DEMO_AUTHORS[number % DEMO_AUTHORS.length],
          lines: 30 + Math.floor(random() * 700),
        })
      }
      seeds.push({ day: ago(offset), prs })
    }
    const core = finishCore({
      today,
      repos: DEMO_REPOS,
      seeds,
      streak: 6,
      weeklyGoal: { target: 8, landedWork: 12 },
      byRepo,
    })
    core.open = [
      {
        repo: 'benstokoe/cairn',
        number: 512,
        title: 'Add repo goal reminders',
        author: 'benstokoe',
        ageHours: 30,
      },
      {
        repo: 'acme/ledger',
        number: 88,
        title: 'Split settlement batches',
        author: 'mira',
        isDraft: true,
        ageHours: 100,
      },
    ]
    core.waiting = [
      { repo: 'acme/ledger', number: 91, title: 'Retry failed payouts', author: 'mira', ageHours: 52 },
    ]
    return core
  }

  const byRepo = new Map(WORST_REPOS.map((repo) => [repo.repo, repo]))
  const seeds: SeedDay[] = []
  let number = 999999000
  const repoAt = (index: number) => WORST_REPOS[index % WORST_REPOS.length]
  for (let offset = 0; offset <= 400; offset += 1) {
    if (offset > 40 && offset % 3 !== 0) continue
    const count = offset === 0 ? 3 : offset % 9 === 0 ? 4 : 1 + (offset % 2)
    const prs: SeedPr[] = []
    for (let index = 0; index < count; index += 1) {
      number += 977
      const repo = repoAt(offset + index)
      prs.push({
        repo: repo.repo,
        number,
        title: WORST_TITLES[(offset + index) % WORST_TITLES.length],
        author: WORST_AUTHORS[(offset + index) % WORST_AUTHORS.length],
        lines: offset === 0 ? 99999999 : 1 + ((offset * 7919 + index * 104729) % 99999),
      })
    }
    const seed: SeedDay = { day: ago(offset), prs }
    if (offset === 0) {
      seed.work = 999999
      seed.lines = 99999999
    } else if (offset === 9) {
      seed.work = 55555
      seed.lines = 5555555
    }
    seeds.push(seed)
  }
  const core = finishCore({
    today,
    repos: WORST_REPOS,
    seeds,
    streak: 41,
    weeklyGoal: { target: 1000000, landedWork: 999999 },
    byRepo,
  })
  core.repoTotals[0].landedWork = 999999
  core.repoTotals[0].landedLines = 99999999
  core.overall.landedWork = 1234567
  core.overall.landedLines = 9876543210
  const peakWeek = core.weeks[core.weeks.length - 1]
  if (peakWeek) peakWeek.landedWork = 999999
  core.open = [
    {
      repo: WORST_REPOS[0].repo,
      number: 999999999,
      title: LONG_TITLE,
      author: WORST_AUTHORS[0],
      ageHours: 24 * 412,
    },
    {
      repo: WORST_REPOS[4].repo,
      number: 1,
      title: CJK_TITLE,
      author: WORST_AUTHORS[1],
      isDraft: true,
      ageHours: 24 * 33,
    },
    { repo: WORST_REPOS[1].repo, number: 42, title: ONE_CHAR_TITLE, author: WORST_AUTHORS[4], ageHours: 3 },
    { repo: WORST_REPOS[5].repo, number: 7, title: EMOJI_TITLE, author: WORST_AUTHORS[2], ageHours: 24 * 9 },
  ]
  core.waiting = [
    {
      repo: WORST_REPOS[0].repo,
      number: 999999998,
      title: UNBREAKABLE_TITLE,
      author: WORST_AUTHORS[0],
      ageHours: 24 * 61,
    },
    { repo: WORST_REPOS[3].repo, number: 12, title: RTL_TITLE, author: WORST_AUTHORS[4], ageHours: 5 },
  ]
  return core
}

function finishCore(input: {
  today: string
  repos: RepoDef[]
  seeds: SeedDay[]
  streak: number
  weeklyGoal: { target: number; landedWork: number }
  byRepo: Map<string, RepoDef>
}): Core {
  const days = input.seeds.map((seed) => toDay(seed, input.byRepo)).sort((a, b) => b.day.localeCompare(a.day))
  const overall = days.reduce(
    (sum, day) => ({
      landedWork: sum.landedWork + day.landedWork,
      landedLines: sum.landedLines + day.landedLines,
    }),
    { landedWork: 0, landedLines: 0 },
  )
  const earliestDay = days.length > 0 ? days[days.length - 1].day : input.today
  return {
    today: input.today,
    repos: input.repos,
    days,
    weeks: aggregateWeeks(days),
    repoTotals: aggregateRepos(days),
    overall,
    earliestDay,
    streak: input.streak,
    weeklyGoal: input.weeklyGoal,
    open: [],
    waiting: [],
  }
}

function weekWindow(today: string, count: number): string[] {
  const current = weekStart(today)
  return Array.from({ length: count }, (_, index) => addDays(current, -7 * (count - 1 - index)))
}

function repoGoalsFor(core: Core): RepoGoalProgress[] {
  const goalDays = core.days.map((day) => ({
    day: day.day,
    prs: day.prs.map((pr) => ({ repo: pr.repo, landedLines: pr.landedLines })),
  }))
  const goals: RepoGoalProgress[] = []
  for (const repo of core.repos) {
    if (!repo.goal) continue
    const progress = goalProgressFor(repo.goal, repo.repo, goalDays, core.today)
    goals.push({
      repo: repo.repo,
      repoName: repo.repoName,
      displayName: repo.repoName,
      goal: repo.goal,
      ...progress,
    })
  }
  return goals
}

function dashboardFor(core: Core): DashboardData {
  const today = core.today
  const gridStart = addDays(weekStart(today), -7 * (GRID_WEEKS - 1))
  const dayMap = new Map(core.days.map((day) => [day.day, day]))
  const weekMap = new Map(core.weeks.map((week) => [week.startDay, week]))
  const weeks = weekWindow(today, GRID_WEEKS).map(
    (startDay) => weekMap.get(startDay) ?? { startDay, landedWork: 0, landedLines: 0 },
  )
  const currentWeekStart = weekStart(today)
  const weekSoFarDays = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(currentWeekStart, index)
    const summary = dayMap.get(day)
    return {
      day,
      landedWork: summary?.landedWork ?? 0,
      landedLines: summary?.landedLines ?? 0,
      isToday: day === today,
      isFuture: day > today,
    }
  })
  return {
    generatedAt: nowIso(),
    today,
    gridStart,
    timeZone: TZ,
    timeZoneLabel: timeZoneLabel(TZ),
    streakConfig: STREAK,
    days: core.days.filter((day) => day.day >= gridStart && day.day <= today),
    weeks,
    todaySummary: dayMap.get(today) ?? emptyDay(today),
    streak: core.streak,
    weekSoFar: {
      days: weekSoFarDays,
      landedWork: weekSoFarDays.reduce((sum, day) => sum + day.landedWork, 0),
      landedLines: weekSoFarDays.reduce((sum, day) => sum + day.landedLines, 0),
    },
    repoTotals: core.repoTotals,
    overall: core.overall,
    trackedRepos: core.repos.map((repo) => repo.repo),
    publicRepos: core.repos.map((repo) => repo.repo),
    goal: core.weeklyGoal,
    repoGoals: repoGoalsFor(core),
  }
}

function allTimeFor(core: Core): AllTimeData {
  return {
    generatedAt: nowIso(),
    today: core.today,
    earliestDay: core.earliestDay,
    days: core.days,
    weeks: core.weeks,
    repoTotals: core.repoTotals,
    overall: core.overall,
    bestDay: bestOf(core.days),
    activeDays: core.days.filter((day) => day.landedWork > 0).length,
    streak: core.streak,
    timeZone: TZ,
    timeZoneLabel: timeZoneLabel(TZ),
    streakConfig: STREAK,
  }
}

function recordsInput(core: Core): RecordsInput {
  return {
    today: core.today,
    earliestDay: core.earliestDay,
    days: core.days,
    weeks: core.weeks,
    streakConfig: STREAK,
  }
}

function repoDetailFor(core: Core, params: FixtureParams): RepoDetail {
  const name = params.name ?? ''
  const repo = core.repos.find(
    (candidate) => repoSlug(candidate.repo).toLowerCase() === name.toLowerCase(),
  ) ??
    core.repos.find((candidate) => candidate.repo.toLowerCase() === name.toLowerCase()) ??
    core.repos[0] ?? {
      repo: `fixture/${name || 'repo'}`,
      repoName: name || 'repo',
      description: '',
      source: 'owned' as RepoSource,
    }
  const days: DaySummary[] = []
  for (const day of core.days) {
    const prs = day.prs.filter((pr) => pr.repo === repo.repo)
    if (prs.length === 0) continue
    const repoTotal = day.repos.find((total) => total.repo === repo.repo)
    days.push({
      day: day.day,
      landedWork: repoTotal?.landedWork ?? prs.length,
      landedLines: repoTotal?.landedLines ?? prs.reduce((sum, pr) => sum + pr.landedLines, 0),
      repos: repoTotal ? [repoTotal] : [],
      prs,
    })
  }
  const daysAsc = [...days].sort((a, b) => a.day.localeCompare(b.day))
  const overall = days.reduce(
    (sum, day) => ({
      landedWork: sum.landedWork + day.landedWork,
      landedLines: sum.landedLines + day.landedLines,
    }),
    { landedWork: 0, landedLines: 0 },
  )
  let goal: RepoGoalProgress | null = null
  if (repo.goal) {
    const progress = goalProgressFor(
      repo.goal,
      repo.repo,
      daysAsc.map((day) => ({
        day: day.day,
        prs: day.prs.map((pr) => ({ repo: pr.repo, landedLines: pr.landedLines })),
      })),
      core.today,
    )
    goal = {
      repo: repo.repo,
      repoName: repo.repoName,
      displayName: repo.repoName,
      goal: repo.goal,
      ...progress,
    }
  }
  return {
    repo: repo.repo,
    repoName: repo.repoName,
    displayName: repo.repoName,
    today: core.today,
    prs: daysAsc.flatMap((day) => day.prs).sort((a, b) => b.mergedAt.localeCompare(a.mergedAt)),
    days,
    weeks: aggregateWeeks(daysAsc),
    overall,
    bestDay: bestOf(days),
    goal,
  }
}

function dayDetailFor(core: Core, params: FixtureParams): DayDetail {
  const day = params.day ?? core.today
  const dayMap = new Map(core.days.map((entry) => [entry.day, entry]))
  const summary = dayMap.get(day) ?? emptyDay(day)
  const start = weekStart(day)
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(start, index))
  const weekTop: PrSummary[] = weekDays
    .flatMap((entry) => dayMap.get(entry)?.prs ?? [])
    .sort((a, b) => b.landedLines - a.landedLines)
    .slice(0, 5)
  return {
    ...summary,
    weekStartDay: start,
    weekDays: weekDays.map((entry) => ({
      day: entry,
      landedWork: dayMap.get(entry)?.landedWork ?? 0,
      isFuture: entry > core.today,
    })),
    weekLandedWork: weekDays.reduce((sum, entry) => sum + (dayMap.get(entry)?.landedWork ?? 0), 0),
    weekLandedLines: weekDays.reduce((sum, entry) => sum + (dayMap.get(entry)?.landedLines ?? 0), 0),
    weekTop,
    timeZone: TZ,
    timeZoneLabel: timeZoneLabel(TZ),
  }
}

function digestBase(core: Core): DigestData {
  const start = weekStart(core.today)
  const dayMap = new Map(core.days.map((day) => [day.day, day]))
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(start, index)
    const summary = dayMap.get(day)
    return { day, landedWork: summary?.landedWork ?? 0, landedLines: summary?.landedLines ?? 0 }
  })
  const active = days.filter((day) => day.day <= core.today)
  const prs = active.flatMap((day) => dayMap.get(day.day)?.prs ?? [])
  const repoMap = new Map<string, RepoTotal>()
  for (const day of active) {
    for (const total of dayMap.get(day.day)?.repos ?? []) {
      const entry = repoMap.get(total.repo) ?? { ...total, landedWork: 0, landedLines: 0 }
      entry.landedWork += total.landedWork
      entry.landedLines += total.landedLines
      repoMap.set(total.repo, entry)
    }
  }
  const weekDays = days.map((day) => dayMap.get(day.day)).filter((day): day is DaySummary => Boolean(day))
  return {
    weekStart: start,
    weekEnd: addDays(start, 6),
    landedWork: active.reduce((sum, day) => sum + day.landedWork, 0),
    landedLines: active.reduce((sum, day) => sum + day.landedLines, 0),
    repos: [...repoMap.values()].sort((a, b) => b.landedWork - a.landedWork),
    bestDay: bestOf(weekDays),
    streak: core.streak,
    days,
    topPrs: [...prs].sort((a, b) => b.landedLines - a.landedLines).slice(0, 5),
    prs,
    timeZone: TZ,
    timeZoneLabel: timeZoneLabel(TZ),
    streakConfig: STREAK,
  }
}

function narrativeFor(mode: FixtureMode, weekStartDay: string, weekEnd: string): DigestNarrative {
  const paragraph =
    mode === 'worst'
      ? `The week opened with a burst of settlement-reconciliation work across northwind-industries/enterprise-onboarding-platform-services-international and 王秀英产品设计与工程平台服务, then slowed to a crawl while the payment gateway stayed down. Reviewers spent most of their time on ${LONG_TITLE.slice(0, 140)}… — see https://example.com/workspaces/northwind-industries/projects/q3-launch/docs/9f8e7d6c5b4a for the full postmortem.`
      : mode === 'empty'
        ? 'A quiet week: nothing landed in any tracked repository.'
        : 'A steady week of small, finished changes: four repos moved, with the biggest day landing midweek.'
  const leastMoved =
    mode === 'worst'
      ? 'Đặng Thị Ngọc Hân — cổng thông tin nội bộ did not move at all this week.'
      : 'Nothing stalled this week.'
  return {
    weekStart: weekStartDay,
    weekEnd,
    generation: 'fixture',
    paragraph,
    leastMoved,
    source: 'template',
    generatedAt: nowIso(),
  }
}

function pullTimes(core: Core): { createdAt: string; mergedAt: string; landedLines: number }[] {
  return core.days.flatMap((day) =>
    day.prs.map((pr) => {
      const merged = Date.parse(pr.mergedAt)
      const leadHours = 1 + (pr.number % 37)
      return {
        createdAt: new Date(merged - leadHours * 3600 * 1000).toISOString(),
        mergedAt: pr.mergedAt,
        landedLines: pr.landedLines,
      }
    }),
  )
}

function flowFor(core: Core, mode: FixtureMode): FlowData {
  const today = core.today
  const window = flowWindow(today)
  const now = new Date()
  const pulls = pullTimes(core)
  const windowPulls = flowWindowPulls(pulls, today)
  const reviews: FlowReviewPr[] = core.days
    .flatMap((day) => day.prs)
    .slice(0, 24)
    .map((pr, index) => ({
      repo: pr.repo,
      number: pr.number,
      author: pr.author,
      reviews: [{ author: 'benstokoe', createdAt: pr.mergedAt }],
      comments: index % 2 === 0 ? [{ author: 'benstokoe', createdAt: pr.mergedAt }] : [],
    }))
  const weeks = weeklyMerges(pulls, today)
  const merged = {
    unavailable: false,
    weeks,
    allTime: timeToMergeStats(pulls),
    windowMerged: windowPulls.length,
    totalMerged: pulls.length,
    sizes: sizeDistribution(windowPulls),
  }
  const review = reviewSummary(reviews, 'benstokoe', today)
  const aged = agingDistribution(
    core.open.map((item) => ({
      createdAt: new Date(now.getTime() - item.ageHours * 3600 * 1000).toISOString(),
    })),
    now,
  )
  const open: FlowOpenItem[] = core.open
    .map((item) => ({
      repo: item.repo,
      repoName: core.repos.find((repo) => repo.repo === item.repo)?.repoName ?? item.repo,
      number: item.number,
      title: item.title,
      url: `https://github.com/${item.repo}/pull/${item.number}`,
      createdAt: new Date(now.getTime() - item.ageHours * 3600 * 1000).toISOString(),
      isDraft: Boolean(item.isDraft),
      ageDays: item.ageHours / 24,
    }))
    .sort((a, b) => (b.ageDays ?? -1) - (a.ageDays ?? -1) || a.number - b.number)
  const waiting: FlowWaitingItem[] = core.waiting.map((item) => ({
    repo: item.repo,
    repoName: core.repos.find((repo) => repo.repo === item.repo)?.repoName ?? item.repo,
    number: item.number,
    title: item.title,
    url: `https://github.com/${item.repo}/pull/${item.number}`,
    author: item.author,
    createdAt: new Date(now.getTime() - item.ageHours * 3600 * 1000).toISOString(),
    ageDays: item.ageHours / 24,
  }))
  if (mode === 'worst') {
    merged.windowMerged = 999999
    merged.totalMerged = 1234567
    if (weeks.length > 0) weeks[weeks.length - 1].merged = 999999
    review.prsReviewed = 99999
    review.reviews = 888888
    review.comments = 777777
    review.total = review.reviews + review.comments
  }
  return {
    today,
    startDay: window.startDay,
    endDay: window.endDay,
    generatedAt: nowIso(),
    merged,
    reviews: { unavailable: false, ...review },
    open: { unavailable: false, total: open.length, buckets: aged.buckets, prs: open },
    waiting: { unavailable: false, total: waiting.length, prs: waiting },
  }
}

function yearFor(core: Core, mode: FixtureMode, params: FixtureParams): ReturnType<typeof summarizeYear> {
  const year = params.year ?? Number(core.today.slice(0, 4))
  const pulls = core.days.flatMap((day) =>
    day.prs.map((pr) => ({
      repo: pr.repo,
      repoName: pr.repoName,
      mergedAt: pr.mergedAt,
      landedLines: pr.landedLines,
      source: pr.source,
    })),
  )
  const data = summarizeYear(year, core.today, pulls, { streakConfig: STREAK, timeZone: TZ })
  if (mode === 'worst') {
    data.overall = { landedWork: 1234567, landedLines: 9876543210 }
  }
  return data
}

function settingsFor(core: Core): SettingsData {
  const repos: RepoSetting[] = core.repos.map((repo) => ({
    fullName: repo.repo,
    name: repo.repo.split('/')[1] ?? repo.repo,
    displayName: repo.repoName,
    description: repo.description,
    hidden: Boolean(repo.hidden),
    goal: repo.goal ?? null,
  }))
  return { repos, streak: STREAK }
}

function slackFor(mode: FixtureMode): SlackSettingsView {
  if (mode === 'empty') {
    return {
      configured: false,
      frequency: 'daily',
      enabled: true,
      webhookHint: null,
      lastSentAt: null,
      lastSentPeriod: null,
      lastSentMarker: null,
    }
  }
  return {
    configured: true,
    frequency: mode === 'worst' ? 'weekly' : 'daily',
    enabled: true,
    webhookHint:
      mode === 'worst'
        ? 'https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'
        : 'https://hooks.slack.com/services/T00000000/B00000000/••••••••abcd',
    lastSentAt: new Date(Date.now() - 3600 * 1000).toISOString(),
    lastSentPeriod: mode === 'worst' ? 'weekly' : 'daily',
    lastSentMarker: mode === 'worst' ? `cairn-slack-${'x'.repeat(80)}` : 'cairn-slack-2027-01-01',
  }
}

function profileFor(core: Core, mode: FixtureMode, params: FixtureParams): PublicProfileResult {
  const login = params.login && /^[A-Za-z0-9-]+$/.test(params.login) ? params.login : 'benstokoe'
  const snapshot = {
    today: core.today,
    generatedAt: nowIso(),
    gridStart: addDays(weekStart(core.today), -7 * (GRID_WEEKS - 1)),
    streak: core.streak,
    publicRepos: core.repos.map((repo) => repo.repo),
    days: core.days.map((day) => ({
      day: day.day,
      prs: day.prs.map((pr) => ({
        repo: pr.repo,
        repoName: pr.repoName,
        number: pr.number,
        title: pr.title,
        url: pr.url,
        mergedAt: pr.mergedAt,
        landedLines: pr.landedLines,
      })),
    })),
  }
  const profile: ProfileData | null = buildPublicProfile(snapshot, login)
  if (!profile) {
    return {
      status: 'ok',
      login,
      profile: {
        login,
        updatedAt: nowIso(),
        today: core.today,
        windowStart: core.today,
        windowEnd: core.today,
        streak: core.streak,
        totals: { landedWork: 0, landedLines: 0, repos: 0, activeDays: 0 },
        thisYear: { year: Number(core.today.slice(0, 4)), landedWork: 0, landedLines: 0, activeDays: 0 },
        bestDay: null,
        bestMonth: null,
        topRepos: [],
        highlights: [],
      },
    }
  }
  if (mode === 'worst') {
    profile.totals = { landedWork: 999999, landedLines: 99999999, repos: 123, activeDays: 365 }
    profile.streak = 999
  }
  return { status: 'ok', login, profile }
}

function milestonesForCore(core: Core) {
  return milestonesFor({
    today: core.today,
    earliestDay: core.earliestDay,
    days: core.days.map((day) => ({
      day: day.day,
      landedWork: day.landedWork,
      landedLines: day.landedLines,
    })),
    streak: core.streak,
    streakConfig: STREAK,
  })
}

export function fixtureFor(kind: FixtureKind, mode: FixtureMode, params: FixtureParams = {}): unknown {
  const core = buildCore(mode)
  switch (kind) {
    case 'dashboard':
      return dashboardFor(core)
    case 'allTime':
      return allTimeFor(core)
    case 'repoDetail':
      return repoDetailFor(core, params)
    case 'dayDetail':
      return dayDetailFor(core, params)
    case 'digest': {
      const digest = digestBase(core)
      return { ...digest, narrative: narrativeFor(mode, digest.weekStart, digest.weekEnd) }
    }
    case 'year':
      return yearFor(core, mode, params)
    case 'milestones':
      return milestonesForCore(core)
    case 'flow':
      return flowFor(core, mode)
    case 'settings':
      return settingsFor(core)
    case 'slackSettings':
      return slackFor(mode)
    case 'recordHighlights':
      return { newRecords: newRecords(recordsInput(core)) }
    case 'profile':
      return profileFor(core, mode, params)
  }
}
