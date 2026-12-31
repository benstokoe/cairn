import fs from 'node:fs/promises'
import path from 'node:path'
import {
  assembleNarrativeFacts,
  buildNarrativePrompt,
  buildTemplateNarrative,
  type DigestNarrativeSource,
  NARRATIVE_PROMPT_VERSION,
  type NarrativePrompt,
  validateModelNarrative,
} from '~/lib/digest-narrative'
import { cacheDir } from './config'
import { generateNarrativeWithAi } from './digest-model'

export type DigestNarrative = {
  weekStart: string
  weekEnd: string
  generation: string
  paragraph: string
  leastMoved: string
  source: 'model' | 'template'
  generatedAt: string
}

export type NarrativeKv = {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
}

export type NarrativeGenerator = (prompt: NarrativePrompt) => Promise<unknown>

export type LoadDigestNarrativeOptions = {
  force?: boolean
  now?: Date
  kv?: NarrativeKv | null
  generate?: NarrativeGenerator
  timeoutMs?: number
}

const NARRATIVE_KEY_PREFIX = 'cairn:digest-narrative'
const DEFAULT_TIMEOUT_MS = 15_000
const ANY_DASH = /[\u2013\u2014]/

function isKv(value: unknown): value is NarrativeKv {
  return (
    Boolean(value) &&
    typeof (value as NarrativeKv).get === 'function' &&
    typeof (value as NarrativeKv).put === 'function'
  )
}

async function narrativeKv(): Promise<NarrativeKv | null> {
  try {
    const fromProcess = (process.env as Record<string, unknown> | undefined)?.CAIRN_KV
    if (isKv(fromProcess)) return fromProcess
  } catch {
    // no process.env on Workers
  }
  try {
    const specifier = ['cloudflare', 'workers'].join(':')
    const mod = (await import(/* @vite-ignore */ specifier)) as { env?: Record<string, unknown> }
    const binding = mod.env?.CAIRN_KV
    if (isKv(binding)) return binding
  } catch {
    // not running on Workers
  }
  return null
}

function hashString(input: string): string {
  let first = 0x811c9dc5
  let second = 0x9e3779b9
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index)
    first = Math.imul(first ^ code, 0x01000193)
    second = Math.imul(second ^ code, 0x85ebca6b)
  }
  return `${(first >>> 0).toString(16).padStart(8, '0')}${(second >>> 0).toString(16).padStart(8, '0')}`
}

export function digestGeneration(digest: DigestNarrativeSource): string {
  const days = [...digest.days]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((day) => `${day.day}:${day.landedWork}:${day.landedLines}`)
  const repos = [...digest.repos]
    .sort((a, b) => a.repo.localeCompare(b.repo) || a.repoName.localeCompare(b.repoName))
    .map((repo) => `${repo.repo}:${repo.repoName}:${repo.landedWork}:${repo.landedLines}`)
  const prs = [...digest.prs]
    .sort((a, b) => a.repo.localeCompare(b.repo) || a.number - b.number)
    .map(
      (pr) =>
        `${pr.repo}#${pr.number}:${pr.repoName}:${pr.title}:${pr.landedLines}:${pr.mergedAt}:${pr.url ?? ''}`,
    )
  const bestDay = digest.bestDay
    ? `${digest.bestDay.day}:${digest.bestDay.landedWork}:${digest.bestDay.landedLines}`
    : 'none'
  return hashString(
    [
      NARRATIVE_PROMPT_VERSION,
      digest.weekStart,
      digest.weekEnd,
      digest.landedWork,
      digest.landedLines,
      digest.streak,
      bestDay,
      days.join(','),
      repos.join(','),
      prs.join('|'),
    ].join('||'),
  )
}

export function digestNarrativeKey(digest: DigestNarrativeSource): string {
  return `${NARRATIVE_KEY_PREFIX}:${digest.weekStart}:${digestGeneration(digest)}`
}

function parseCachedNarrative(
  raw: string | null,
  expected: { weekStart: string; weekEnd: string; generation: string },
): DigestNarrative | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<DigestNarrative>
    if (
      value.weekStart !== expected.weekStart ||
      value.weekEnd !== expected.weekEnd ||
      value.generation !== expected.generation ||
      typeof value.paragraph !== 'string' ||
      typeof value.leastMoved !== 'string' ||
      typeof value.generatedAt !== 'string' ||
      (value.source !== 'model' && value.source !== 'template') ||
      !value.paragraph.trim() ||
      !value.leastMoved.trim() ||
      ANY_DASH.test(value.paragraph) ||
      ANY_DASH.test(value.leastMoved)
    ) {
      return null
    }
    return {
      weekStart: value.weekStart,
      weekEnd: value.weekEnd,
      generation: value.generation,
      paragraph: value.paragraph,
      leastMoved: value.leastMoved,
      source: value.source,
      generatedAt: value.generatedAt,
    }
  } catch {
    return null
  }
}

function narrativeFile(key: string): string {
  const safe = key.replace(/[^a-zA-Z0-9._-]+/g, '_')
  return path.join(cacheDir(), 'digest-narratives', `${safe}.json`)
}

async function readCachedNarrative(
  key: string,
  expected: { weekStart: string; weekEnd: string; generation: string },
  kv: NarrativeKv | null,
): Promise<DigestNarrative | null> {
  if (kv) {
    try {
      return parseCachedNarrative(await kv.get(key), expected)
    } catch (error) {
      console.warn(`cairn: digest narrative read from KV failed: ${(error as Error).message}`)
      return null
    }
  }
  try {
    return parseCachedNarrative(await fs.readFile(narrativeFile(key), 'utf8'), expected)
  } catch {
    return null
  }
}

async function writeCachedNarrative(
  key: string,
  narrative: DigestNarrative,
  kv: NarrativeKv | null,
): Promise<void> {
  const payload = JSON.stringify(narrative)
  if (kv) {
    try {
      await kv.put(key, payload)
    } catch (error) {
      console.warn(`cairn: digest narrative write to KV failed: ${(error as Error).message}`)
    }
    return
  }
  try {
    const file = narrativeFile(key)
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, payload)
  } catch (error) {
    console.warn(`cairn: digest narrative write to disk failed: ${(error as Error).message}`)
  }
}

async function generateWithTimeout(
  generate: NarrativeGenerator,
  prompt: NarrativePrompt,
  timeoutMs: number,
): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      generate(prompt),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function loadDigestNarrative(
  digest: DigestNarrativeSource,
  options: LoadDigestNarrativeOptions = {},
): Promise<DigestNarrative> {
  const generation = digestGeneration(digest)
  const expected = { weekStart: digest.weekStart, weekEnd: digest.weekEnd, generation }
  const key = `${NARRATIVE_KEY_PREFIX}:${digest.weekStart}:${generation}`
  const kv = options.kv === undefined ? await narrativeKv() : options.kv
  if (!options.force) {
    const cached = await readCachedNarrative(key, expected, kv)
    if (cached) return cached
  }

  const facts = assembleNarrativeFacts(digest)
  const prompt = buildNarrativePrompt(facts)
  const generate = options.generate ?? generateNarrativeWithAi
  let draft: { paragraph: string; leastMoved: string } | null = null
  let source: DigestNarrative['source'] = 'template'
  try {
    const raw = await generateWithTimeout(generate, prompt, options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
    if (raw === null || raw === undefined) {
      console.warn('cairn: Workers AI unavailable for digest narrative; using template summary')
    } else {
      draft = validateModelNarrative(raw, facts)
      if (draft) source = 'model'
      else console.warn('cairn: digest narrative rejected by validation; using template summary')
    }
  } catch (error) {
    console.warn(`cairn: digest narrative model failed; using template summary: ${(error as Error).message}`)
  }
  if (!draft) {
    draft = buildTemplateNarrative(facts)
    source = 'template'
  }
  const narrative: DigestNarrative = {
    weekStart: digest.weekStart,
    weekEnd: digest.weekEnd,
    generation,
    paragraph: draft.paragraph,
    leastMoved: draft.leastMoved,
    source,
    generatedAt: (options.now ?? new Date()).toISOString(),
  }
  await writeCachedNarrative(key, narrative, kv)
  return narrative
}
