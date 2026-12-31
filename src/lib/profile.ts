const LOGIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

export function canonicalLogin(raw: string): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!LOGIN_RE.test(trimmed)) return null
  return trimmed
}

export function loginMatches(rawLogin: string, configuredUser: string): string | null {
  const candidate = canonicalLogin(rawLogin)
  const configured = canonicalLogin(configuredUser)
  if (!candidate || !configured) return null
  return candidate.toLowerCase() === configured.toLowerCase() ? configured : null
}

export type ProfileHighlight = {
  repo: string
  repoName: string
  number: number
  title: string
  url: string
  mergedAt: string
  day: string
  landedLines: number
}

export type ProfileRepoTotal = {
  repo: string
  repoName: string
  landedWork: number
  landedLines: number
}

export type ProfileData = {
  login: string
  updatedAt: string
  today: string
  windowStart: string
  windowEnd: string
  streak: number
  totals: {
    landedWork: number
    landedLines: number
    repos: number
    activeDays: number
  }
  thisYear: {
    year: number
    landedWork: number
    landedLines: number
    activeDays: number
  }
  bestDay: { day: string; landedWork: number; landedLines: number } | null
  bestMonth: { month: string; label: string; landedWork: number; landedLines: number } | null
  topRepos: ProfileRepoTotal[]
  highlights: ProfileHighlight[]
}

type SnapshotDay = { day?: unknown; prs?: unknown }

export type ProfileSnapshot = {
  today?: unknown
  generatedAt?: unknown
  gridStart?: unknown
  streak?: unknown
  publicRepos?: unknown
  days?: unknown
}

type PublicPull = {
  repo: string
  repoName: string
  number: number
  title: string
  url: string
  mergedAt: string
  day: string
  landedLines: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function safeCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

function repoNameFromFullName(repo: string): string {
  return repo.split('/')[1] ?? repo
}

function monthLabel(month: string): string {
  const [year, m] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, m - 1, 1)))
}

function publicReposSet(value: unknown): Set<string> | null {
  if (!Array.isArray(value)) return null
  const repos = new Set<string>()
  for (const entry of value) {
    if (typeof entry === 'string' && entry.trim()) repos.add(entry.trim().toLowerCase())
  }
  return repos.size > 0 ? repos : null
}

function windowStartFor(data: ProfileSnapshot, today: string, days: SnapshotDay[]): string {
  if (typeof data.gridStart === 'string' && DAY_RE.test(data.gridStart) && data.gridStart <= today) {
    return data.gridStart
  }
  const first = days
    .map((entry) => (typeof entry.day === 'string' && DAY_RE.test(entry.day) ? entry.day : null))
    .filter((day): day is string => Boolean(day))
    .sort()[0]
  return first && first <= today ? first : today
}

function collectPublicPulls(
  data: ProfileSnapshot,
  repoKeys: Set<string>,
  windowStart: string,
  today: string,
): PublicPull[] {
  if (!Array.isArray(data.days)) return []
  const pulls: PublicPull[] = []
  for (const rawDay of data.days) {
    if (!isRecord(rawDay)) continue
    const dayEntry = rawDay as SnapshotDay
    if (typeof dayEntry.day !== 'string' || !DAY_RE.test(dayEntry.day)) continue
    const day = dayEntry.day
    if (day < windowStart || day > today) continue
    if (!Array.isArray(dayEntry.prs)) continue
    for (const rawPull of dayEntry.prs) {
      if (!isRecord(rawPull)) continue
      const repo = typeof rawPull.repo === 'string' ? rawPull.repo.trim() : ''
      if (!repo || !repoKeys.has(repo.toLowerCase())) continue
      const title = typeof rawPull.title === 'string' ? rawPull.title : ''
      const url = typeof rawPull.url === 'string' ? rawPull.url : ''
      const repoName =
        typeof rawPull.repoName === 'string' && rawPull.repoName.trim()
          ? rawPull.repoName.trim()
          : repoNameFromFullName(repo)
      const mergedAt =
        typeof rawPull.mergedAt === 'string' && rawPull.mergedAt ? rawPull.mergedAt : `${day}T00:00:00.000Z`
      pulls.push({
        repo,
        repoName,
        number: safeCount(rawPull.number),
        title,
        url,
        mergedAt,
        day,
        landedLines: safeCount(rawPull.landedLines),
      })
    }
  }
  return pulls
}

export function buildPublicProfile(
  data: ProfileSnapshot | null | undefined,
  login: string,
): ProfileData | null {
  if (!isRecord(data)) return null
  const canonical = canonicalLogin(login)
  if (!canonical) return null
  if (typeof data.today !== 'string' || !DAY_RE.test(data.today)) return null
  if (!Array.isArray(data.days)) return null
  const repoKeys = publicReposSet(data.publicRepos)
  if (!repoKeys) return null

  const today = data.today
  const windowStart = windowStartFor(data, today, data.days as SnapshotDay[])
  const pulls = collectPublicPulls(data, repoKeys, windowStart, today)

  const totals = { landedWork: 0, landedLines: 0, repos: 0, activeDays: 0 }
  const dayTotals = new Map<string, { day: string; landedWork: number; landedLines: number }>()
  const monthTotals = new Map<string, { month: string; landedWork: number; landedLines: number }>()
  const repoTotals = new Map<string, ProfileRepoTotal>()
  const activeDays = new Set<string>()
  const yearKey = today.slice(0, 4)
  const thisYear = { year: Number(yearKey), landedWork: 0, landedLines: 0, activeDays: 0 }
  const yearDays = new Set<string>()

  for (const pull of pulls) {
    totals.landedWork += 1
    totals.landedLines += pull.landedLines
    activeDays.add(pull.day)

    const day = dayTotals.get(pull.day) ?? { day: pull.day, landedWork: 0, landedLines: 0 }
    day.landedWork += 1
    day.landedLines += pull.landedLines
    dayTotals.set(pull.day, day)

    const monthKey = pull.day.slice(0, 7)
    const month = monthTotals.get(monthKey) ?? { month: monthKey, landedWork: 0, landedLines: 0 }
    month.landedWork += 1
    month.landedLines += pull.landedLines
    monthTotals.set(monthKey, month)

    const repoKey = pull.repo.toLowerCase()
    const repo = repoTotals.get(repoKey) ?? {
      repo: pull.repo,
      repoName: pull.repoName,
      landedWork: 0,
      landedLines: 0,
    }
    repo.landedWork += 1
    repo.landedLines += pull.landedLines
    repoTotals.set(repoKey, repo)

    if (pull.day.startsWith(`${yearKey}-`)) {
      thisYear.landedWork += 1
      thisYear.landedLines += pull.landedLines
      yearDays.add(pull.day)
    }
  }
  totals.repos = repoTotals.size
  totals.activeDays = activeDays.size
  thisYear.activeDays = yearDays.size

  const bestDay =
    [...dayTotals.values()].sort(
      (a, b) => b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.day.localeCompare(b.day),
    )[0] ?? null

  const bestMonthEntry = [...monthTotals.values()].sort(
    (a, b) => b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.month.localeCompare(b.month),
  )[0]
  const bestMonth = bestMonthEntry ? { ...bestMonthEntry, label: monthLabel(bestMonthEntry.month) } : null

  const topRepos = [...repoTotals.values()]
    .sort(
      (a, b) => b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.repo.localeCompare(b.repo),
    )
    .slice(0, 5)

  const highlights: ProfileHighlight[] = pulls
    .slice()
    .sort(
      (a, b) =>
        (Date.parse(b.mergedAt) || 0) - (Date.parse(a.mergedAt) || 0) ||
        b.number - a.number ||
        a.repo.localeCompare(b.repo) ||
        a.url.localeCompare(b.url),
    )
    .slice(0, 6)
    .map((pull) => ({
      repo: pull.repo,
      repoName: pull.repoName,
      number: pull.number,
      title: pull.title,
      url: pull.url,
      mergedAt: pull.mergedAt,
      day: pull.day,
      landedLines: pull.landedLines,
    }))

  const streak =
    typeof data.streak === 'number' && Number.isFinite(data.streak) ? Math.max(0, Math.floor(data.streak)) : 0
  const updatedAt = typeof data.generatedAt === 'string' && data.generatedAt ? data.generatedAt : today

  return {
    login: canonical,
    updatedAt,
    today,
    windowStart,
    windowEnd: today,
    streak,
    totals,
    thisYear,
    bestDay,
    bestMonth,
    topRepos,
    highlights,
  }
}
