import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  assembleNarrativeFacts,
  buildTemplateNarrative,
  type DigestNarrativeSource,
  type NarrativePrompt,
} from '~/lib/digest-narrative'
import {
  digestGeneration,
  digestNarrativeKey,
  loadDigestNarrative,
  type NarrativeKv,
} from './digest-narrative'

function source(overrides: Partial<DigestNarrativeSource> = {}): DigestNarrativeSource {
  return {
    weekStart: '2026-12-21',
    weekEnd: '2026-12-27',
    landedWork: 5,
    landedLines: 620,
    repos: [
      { repo: 'benstokoe/cairn', repoName: 'cairn', landedWork: 3, landedLines: 420 },
      { repo: 'benstokoe/cairn-ios', repoName: 'cairn-ios', landedWork: 2, landedLines: 200 },
    ],
    bestDay: { day: '2026-12-23', landedWork: 2, landedLines: 480 },
    streak: 6,
    days: [
      { day: '2026-12-21', landedWork: 1, landedLines: 40 },
      { day: '2026-12-22', landedWork: 0, landedLines: 0 },
      { day: '2026-12-23', landedWork: 2, landedLines: 480 },
      { day: '2026-12-24', landedWork: 0, landedLines: 0 },
      { day: '2026-12-25', landedWork: 1, landedLines: 20 },
      { day: '2026-12-26', landedWork: 1, landedLines: 80 },
      { day: '2026-12-27', landedWork: 0, landedLines: 0 },
    ],
    prs: [
      {
        repo: 'benstokoe/cairn',
        repoName: 'cairn',
        number: 12,
        title: 'feat: weekly narrative digest',
        url: 'https://github.com/benstokoe/cairn/pull/12',
        mergedAt: '2026-12-23T12:00:00Z',
        landedLines: 300,
      },
      {
        repo: 'benstokoe/cairn-ios',
        repoName: 'cairn-ios',
        number: 7,
        title: 'Add widget timeline',
        url: 'https://github.com/benstokoe/cairn-ios/pull/7',
        mergedAt: '2026-12-23T10:00:00Z',
        landedLines: 180,
      },
      {
        repo: 'benstokoe/cairn',
        repoName: 'cairn',
        number: 11,
        title: 'fix: cache scope - request local',
        url: 'https://github.com/benstokoe/cairn/pull/11',
        mergedAt: '2026-12-21T09:00:00Z',
        landedLines: 40,
      },
      {
        repo: 'benstokoe/cairn',
        repoName: 'cairn',
        number: 10,
        title: 'chore: tighten copy',
        url: 'https://github.com/benstokoe/cairn/pull/10',
        mergedAt: '2026-12-26T11:00:00Z',
        landedLines: 80,
      },
      {
        repo: 'benstokoe/cairn-ios',
        repoName: 'cairn-ios',
        number: 6,
        title: 'Polish empty state',
        url: 'https://github.com/benstokoe/cairn-ios/pull/6',
        mergedAt: '2026-12-25T09:00:00Z',
        landedLines: 20,
      },
    ],
    ...overrides,
  }
}

function modelOutput(input: { title?: string; firstLines?: number; repoName?: string } = {}) {
  const title = input.title ?? 'feat: weekly narrative digest'
  const firstLines = input.firstLines ?? 300
  const repoName = input.repoName ?? 'cairn'
  return {
    paragraph: `5 pull requests landed this week for 620 landed lines. The biggest was "${title}" in ${repoName} with ${firstLines} landed lines.`,
    leastMoved: 'What moved least: cairn-ios with 2 pull requests and 200 landed lines.',
  }
}

function memoryKv(): { kv: NarrativeKv; store: Map<string, string> } {
  const store = new Map<string, string>()
  return {
    store,
    kv: {
      get: async (key) => store.get(key) ?? null,
      put: async (key, value) => {
        store.set(key, value)
      },
    },
  }
}

describe('digest snapshot generation', () => {
  it('is stable for the same snapshot, regardless of input order', () => {
    const base = source()
    const reordered = source({
      repos: [...base.repos].reverse(),
      prs: [...base.prs].reverse(),
      days: [...base.days].reverse(),
    })
    expect(digestGeneration(reordered)).toBe(digestGeneration(base))
    expect(digestNarrativeKey(reordered)).toBe(digestNarrativeKey(base))
    expect(digestNarrativeKey(base)).toBe(`cairn:digest-narrative:2026-12-21:${digestGeneration(base)}`)
  })

  it('changes when the week changes or the snapshot content changes', () => {
    const base = source()
    const nextWeek = source({ weekStart: '2026-12-28', weekEnd: '2027-01-03' })
    const retitled = source({
      prs: base.prs.map((pr) => (pr.number === 12 ? { ...pr, title: 'feat: narrative cache' } : pr)),
    })
    const moreLines = source({ landedLines: 621 })
    expect(digestNarrativeKey(nextWeek)).not.toBe(digestNarrativeKey(base))
    expect(digestNarrativeKey(retitled)).not.toBe(digestNarrativeKey(base))
    expect(digestNarrativeKey(moreLines)).not.toBe(digestNarrativeKey(base))
    expect(digestGeneration(retitled)).not.toBe(digestGeneration(base))
  })
})

describe('digest narrative cache', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('calls the model on first view and serves the cached narrative after that', async () => {
    const { kv, store } = memoryKv()
    let calls = 0
    const prompts: NarrativePrompt[] = []
    const generate = async (prompt: NarrativePrompt) => {
      calls += 1
      prompts.push(prompt)
      return modelOutput()
    }
    const first = await loadDigestNarrative(source(), {
      kv,
      generate,
      now: new Date('2026-12-31T10:00:00Z'),
    })
    expect(calls).toBe(1)
    expect(prompts[0]?.user).toContain('"feat: weekly narrative digest" in cairn: 300 landed lines')
    expect(first).toMatchObject({
      weekStart: '2026-12-21',
      weekEnd: '2026-12-27',
      generation: digestGeneration(source()),
      paragraph: modelOutput().paragraph,
      leastMoved: modelOutput().leastMoved,
      source: 'model',
      generatedAt: '2026-12-31T10:00:00.000Z',
    })
    expect(store.get(digestNarrativeKey(source()))).toContain('"source":"model"')

    const second = await loadDigestNarrative(source(), { kv, generate })
    expect(calls).toBe(1)
    expect(second).toEqual(first)
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('regenerates when the week or snapshot generation changes and on force', async () => {
    const { kv, store } = memoryKv()
    let calls = 0
    const first = await loadDigestNarrative(source(), {
      kv,
      generate: async () => {
        calls += 1
        return modelOutput()
      },
      now: new Date('2026-12-31T10:00:00Z'),
    })
    const base = source()
    const retitled = source({
      prs: base.prs.map((pr) => (pr.number === 12 ? { ...pr, title: 'feat: narrative cache' } : pr)),
    })
    const changed = await loadDigestNarrative(retitled, {
      kv,
      generate: async (prompt) => {
        calls += 1
        expect(prompt.user).toContain('"feat: narrative cache" in cairn: 300 landed lines')
        return modelOutput({ title: 'feat: narrative cache' })
      },
      now: new Date('2026-12-31T10:05:00Z'),
    })
    expect(calls).toBe(2)
    expect(changed.paragraph).toContain('feat: narrative cache')
    expect(changed.generation).not.toBe(first.generation)
    expect(store.size).toBe(2)

    const forced = await loadDigestNarrative(retitled, {
      kv,
      force: true,
      generate: async () => {
        calls += 1
        return modelOutput({ title: 'feat: narrative cache' })
      },
      now: new Date('2026-12-31T10:10:00Z'),
    })
    expect(calls).toBe(3)
    expect(forced.generatedAt).toBe('2026-12-31T10:10:00.000Z')
    expect(store.size).toBe(2)

    const nextWeek = source({
      weekStart: '2026-12-28',
      weekEnd: '2027-01-03',
    })
    const next = await loadDigestNarrative(nextWeek, {
      kv,
      generate: async () => {
        calls += 1
        return modelOutput()
      },
    })
    expect(calls).toBe(4)
    expect(next.weekStart).toBe('2026-12-28')
    expect(store.size).toBe(3)
  })

  it('falls back to the template when the model throws, is unavailable or returns bad copy', async () => {
    const expected = buildTemplateNarrative(assembleNarrativeFacts(source()))

    const throwing = memoryKv()
    let calls = 0
    const failed = await loadDigestNarrative(source(), {
      kv: throwing.kv,
      generate: async () => {
        calls += 1
        throw new Error('model down')
      },
    })
    expect(failed.source).toBe('template')
    expect(failed.paragraph).toBe(expected.paragraph)
    expect(failed.leastMoved).toBe(expected.leastMoved)
    expect(calls).toBe(1)
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('cairn: digest narrative model failed; using template summary: model down'),
    )
    const cachedFallback = await loadDigestNarrative(source(), {
      kv: throwing.kv,
      generate: async () => {
        calls += 1
        return modelOutput()
      },
    })
    expect(calls).toBe(1)
    expect(cachedFallback.source).toBe('template')
    expect(throwing.store.get(digestNarrativeKey(source()))).toContain('"source":"template"')

    const unavailable = memoryKv()
    const unconfigured = await loadDigestNarrative(source(), {
      kv: unavailable.kv,
      generate: async () => null,
    })
    expect(unconfigured.source).toBe('template')
    expect(console.warn).toHaveBeenCalledWith(
      'cairn: Workers AI unavailable for digest narrative; using template summary',
    )

    const invalid = await loadDigestNarrative(source(), {
      kv: memoryKv().kv,
      generate: async () => ({
        paragraph: `${modelOutput().paragraph} That is 999 lines more — and better.`,
        leastMoved: modelOutput().leastMoved,
      }),
    })
    expect(invalid.source).toBe('template')
    expect(invalid.paragraph).toBe(expected.paragraph)
    expect(console.warn).toHaveBeenCalledWith(
      'cairn: digest narrative rejected by validation; using template summary',
    )
  })

  it('falls back to the template when the model times out', async () => {
    const { kv } = memoryKv()
    const result = await loadDigestNarrative(source(), {
      kv,
      timeoutMs: 10,
      generate: () => new Promise<string>(() => {}),
    })
    expect(result.source).toBe('template')
    expect(result.paragraph).toBe(buildTemplateNarrative(assembleNarrativeFacts(source())).paragraph)
  })

  it('still returns a narrative when KV reads and writes fail', async () => {
    const kv: NarrativeKv = {
      get: async () => {
        throw new Error('kv get down')
      },
      put: async () => {
        throw new Error('kv put down')
      },
    }
    const result = await loadDigestNarrative(source(), {
      kv,
      generate: async () => modelOutput(),
    })
    expect(result.source).toBe('model')
    expect(result.paragraph).toBe(modelOutput().paragraph)
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('cairn: digest narrative read from KV failed: kv get down'),
    )
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('cairn: digest narrative write to KV failed: kv put down'),
    )
  })
})

describe('digest narrative disk fallback', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete process.env.CAIRN_CACHE_DIR
  })

  it('caches to disk when no KV binding exists', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'cairn-digest-narrative-'))
    process.env.CAIRN_CACHE_DIR = dir
    let calls = 0
    const generate = async () => {
      calls += 1
      return modelOutput()
    }
    const first = await loadDigestNarrative(source(), { kv: null, generate })
    const second = await loadDigestNarrative(source(), { kv: null, generate })
    expect(first.source).toBe('model')
    expect(second).toEqual(first)
    expect(calls).toBe(1)
    const files = await fs.readdir(path.join(dir, 'digest-narratives'))
    expect(files).toHaveLength(1)
    await fs.rm(dir, { recursive: true, force: true })
  })
})
