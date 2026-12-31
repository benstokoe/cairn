import { formatDayLabel, plural, TIME_ZONE_LABEL } from './domain'
import { formatNumber } from './format'
import { type GoalMetric, goalUnit } from './goals'

export type SlackFrequency = 'daily' | 'weekly'

const WEBHOOK_HOST = 'hooks.slack.com'
const WEBHOOK_PATH_PREFIXES = new Set(['services', 'triggers'])

export function normalizeSlackWebhook(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (url.hostname !== WEBHOOK_HOST) return null
  if (url.search || url.hash) return null
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts.length < 4) return null
  if (!WEBHOOK_PATH_PREFIXES.has(parts[0] ?? '')) return null
  return `${url.origin}/${parts.join('/')}`
}

export function maskSlackWebhook(value: string): string {
  const trimmed = value.trim()
  let host = WEBHOOK_HOST
  let pathname = trimmed
  try {
    const url = new URL(trimmed)
    host = url.hostname || WEBHOOK_HOST
    pathname = url.pathname
  } catch {
    pathname = trimmed
  }
  const tail = pathname.replace(/\/+$/, '').split('/').pop() ?? ''
  const visible = tail.length >= 8 ? tail.slice(-4) : ''
  return visible ? `https://${host}/…${visible}` : `https://${host}/…`
}

export function redactSlackWebhook(text: string, webhookUrl?: string): string {
  let out = text
  if (webhookUrl) out = out.split(webhookUrl).join(maskSlackWebhook(webhookUrl))
  return out.replace(/https:\/\/hooks\.slack\.com\/[^\s"'<>)]+/g, (match) => maskSlackWebhook(match))
}

export function escapeSlackText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function slackLink(url: string, label: string): string {
  const safeUrl = url.replace(/\|/g, '%7C').replace(/</g, '%3C').replace(/>/g, '%3E')
  return `<${safeUrl}|${escapeSlackText(label)}>`
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value
  return `${value.slice(0, max - 1).trimEnd()}…`
}

function dayLabelWithYear(day: string): string {
  return `${formatDayLabel(day)} ${day.slice(0, 4)}`
}

function rangeLabel(start: string, end: string): string {
  if (start === end) return dayLabelWithYear(start)
  if (start.slice(0, 4) === end.slice(0, 4)) {
    return `${formatDayLabel(start)} – ${formatDayLabel(end)} ${end.slice(0, 4)}`
  }
  return `${dayLabelWithYear(start)} – ${dayLabelWithYear(end)}`
}

export type SlackDigestPr = {
  repo: string
  repoName: string
  number: number
  title: string
  url: string
  landedLines: number
}

export type SlackDigestRepo = {
  repoName: string
  landedWork: number
  landedLines: number
}

export type SlackDigestGoal = {
  displayName: string
  periodLabel: string
  copy: string
  met: boolean
}

export type SlackDigestInput = {
  frequency: SlackFrequency
  periodStart: string
  periodEnd: string
  landedWork: number
  landedLines: number
  repos: SlackDigestRepo[]
  prs: SlackDigestPr[]
  streak: number
  bestDay: { day: string; landedWork: number; landedLines: number } | null
  weeklyGoal: { target: number; landedWork: number }
  repoGoals: SlackDigestGoal[]
  dashboardUrl: string
  digestUrl: string
  test?: boolean
}

export type SlackBlock =
  | { type: 'header'; text: { type: 'plain_text'; text: string; emoji: false } }
  | { type: 'context'; elements: { type: 'mrkdwn'; text: string }[] }
  | {
      type: 'section'
      text?: { type: 'mrkdwn'; text: string }
      fields?: { type: 'mrkdwn'; text: string }[]
    }
  | {
      type: 'actions'
      elements: {
        type: 'button'
        text: { type: 'plain_text'; text: string; emoji: false }
        url: string
        style?: 'primary'
      }[]
    }

export type SlackMessage = {
  text: string
  blocks: SlackBlock[]
}

export type SlackGoalDay = {
  day: string
  prs: { repo: string; landedLines: number }[]
}

export function goalCopy(
  metric: GoalMetric,
  target: number,
  current: number,
): { copy: string; met: boolean } {
  const unit = goalUnit(metric, target)
  const met = current >= target
  return {
    copy: `${formatNumber(current)} of ${formatNumber(target)} ${unit}${met ? ' · met' : ''}`,
    met,
  }
}

export function goalCurrentInRange(
  goal: { metric: GoalMetric },
  repo: string,
  days: SlackGoalDay[],
  from: string,
  to: string,
): number {
  const key = repo.toLowerCase()
  let total = 0
  for (const day of days) {
    if (day.day < from || day.day > to) continue
    for (const pr of day.prs) {
      if (pr.repo.toLowerCase() !== key) continue
      total += goal.metric === 'lines' ? pr.landedLines : 1
    }
  }
  return total
}

const MAX_PRS = 6
const MAX_REPOS = 5
const MAX_GOALS = 8

function streakCopy(streak: number): string {
  if (streak <= 0) return 'No active streak'
  return `${streak} ${plural(streak, 'day')}`
}

function prLine(pr: SlackDigestPr): string {
  const label = `${pr.repoName}#${pr.number}`
  const title = escapeSlackText(truncate(pr.title.replace(/\s+/g, ' ').trim(), 68))
  return `• ${slackLink(pr.url, label)} ${title} · ${formatNumber(pr.landedLines)} ${plural(pr.landedLines, 'line')}`
}

export function buildSlackMessage(input: SlackDigestInput): SlackMessage {
  const daily = input.frequency === 'daily'
  const kind = daily ? 'daily' : 'weekly'
  const title = input.test ? `Cairn ${kind} digest (test)` : `Cairn ${kind} digest`
  const range = rangeLabel(input.periodStart, input.periodEnd)
  const goalLabel = daily ? "This week's goal" : "Last week's goal"
  const weeklyGoal = goalCopy('prs', input.weeklyGoal.target, input.weeklyGoal.landedWork)
  const prs = [...input.prs].sort(
    (a, b) => b.landedLines - a.landedLines || a.repoName.localeCompare(b.repoName) || a.number - b.number,
  )
  const repoGoals = input.repoGoals.slice(0, MAX_GOALS)
  const extraGoals = input.repoGoals.length - repoGoals.length
  const shownPrs = prs.slice(0, MAX_PRS)
  const extraPrs = prs.length - shownPrs.length
  const shownRepos = input.repos.slice(0, MAX_REPOS)
  const extraRepos = input.repos.length - shownRepos.length

  const blocks: SlackBlock[] = [
    { type: 'header', text: { type: 'plain_text', text: title, emoji: false } },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `${range} · ${TIME_ZONE_LABEL}${input.test ? ' · Test message, not the scheduled digest' : ''}`,
        },
      ],
    },
    {
      type: 'section',
      fields: [
        { type: 'mrkdwn', text: `*PRs merged*\n${formatNumber(input.landedWork)}` },
        { type: 'mrkdwn', text: `*Landed lines*\n${formatNumber(input.landedLines)}` },
        { type: 'mrkdwn', text: `*Streak*\n${streakCopy(input.streak)}` },
        ...(!daily && input.bestDay
          ? [
              {
                type: 'mrkdwn' as const,
                text: `*Best day*\n${formatDayLabel(input.bestDay.day)} · ${input.bestDay.landedWork} ${plural(input.bestDay.landedWork, 'PR')}`,
              },
            ]
          : []),
      ],
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${goalLabel}*\n${weeklyGoal.copy}`,
      },
    },
  ]

  if (repoGoals.length > 0) {
    const lines = repoGoals.map(
      (goal) => `• *${escapeSlackText(goal.displayName)}* (${goal.periodLabel}): ${goal.copy}`,
    )
    if (extraGoals > 0) lines.push(`• +${extraGoals} more ${plural(extraGoals, 'goal')}`)
    blocks.push({
      type: 'section',
      text: { type: 'mrkdwn', text: `*Repo goals*\n${lines.join('\n')}` },
    })
  }

  if (!daily && shownRepos.length > 0) {
    const lines = shownRepos.map(
      (repo) =>
        `• *${escapeSlackText(repo.repoName)}* ${repo.landedWork} ${plural(repo.landedWork, 'PR')} · ${formatNumber(repo.landedLines)} ${plural(repo.landedLines, 'line')}`,
    )
    if (extraRepos > 0) lines.push(`• +${extraRepos} more ${plural(extraRepos, 'repo')}`)
    blocks.push({
      type: 'section',
      text: { type: 'mrkdwn', text: `*By repo*\n${lines.join('\n')}` },
    })
  }

  const prHeading = daily ? 'PRs merged yesterday' : 'PRs merged last week'
  const quiet = daily ? 'Quiet day — no PRs merged yesterday.' : 'Quiet week — no PRs merged last week.'
  const prLines = shownPrs.map(prLine)
  if (extraPrs > 0) prLines.push(`• +${extraPrs} more ${plural(extraPrs, 'PR')} on Cairn`)
  blocks.push({
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: `*${prHeading}*\n${prLines.length > 0 ? prLines.join('\n') : quiet}`,
    },
  })

  blocks.push({
    type: 'actions',
    elements: [
      {
        type: 'button',
        text: { type: 'plain_text', text: 'Open Cairn', emoji: false },
        url: input.dashboardUrl,
        style: 'primary',
      },
      ...(!daily
        ? [
            {
              type: 'button' as const,
              text: { type: 'plain_text' as const, text: 'Weekly digest', emoji: false as const },
              url: input.digestUrl,
            },
          ]
        : []),
    ],
  })

  const fallbackLines = [
    `${title} · ${range}`,
    `${formatNumber(input.landedWork)} ${plural(input.landedWork, 'PR')} · ${formatNumber(input.landedLines)} ${plural(input.landedLines, 'line')} · ${streakCopy(input.streak)}`,
    `${goalLabel}: ${weeklyGoal.copy}`,
    ...(repoGoals.length > 0
      ? [
          'Repo goals:',
          ...repoGoals.map((goal) => `• ${goal.displayName} (${goal.periodLabel}): ${goal.copy}`),
        ]
      : []),
    ...(!daily && input.bestDay
      ? [
          `Best day: ${formatDayLabel(input.bestDay.day)} · ${input.bestDay.landedWork} ${plural(input.bestDay.landedWork, 'PR')}`,
        ]
      : []),
    ...(shownPrs.length > 0
      ? [
          daily ? 'PRs merged yesterday:' : 'PRs merged last week:',
          ...shownPrs.map((pr) => {
            const label = `${pr.repoName}#${pr.number}`
            return `• ${label} ${pr.title.replace(/\s+/g, ' ').trim()} · ${formatNumber(pr.landedLines)} ${plural(pr.landedLines, 'line')}`
          }),
          ...(extraPrs > 0 ? [`• +${extraPrs} more on Cairn`] : []),
        ]
      : [quiet]),
    `Open Cairn: ${input.dashboardUrl}`,
  ]

  return { text: fallbackLines.join('\n'), blocks }
}
