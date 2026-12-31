import { formatDayLabel, plural } from './domain'
import { formatNumber } from './format'

export const NARRATIVE_PROMPT_VERSION = 'v1'
export const NARRATIVE_SOURCE_PREFIX = 'What moved least:'
export const MAX_PROMPT_PRS = 40

export type NarrativePr = {
  repo: string
  repoName: string
  number: number
  title: string
  url?: string
  mergedAt: string
  landedLines: number
}

export type NarrativeRepo = {
  repo: string
  repoName: string
  landedWork: number
  landedLines: number
}

export type DigestNarrativeSource = {
  weekStart: string
  weekEnd: string
  landedWork: number
  landedLines: number
  repos: NarrativeRepo[]
  bestDay: { day: string; landedWork: number; landedLines: number } | null
  streak: number
  days: { day: string; landedWork: number; landedLines: number }[]
  prs: NarrativePr[]
}

export type NarrativeRepoFact = {
  repoName: string
  landedWork: number
  landedLines: number
}

export type NarrativePrFact = {
  repoName: string
  title: string
  landedLines: number
  mergedAt: string
}

export type NarrativeFacts = {
  weekStart: string
  weekEnd: string
  weekRange: string
  landedWork: number
  landedLines: number
  repoCount: number
  activeDays: number
  streak: number
  quiet: boolean
  repos: NarrativeRepoFact[]
  prs: NarrativePrFact[]
  bestDay: { day: string; landedWork: number; landedLines: number } | null
  leastMoved: NarrativeRepoFact | null
}

export type NarrativePrompt = {
  system: string
  user: string
}

export type NarrativeDraft = {
  paragraph: string
  leastMoved: string
}

const HYPHEN_DASHES = /[\u2013\u2014]/g
const ANY_DASH = /[\u2013\u2014]/
const NUMBER_TOKEN = /\d[\d,]*(?:\.\d+)?/g
const QUIET_PARAGRAPH = /(nothing|quiet|no\s+(?:pull requests|prs|merges|merged|work|landed))/i
const QUIET_LEAST = /(nothing|no repos?|none|quiet|zero)/i

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function cleanCopy(value: string): string {
  return collapseWhitespace(value.replace(HYPHEN_DASHES, '-'))
}

function sortRepoFacts(repos: NarrativeRepo[]): NarrativeRepoFact[] {
  return [...repos]
    .sort(
      (a, b) =>
        b.landedWork - a.landedWork || b.landedLines - a.landedLines || a.repoName.localeCompare(b.repoName),
    )
    .map((repo) => ({
      repoName: repo.repoName,
      landedWork: repo.landedWork,
      landedLines: repo.landedLines,
    }))
}

function sortPrFacts(prs: NarrativePr[]): NarrativePrFact[] {
  return [...prs]
    .sort(
      (a, b) =>
        b.landedLines - a.landedLines ||
        b.mergedAt.localeCompare(a.mergedAt) ||
        a.repoName.localeCompare(b.repoName) ||
        a.number - b.number,
    )
    .map((pr) => ({
      repoName: pr.repoName,
      title: cleanCopy(pr.title),
      landedLines: pr.landedLines,
      mergedAt: pr.mergedAt,
    }))
}

export function assembleNarrativeFacts(digest: DigestNarrativeSource): NarrativeFacts {
  const repos = sortRepoFacts(digest.repos)
  const prs = sortPrFacts(digest.prs)
  const leastMoved =
    [...repos].sort(
      (a, b) =>
        a.landedWork - b.landedWork || a.landedLines - b.landedLines || a.repoName.localeCompare(b.repoName),
    )[0] ?? null
  return {
    weekStart: digest.weekStart,
    weekEnd: digest.weekEnd,
    weekRange: `${formatDayLabel(digest.weekStart)} to ${formatDayLabel(digest.weekEnd)}`,
    landedWork: digest.landedWork,
    landedLines: digest.landedLines,
    repoCount: repos.length,
    activeDays: digest.days.filter((day) => day.landedWork > 0).length,
    streak: digest.streak,
    quiet: digest.landedWork === 0,
    repos,
    prs,
    bestDay: digest.bestDay
      ? {
          day: digest.bestDay.day,
          landedWork: digest.bestDay.landedWork,
          landedLines: digest.bestDay.landedLines,
        }
      : null,
    leastMoved,
  }
}

function repoLine(repo: NarrativeRepoFact): string {
  return `${repo.repoName}: ${repo.landedWork} ${plural(repo.landedWork, 'PR')}, ${repo.landedLines} landed ${plural(repo.landedLines, 'line')}`
}

const SYSTEM_PROMPT = [
  'You write the weekly narrative for Cairn, a dashboard of landed software work.',
  'Return only a JSON object with keys "paragraph" and "leastMoved".',
  '',
  'Rules:',
  '- Write one short paragraph of 2 to 4 plain sentences, under 600 characters.',
  '- Use only the facts provided. Never invent numbers, repos, dates or pull requests. Write counts as digits.',
  '- Mention at least one real pull request title from the facts verbatim and mention the week totals in landed lines and pull requests.',
  '- Avoid double quotes around titles so the JSON stays valid; use single quotes if needed.',
  '- Mention at most 3 pull request titles.',
  '- Never use em dashes or en dashes. Use commas, full stops or the word "to".',
  '- Do not use hype, filler or bullet points.',
  '- "leastMoved" must be one sentence beginning with "What moved least:" that names the repo with the fewest pull requests, breaking ties by fewest landed lines.',
  '- If nothing landed, say plainly that it was a quiet week with no merged pull requests, and say no repos moved.',
].join('\n')

export function buildNarrativePrompt(facts: NarrativeFacts): NarrativePrompt {
  const shownPrs = facts.prs.slice(0, MAX_PROMPT_PRS)
  const lines = [
    `Week: ${facts.weekRange} (${facts.weekStart} to ${facts.weekEnd})`,
    facts.quiet
      ? 'Totals: 0 pull requests merged, 0 landed lines, 0 active days, 0 repos.'
      : `Totals: ${facts.landedWork} pull requests merged, ${facts.landedLines} landed lines, ${facts.activeDays} active ${plural(facts.activeDays, 'day')}, ${facts.repoCount} ${plural(facts.repoCount, 'repo')}, ${facts.streak} day streak.`,
    facts.bestDay
      ? `Busiest day: ${formatDayLabel(facts.bestDay.day)}, ${facts.bestDay.landedWork} ${plural(facts.bestDay.landedWork, 'PR')}, ${facts.bestDay.landedLines} landed lines.`
      : 'Busiest day: none.',
    '',
    'Repos by landed work:',
    ...(facts.repos.length > 0 ? facts.repos.map((repo) => `- ${repoLine(repo)}`) : ['- none']),
    '',
    facts.prs.length > 0
      ? `Pull requests (${facts.prs.length} total, largest landed lines first${shownPrs.length < facts.prs.length ? `, showing the ${shownPrs.length} largest` : ''}):`
      : 'Pull requests: none merged this week.',
    ...shownPrs.map(
      (pr) => `- "${pr.title}" in ${pr.repoName}: ${pr.landedLines} landed ${plural(pr.landedLines, 'line')}`,
    ),
    '',
    facts.leastMoved
      ? `Least moved repo: ${repoLine(facts.leastMoved)}.`
      : 'Least moved repo: none, because no repos had landed work.',
  ]
  if (facts.quiet) {
    lines.push(
      'This was a quiet week with no merged pull requests. Say so plainly, do not invent activity, and write "What moved least: no repos moved this week."',
    )
  }
  return {
    system: SYSTEM_PROMPT,
    user: lines.join('\n'),
  }
}

function topPrSentence(facts: NarrativeFacts): string {
  const [first, second, third] = facts.prs
  if (!first) return ''
  const firstLine = `The biggest was "${first.title}" in ${first.repoName} with ${formatNumber(first.landedLines)} landed ${plural(first.landedLines, 'line')}.`
  if (!second) return firstLine
  const secondLine = `Next came "${second.title}" in ${second.repoName} with ${formatNumber(second.landedLines)} landed ${plural(second.landedLines, 'line')}`
  if (!third) return `${firstLine} ${secondLine}.`
  return `${firstLine} ${secondLine}, then "${third.title}" in ${third.repoName} with ${formatNumber(third.landedLines)} landed ${plural(third.landedLines, 'line')}.`
}

export function buildTemplateNarrative(facts: NarrativeFacts): NarrativeDraft {
  if (facts.quiet) {
    return {
      paragraph: `Nothing landed in the week of ${facts.weekRange}. No pull requests were merged, so it was a quiet week.`,
      leastMoved: `${NARRATIVE_SOURCE_PREFIX} no repos moved this week.`,
    }
  }
  const headline = `${formatNumber(facts.landedWork)} ${plural(facts.landedWork, 'pull request')} landed this week across ${formatNumber(facts.repoCount)} ${plural(facts.repoCount, 'repo')}, adding ${formatNumber(facts.landedLines)} landed ${plural(facts.landedLines, 'line')}.`
  const prs = topPrSentence(facts)
  const paragraph = collapseWhitespace(`${headline} ${prs}`)
  const least = facts.leastMoved
  const leastMoved =
    facts.repoCount === 1 && least
      ? `${NARRATIVE_SOURCE_PREFIX} ${least.repoName} was the only repo with work, at ${formatNumber(least.landedWork)} ${plural(least.landedWork, 'pull request')} and ${formatNumber(least.landedLines)} landed ${plural(least.landedLines, 'line')}.`
      : least
        ? `${NARRATIVE_SOURCE_PREFIX} ${least.repoName} with ${formatNumber(least.landedWork)} ${plural(least.landedWork, 'pull request')} and ${formatNumber(least.landedLines)} landed ${plural(least.landedLines, 'line')}.`
        : `${NARRATIVE_SOURCE_PREFIX} no repos moved this week.`
  return { paragraph, leastMoved }
}

function decodeJsonFragment(value: string): string {
  try {
    const parsed = JSON.parse(`"${value}"`)
    if (typeof parsed === 'string') return parsed
  } catch {
    // the model left quotes or newlines unescaped; clean the common cases
  }
  return value.replace(/\\"/g, '"').replace(/\\n/g, ' ').replace(/\\t/g, ' ')
}

const JSON_KEY_END = '(?=\\s*,\\s*"(?:paragraph|text|leastMoved|least_moved)"\\s*:|\\s*\\}|$)'

function parseLooseJson(text: string): { paragraph: string; leastMoved: string } | null {
  const paragraphMatch = text.match(new RegExp(`"paragraph"\\s*:\\s*"([\\s\\S]*?)"${JSON_KEY_END}`, 'i'))
  const leastMatch = text.match(
    new RegExp(`"least(?:Moved|_moved)"\\s*:\\s*"([\\s\\S]*?)"${JSON_KEY_END}`, 'i'),
  )
  if (!paragraphMatch || !leastMatch) return null
  return {
    paragraph: decodeJsonFragment(paragraphMatch[1]),
    leastMoved: decodeJsonFragment(leastMatch[1]),
  }
}

function parsePayload(raw: unknown): { paragraph: string; leastMoved: string } | null {
  if (raw && typeof raw === 'object') {
    const value = raw as Record<string, unknown>
    const paragraph = value.paragraph ?? value.text
    const leastMoved = value.leastMoved ?? value.least_moved
    if (typeof paragraph === 'string' && typeof leastMoved === 'string') {
      return { paragraph, leastMoved }
    }
    return null
  }
  if (typeof raw !== 'string') return null
  let text = raw.trim()
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) text = fence[1].trim()
  const tryParse = (candidate: string): { paragraph: string; leastMoved: string } | null => {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>
      if (typeof parsed.paragraph === 'string' && typeof parsed.leastMoved === 'string') {
        return { paragraph: parsed.paragraph, leastMoved: parsed.leastMoved }
      }
    } catch {
      // not valid JSON; fall through to loose object and plain-text handling
    }
    return null
  }
  const direct = tryParse(text)
  if (direct) return direct
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  const objectText = start >= 0 && end > start ? text.slice(start, end + 1) : text
  const embedded = tryParse(objectText)
  if (embedded) return embedded
  const loose = parseLooseJson(objectText)
  if (loose) return loose
  if (/"(?:paragraph|leastMoved|least_moved)"\s*:/.test(text)) return null
  const split = text.match(/^([\s\S]*?)\bWhat moved least:\s*([\s\S]+)$/i)
  if (split) return { paragraph: split[1].trim(), leastMoved: `What moved least: ${split[2].trim()}` }
  return null
}

function normalizeNumberToken(token: string): string {
  const cleaned = token.replace(/,/g, '')
  const [integer, decimal] = cleaned.split('.')
  const normalizedInteger = integer.replace(/^0+(?=\d)/, '') || '0'
  return decimal ? `${normalizedInteger}.${decimal}` : normalizedInteger
}

function numbersIn(value: string): string[] {
  return (value.match(NUMBER_TOKEN) ?? []).map(normalizeNumberToken)
}

function allowedNumbers(facts: NarrativeFacts): Set<string> {
  const allowed = new Set<string>()
  const add = (value: number | string) => {
    for (const token of numbersIn(String(value))) allowed.add(token)
  }
  add(facts.landedWork)
  add(facts.landedLines)
  add(facts.repoCount)
  add(facts.activeDays)
  add(facts.streak)
  add(facts.prs.length)
  add(facts.weekStart)
  add(facts.weekEnd)
  for (const day of [facts.weekStart, facts.weekEnd]) add(formatDayLabel(day))
  if (facts.bestDay) {
    add(formatDayLabel(facts.bestDay.day))
    add(facts.bestDay.landedWork)
    add(facts.bestDay.landedLines)
  }
  for (const repo of facts.repos) {
    add(repo.repoName)
    add(repo.landedWork)
    add(repo.landedLines)
  }
  for (const pr of facts.prs) {
    add(pr.title)
    add(pr.repoName)
    add(pr.landedLines)
  }
  return allowed
}

export function validateModelNarrative(raw: unknown, facts: NarrativeFacts): NarrativeDraft | null {
  const payload = parsePayload(raw)
  if (!payload) return null
  const paragraph = collapseWhitespace(payload.paragraph)
  const rawLeast = collapseWhitespace(payload.leastMoved)
  if (!paragraph || !rawLeast) return null
  if (ANY_DASH.test(paragraph) || ANY_DASH.test(rawLeast)) return null
  if (paragraph.length < 20 || paragraph.length > 650) return null
  if (rawLeast.length > 280) return null
  const leastMatch = rawLeast.match(/^what moved least:\s*(.+)$/i)
  if (!leastMatch?.[1].trim()) return null
  const leastMoved = `${NARRATIVE_SOURCE_PREFIX} ${collapseWhitespace(leastMatch[1])}`

  const outputTokens = [...numbersIn(paragraph), ...numbersIn(leastMoved)]
  const allowed = allowedNumbers(facts)
  if (outputTokens.some((token) => !allowed.has(token))) return null

  if (facts.quiet) {
    if (!QUIET_PARAGRAPH.test(paragraph)) return null
    if (!QUIET_LEAST.test(leastMoved)) return null
    return { paragraph, leastMoved }
  }

  const outputSet = new Set(outputTokens)
  if (!outputSet.has(normalizeNumberToken(String(facts.landedWork)))) return null
  if (!outputSet.has(normalizeNumberToken(String(facts.landedLines)))) return null
  const lowered = paragraph.toLowerCase()
  const mentionsTitle = facts.prs.some((pr) => {
    const title = pr.title.toLowerCase()
    return title.length > 0 && lowered.includes(title)
  })
  if (!mentionsTitle) return null
  return { paragraph, leastMoved }
}
