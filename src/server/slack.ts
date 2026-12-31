import { addDays, dayOfWeek, toDayString, weekStart } from '~/lib/domain'
import { goalPeriodLabel } from '~/lib/goals'
import {
  buildSlackMessage,
  goalCopy,
  goalCurrentInRange,
  maskSlackWebhook,
  normalizeSlackWebhook,
  redactSlackWebhook,
  type SlackDigestGoal,
  type SlackDigestInput,
  type SlackDigestPr,
  type SlackDigestRepo,
  type SlackFrequency,
  type SlackMessage,
} from '~/lib/slack'
import { type DashboardData, loadDashboard } from './dashboard'
import {
  readSlackConfig,
  readSlackLastSent,
  type SlackConfig,
  type SlackLastSent,
  storedGitHubToken,
  writeSlackConfig,
  writeSlackLastSent,
} from './slack-store'

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function publicBaseUrl(override?: string): string {
  const explicit = override?.trim()
  if (explicit) return explicit.replace(/\/+$/, '')
  let runtime: string | undefined
  try {
    runtime = typeof process !== 'undefined' ? process.env?.CAIRN_PUBLIC_URL?.trim() : undefined
  } catch {
    runtime = undefined
  }
  let configured = runtime
  if (!configured) {
    try {
      configured = (import.meta.env.VITE_CAIRN_PUBLIC_URL as string | undefined)?.trim()
    } catch {
      configured = undefined
    }
  }
  return (configured || 'http://127.0.0.1:5173').replace(/\/+$/, '')
}

function repoGoalLine(progress: DashboardData['repoGoals'][number], current: number): SlackDigestGoal {
  const { copy, met } = goalCopy(progress.goal.metric, progress.goal.target, current)
  return {
    displayName: progress.displayName,
    periodLabel: goalPeriodLabel(progress.goal.period),
    copy,
    met,
  }
}

function repoListFromPrs(prs: SlackDigestPr[]): SlackDigestRepo[] {
  const totals = new Map<string, SlackDigestRepo>()
  for (const pr of prs) {
    const current = totals.get(pr.repo) ?? {
      repoName: pr.repoName,
      landedWork: 0,
      landedLines: 0,
    }
    current.landedWork += 1
    current.landedLines += pr.landedLines
    totals.set(pr.repo, current)
  }
  return [...totals.values()].sort(
    (a, b) =>
      b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.repoName.localeCompare(b.repoName),
  )
}

export function buildSlackDigestInput(
  data: DashboardData,
  frequency: SlackFrequency,
  now: Date,
  baseUrl: string,
  test = false,
): SlackDigestInput {
  const today = toDayString(now)
  const base = baseUrl.replace(/\/+$/, '')
  const dashboardUrl = `${base}/`
  const digestUrl = `${base}/digest`
  if (frequency === 'daily') {
    const day = addDays(today, -1)
    const summary = data.days.find((entry) => entry.day === day)
    return {
      frequency,
      periodStart: day,
      periodEnd: day,
      landedWork: summary?.landedWork ?? 0,
      landedLines: summary?.landedLines ?? 0,
      repos: summary?.repos ?? [],
      prs: summary?.prs ?? [],
      streak: data.streak,
      bestDay: null,
      weeklyGoal: { target: data.goal.target, landedWork: data.goal.landedWork },
      repoGoals: data.repoGoals.map((progress) => repoGoalLine(progress, progress.current)),
      dashboardUrl,
      digestUrl,
      test,
    }
  }

  const start = addDays(weekStart(today), -7)
  const end = addDays(start, 6)
  const weekDays = data.days.filter((entry) => entry.day >= start && entry.day <= end)
  const prs: SlackDigestPr[] = weekDays
    .flatMap((day) => day.prs)
    .sort(
      (a, b) => b.landedLines - a.landedLines || a.repoName.localeCompare(b.repoName) || a.number - b.number,
    )
  const landedWork = weekDays.reduce((sum, day) => sum + day.landedWork, 0)
  const landedLines = weekDays.reduce((sum, day) => sum + day.landedLines, 0)
  let bestDay: SlackDigestInput['bestDay'] = null
  for (const day of weekDays) {
    if (day.landedWork === 0) continue
    if (
      !bestDay ||
      day.landedWork > bestDay.landedWork ||
      (day.landedWork === bestDay.landedWork && day.landedLines > bestDay.landedLines)
    ) {
      bestDay = { day: day.day, landedWork: day.landedWork, landedLines: day.landedLines }
    }
  }
  const monthStart = `${end.slice(0, 7)}-01`
  const repoGoals = data.repoGoals.map((progress) => {
    const from = progress.goal.period === 'week' ? start : monthStart
    return repoGoalLine(progress, goalCurrentInRange(progress.goal, progress.repo, data.days, from, end))
  })

  return {
    frequency,
    periodStart: start,
    periodEnd: end,
    landedWork,
    landedLines,
    repos: repoListFromPrs(prs),
    prs,
    streak: data.streak,
    bestDay,
    weeklyGoal: { target: data.goal.target, landedWork },
    repoGoals,
    dashboardUrl,
    digestUrl,
    test,
  }
}

export function slackMarkerFor(frequency: SlackFrequency, today: string): string {
  if (frequency === 'weekly') return `weekly:${addDays(weekStart(today), -7)}`
  return `daily:${addDays(today, -1)}`
}

export function isSlackScheduledDay(frequency: SlackFrequency, today: string): boolean {
  return frequency === 'daily' || dayOfWeek(today) === 0
}

export async function postSlackMessage(webhookUrl: string, message: SlackMessage): Promise<void> {
  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ text: message.text, blocks: message.blocks }),
  })
  const body = (await response.text().catch(() => '')).trim()
  if (!response.ok) {
    throw new Error(`Slack webhook returned ${response.status}${body ? `: ${body.slice(0, 200)}` : ''}`)
  }
}

export type SlackDigestRun =
  | { sent: true; marker: string; period: SlackFrequency; sentAt: string }
  | {
      sent: false
      reason: 'disabled' | 'not-scheduled-day' | 'already-sent' | 'no-token' | 'failed'
      marker?: string
      error?: string
    }

export type SlackDigestDeps = {
  readConfig?: () => Promise<SlackConfig | null>
  readLastSent?: () => Promise<SlackLastSent | null>
  writeLastSent?: (entry: SlackLastSent) => Promise<void>
  storedToken?: () => Promise<string | null>
  loadData?: (token: string, now: Date) => Promise<DashboardData>
  post?: (webhookUrl: string, message: SlackMessage) => Promise<void>
  baseUrl?: string
  log?: (line: string) => void
  warn?: (line: string) => void
}

export async function runSlackDigest(now = new Date(), deps: SlackDigestDeps = {}): Promise<SlackDigestRun> {
  const readConfig = deps.readConfig ?? readSlackConfig
  const readLastSent = deps.readLastSent ?? readSlackLastSent
  const writeLastSent = deps.writeLastSent ?? writeSlackLastSent
  const getStoredToken = deps.storedToken ?? storedGitHubToken
  const loadData = deps.loadData ?? loadDashboard
  const post = deps.post ?? postSlackMessage
  const log = deps.log ?? ((line: string) => console.log(line))
  const warn = deps.warn ?? ((line: string) => console.warn(line))

  const config = await readConfig()
  if (!config?.enabled || !config.webhookUrl) return { sent: false, reason: 'disabled' }

  const today = toDayString(now)
  const marker = slackMarkerFor(config.frequency, today)
  if (!isSlackScheduledDay(config.frequency, today)) {
    return { sent: false, reason: 'not-scheduled-day', marker }
  }

  const last = await readLastSent()
  if (last?.marker === marker) {
    log(`cairn: slack digest ${marker} already sent`)
    return { sent: false, reason: 'already-sent', marker }
  }

  const token = await getStoredToken()
  if (!token) {
    warn('cairn: slack digest skipped — no stored GitHub token. Sign in once to record one.')
    return { sent: false, reason: 'no-token', marker }
  }

  try {
    const data = await loadData(token, now)
    const input = buildSlackDigestInput(data, config.frequency, now, publicBaseUrl(deps.baseUrl))
    const message = buildSlackMessage(input)
    await post(config.webhookUrl, message)
    const entry: SlackLastSent = {
      marker,
      period: config.frequency,
      sentAt: now.toISOString(),
    }
    await writeLastSent(entry)
    log(`cairn: slack digest ${marker} sent`)
    return { sent: true, marker, period: config.frequency, sentAt: entry.sentAt }
  } catch (error) {
    const message = redactSlackWebhook(errorText(error), config.webhookUrl)
    warn(`cairn: slack digest ${marker} failed: ${message}`)
    return { sent: false, reason: 'failed', marker, error: message }
  }
}

export type SlackSettingsView = {
  configured: boolean
  frequency: SlackFrequency
  enabled: boolean
  webhookHint: string | null
  lastSentAt: string | null
  lastSentPeriod: SlackFrequency | null
  lastSentMarker: string | null
}

export async function readSlackSettingsView(): Promise<SlackSettingsView> {
  const [config, last] = await Promise.all([readSlackConfig(), readSlackLastSent()])
  return {
    configured: Boolean(config?.webhookUrl),
    frequency: config?.frequency ?? 'daily',
    enabled: config ? config.enabled : true,
    webhookHint: config?.webhookUrl ? maskSlackWebhook(config.webhookUrl) : null,
    lastSentAt: last?.sentAt ?? null,
    lastSentPeriod: last?.period ?? null,
    lastSentMarker: last?.marker ?? null,
  }
}

export type SlackSettingsInput = {
  webhookUrl?: string
  frequency: SlackFrequency
  enabled: boolean
}

export async function saveSlackSettings(
  input: SlackSettingsInput,
  now = new Date(),
): Promise<SlackSettingsView> {
  const current = await readSlackConfig()
  const frequency: SlackFrequency = input.frequency === 'weekly' ? 'weekly' : 'daily'
  const pending = (input.webhookUrl ?? '').trim()
  let webhookUrl = current?.webhookUrl ?? ''
  if (pending) {
    const normalized = normalizeSlackWebhook(pending)
    if (!normalized) {
      throw new Error(
        'That does not look like a Slack incoming webhook URL. It starts with https://hooks.slack.com/services/.',
      )
    }
    webhookUrl = normalized
  }
  if (!webhookUrl) throw new Error('Paste a Slack incoming webhook URL to save the digest.')
  const config: SlackConfig = {
    webhookUrl,
    frequency,
    enabled: Boolean(input.enabled),
    updatedAt: now.toISOString(),
  }
  await writeSlackConfig(config)
  return readSlackSettingsView()
}

export type SlackTestResult = { sent: true; sentAt: string }

export async function sendSlackTestMessage(
  token: string,
  now = new Date(),
  deps: Pick<SlackDigestDeps, 'readConfig' | 'loadData' | 'post' | 'baseUrl'> = {},
): Promise<SlackTestResult> {
  const config = await (deps.readConfig ?? readSlackConfig)()
  if (!config?.webhookUrl) throw new Error('Save a Slack webhook URL first.')
  try {
    const data = await (deps.loadData ?? loadDashboard)(token, now)
    const input = buildSlackDigestInput(data, config.frequency, now, publicBaseUrl(deps.baseUrl), true)
    await (deps.post ?? postSlackMessage)(config.webhookUrl, buildSlackMessage(input))
    return { sent: true, sentAt: now.toISOString() }
  } catch (error) {
    throw new Error(redactSlackWebhook(errorText(error), config.webhookUrl))
  }
}
