import { describe, expect, it } from 'vitest'
import {
  assembleNarrativeFacts,
  buildNarrativePrompt,
  buildTemplateNarrative,
  type DigestNarrativeSource,
  validateModelNarrative,
} from './digest-narrative'

function source(overrides: Partial<DigestNarrativeSource> = {}): DigestNarrativeSource {
  return {
    weekStart: '2026-12-21',
    weekEnd: '2026-12-27',
    landedWork: 5,
    landedLines: 620,
    repos: [
      { repo: 'benstokoe/cairn-ios', repoName: 'cairn-ios', landedWork: 2, landedLines: 200 },
      { repo: 'benstokoe/cairn', repoName: 'cairn', landedWork: 3, landedLines: 420 },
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
        number: 12,
        title: 'feat: weekly narrative digest',
        url: 'https://github.com/benstokoe/cairn/pull/12',
        mergedAt: '2026-12-23T12:00:00Z',
        landedLines: 300,
      },
      {
        repo: 'benstokoe/cairn',
        repoName: 'cairn',
        number: 11,
        title: 'fix: cache scope — request local',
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

function quietSource(): DigestNarrativeSource {
  return source({
    landedWork: 0,
    landedLines: 0,
    repos: [],
    bestDay: null,
    days: source().days.map((day) => ({ ...day, landedWork: 0, landedLines: 0 })),
    prs: [],
  })
}

const VALID_MODEL = {
  paragraph:
    '5 pull requests landed this week for 620 landed lines. The biggest was "feat: weekly narrative digest" in cairn with 300 landed lines.',
  leastMoved: 'What moved least: cairn-ios with 2 pull requests and 200 landed lines.',
}

describe('narrative fact assembly', () => {
  it('sorts repos and pull requests, finds the least moved repo and sanitizes titles', () => {
    const input = source()
    const facts = assembleNarrativeFacts(input)
    expect(facts.weekRange).toBe('Mon 21 Dec to Sun 27 Dec')
    expect(facts.repoCount).toBe(2)
    expect(facts.activeDays).toBe(4)
    expect(facts.repos.map((repo) => repo.repoName)).toEqual(['cairn', 'cairn-ios'])
    expect(facts.prs.map((pr) => pr.title)).toEqual([
      'feat: weekly narrative digest',
      'Add widget timeline',
      'chore: tighten copy',
      'fix: cache scope - request local',
      'Polish empty state',
    ])
    expect(facts.leastMoved).toEqual({ repoName: 'cairn-ios', landedWork: 2, landedLines: 200 })
    expect(facts.prs.map((pr) => pr.title).join(' ')).not.toMatch(/[\u2013\u2014]/)
    expect(input.prs[2].title).toContain('—')
  })

  it('handles a single repo and a quiet week', () => {
    const single = assembleNarrativeFacts(
      source({
        repos: [{ repo: 'benstokoe/cairn', repoName: 'cairn', landedWork: 5, landedLines: 620 }],
      }),
    )
    expect(single.leastMoved).toEqual({ repoName: 'cairn', landedWork: 5, landedLines: 620 })

    const quiet = assembleNarrativeFacts(quietSource())
    expect(quiet.quiet).toBe(true)
    expect(quiet.repoCount).toBe(0)
    expect(quiet.activeDays).toBe(0)
    expect(quiet.leastMoved).toBeNull()
  })
})

describe('narrative prompt assembly', () => {
  it('gives the model real titles, line counts, repos and least moved repo', () => {
    const facts = assembleNarrativeFacts(source())
    const prompt = buildNarrativePrompt(facts)
    expect(prompt.user).toContain('Mon 21 Dec to Sun 27 Dec')
    expect(prompt.user).toContain('5 pull requests merged, 620 landed lines')
    expect(prompt.user).toContain('"feat: weekly narrative digest" in cairn: 300 landed lines')
    expect(prompt.user).toContain('"Add widget timeline" in cairn-ios: 180 landed lines')
    expect(prompt.user).toContain('Least moved repo: cairn-ios: 2 PRs, 200 landed lines.')
    expect(prompt.user).toContain('5 total, largest landed lines first')
    expect(prompt.system).toContain('Never use em dashes or en dashes')
    expect(`${prompt.system}\n${prompt.user}`).not.toMatch(/[\u2013\u2014]/)
  })

  it('caps the prompt PR list while keeping the real total', () => {
    const many = Array.from({ length: 50 }, (_, index) => ({
      repo: 'benstokoe/cairn',
      repoName: 'cairn',
      number: index + 1,
      title: `PR number ${index + 1}`,
      mergedAt: `2026-12-${String(21 + (index % 7)).padStart(2, '0')}T10:00:00Z`,
      landedLines: 1000 - index,
    }))
    const facts = assembleNarrativeFacts(
      source({
        repos: [{ repo: 'benstokoe/cairn', repoName: 'cairn', landedWork: 50, landedLines: 48725 }],
        landedWork: 50,
        landedLines: 48725,
        prs: many,
      }),
    )
    const prompt = buildNarrativePrompt(facts)
    expect(prompt.user).toContain('50 total, largest landed lines first, showing the 40 largest')
    expect(prompt.user).toContain('"PR number 1" in cairn: 1000 landed lines')
    expect(prompt.user).not.toContain('"PR number 50"')
  })

  it('explicitly asks for honest quiet week copy', () => {
    const facts = assembleNarrativeFacts(quietSource())
    const prompt = buildNarrativePrompt(facts)
    expect(prompt.user).toContain('Totals: 0 pull requests merged, 0 landed lines, 0 active days, 0 repos.')
    expect(prompt.user).toContain('Pull requests: none merged this week.')
    expect(prompt.user).toContain('quiet week')
    expect(prompt.user).toContain('do not invent activity')
  })
})

describe('template fallback narrative', () => {
  it('summarizes totals, biggest pull requests and the least moved repo', () => {
    const draft = buildTemplateNarrative(assembleNarrativeFacts(source()))
    expect(draft.paragraph).toContain(
      '5 pull requests landed this week across 2 repos, adding 620 landed lines.',
    )
    expect(draft.paragraph).toContain(
      'The biggest was "feat: weekly narrative digest" in cairn with 300 landed lines.',
    )
    expect(draft.paragraph).toContain('Next came "Add widget timeline" in cairn-ios with 180 landed lines')
    expect(draft.paragraph).toContain('then "chore: tighten copy" in cairn with 80 landed lines.')
    expect(draft.leastMoved).toBe('What moved least: cairn-ios with 2 pull requests and 200 landed lines.')
    expect(`${draft.paragraph} ${draft.leastMoved}`).not.toMatch(/[\u2013\u2014]/)
  })

  it('is honest about a quiet week', () => {
    const draft = buildTemplateNarrative(assembleNarrativeFacts(quietSource()))
    expect(draft.paragraph).toBe(
      'Nothing landed in the week of Mon 21 Dec to Sun 27 Dec. No pull requests were merged, so it was a quiet week.',
    )
    expect(draft.leastMoved).toBe('What moved least: no repos moved this week.')
    expect(draft.paragraph).not.toMatch(/[\u2013\u2014]/)
  })

  it('uses singular wording and handles a single repo', () => {
    const draft = buildTemplateNarrative(
      assembleNarrativeFacts(
        source({
          landedWork: 1,
          landedLines: 1,
          repos: [{ repo: 'benstokoe/cairn', repoName: 'cairn', landedWork: 1, landedLines: 1 }],
          bestDay: { day: '2026-12-23', landedWork: 1, landedLines: 1 },
          days: [{ day: '2026-12-23', landedWork: 1, landedLines: 1 }],
          prs: [
            {
              repo: 'benstokoe/cairn',
              repoName: 'cairn',
              number: 1,
              title: 'Fix — copy',
              mergedAt: '2026-12-23T10:00:00Z',
              landedLines: 1,
            },
          ],
        }),
      ),
    )
    expect(draft.paragraph).toBe(
      '1 pull request landed this week across 1 repo, adding 1 landed line. The biggest was "Fix - copy" in cairn with 1 landed line.',
    )
    expect(draft.leastMoved).toBe(
      'What moved least: cairn was the only repo with work, at 1 pull request and 1 landed line.',
    )
    expect(draft.paragraph).not.toContain('1 pull requests')
  })
})

describe('model narrative validation', () => {
  const facts = assembleNarrativeFacts(source())

  it('accepts grounded JSON and fenced JSON', () => {
    expect(validateModelNarrative(VALID_MODEL, facts)).toEqual(VALID_MODEL)
    const fenced = `\`\`\`json\n${JSON.stringify(VALID_MODEL)}\n\`\`\``
    expect(validateModelNarrative(fenced, facts)).toEqual(VALID_MODEL)
  })

  it('normalizes the least moved prefix and accepts plain text with the line', () => {
    const plain = `${VALID_MODEL.paragraph}\nwhat moved least: cairn-ios with 2 pull requests and 200 landed lines.`
    expect(validateModelNarrative(plain, facts)).toEqual(VALID_MODEL)
  })

  it('recovers a JSON reply whose quoted titles were left unescaped', () => {
    const raw = `{ "paragraph": "${VALID_MODEL.paragraph}", "leastMoved": "${VALID_MODEL.leastMoved}" }`
    expect(validateModelNarrative(raw, facts)).toEqual(VALID_MODEL)
  })

  it('rejects invented numbers, missing real titles and em dashes', () => {
    expect(
      validateModelNarrative(
        { ...VALID_MODEL, paragraph: `${VALID_MODEL.paragraph} That is 999 lines more than last week.` },
        facts,
      ),
    ).toBeNull()
    expect(
      validateModelNarrative(
        {
          paragraph: '5 pull requests landed this week for 620 landed lines across 2 repos.',
          leastMoved: VALID_MODEL.leastMoved,
        },
        facts,
      ),
    ).toBeNull()
    expect(
      validateModelNarrative(
        { ...VALID_MODEL, paragraph: VALID_MODEL.paragraph.replace('week ', 'week — ') },
        facts,
      ),
    ).toBeNull()
  })

  it('rejects an inaccurate PR total or a missing least moved line', () => {
    expect(
      validateModelNarrative(
        {
          ...VALID_MODEL,
          paragraph:
            '4 pull requests landed this week for 620 landed lines. The biggest was "feat: weekly narrative digest" in cairn with 300 landed lines.',
        },
        facts,
      ),
    ).toBeNull()
    expect(validateModelNarrative({ paragraph: VALID_MODEL.paragraph }, facts)).toBeNull()
    expect(
      validateModelNarrative({ ...VALID_MODEL, leastMoved: 'cairn-ios with 2 pull requests.' }, facts),
    ).toBeNull()
  })

  it('requires honest quiet week wording', () => {
    const quietFacts = assembleNarrativeFacts(quietSource())
    expect(
      validateModelNarrative(
        {
          paragraph: '0 pull requests landed in a quiet week, so nothing moved.',
          leastMoved: 'What moved least: no repos moved this week.',
        },
        quietFacts,
      ),
    ).toEqual({
      paragraph: '0 pull requests landed in a quiet week, so nothing moved.',
      leastMoved: 'What moved least: no repos moved this week.',
    })
    expect(
      validateModelNarrative(
        {
          paragraph: '5 pull requests landed this week for 620 landed lines.',
          leastMoved: 'What moved least: cairn-ios with 2 pull requests.',
        },
        quietFacts,
      ),
    ).toBeNull()
    expect(
      validateModelNarrative(
        {
          paragraph: 'Nothing landed and it was a quiet week.',
          leastMoved: 'What moved least: cairn-ios led the week.',
        },
        quietFacts,
      ),
    ).toBeNull()
  })
})
