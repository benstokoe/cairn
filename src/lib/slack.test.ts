import { describe, expect, it } from 'vitest'
import {
  buildSlackMessage,
  escapeSlackText,
  goalCopy,
  goalCurrentInRange,
  maskSlackWebhook,
  normalizeSlackWebhook,
  redactSlackWebhook,
  type SlackDigestInput,
  type SlackDigestPr,
  slackLink,
} from './slack'

const WEBHOOK = 'https://hooks.slack.com/services/T00000000/B00000000/SECRETSECRET1234'

function pr(overrides: Partial<SlackDigestPr> = {}): SlackDigestPr {
  return {
    repo: 'benstokoe/cairn',
    repoName: 'cairn',
    number: 42,
    title: 'Fix digest',
    url: 'https://github.com/benstokoe/cairn/pull/42',
    landedLines: 120,
    ...overrides,
  }
}

function input(overrides: Partial<SlackDigestInput> = {}): SlackDigestInput {
  return {
    frequency: 'daily',
    periodStart: '2026-12-30',
    periodEnd: '2026-12-30',
    landedWork: 1,
    landedLines: 120,
    repos: [{ repoName: 'cairn', landedWork: 1, landedLines: 120 }],
    prs: [pr()],
    streak: 3,
    bestDay: null,
    weeklyGoal: { target: 5, landedWork: 3 },
    repoGoals: [],
    dashboardUrl: 'https://cairn.example/',
    digestUrl: 'https://cairn.example/digest',
    ...overrides,
  }
}

function sectionTexts(texts: string[]) {
  return texts.join('\n')
}

describe('normalizeSlackWebhook', () => {
  it('accepts a standard services webhook and strips trailing slash', () => {
    expect(normalizeSlackWebhook(` ${WEBHOOK}/ `)).toBe(WEBHOOK)
  })

  it('accepts a triggers webhook', () => {
    const url = 'https://hooks.slack.com/triggers/T000/B000/abcdef123456'
    expect(normalizeSlackWebhook(url)).toBe(url)
  })

  it('rejects non-https, other hosts, short paths, queries and hashes', () => {
    expect(normalizeSlackWebhook('http://hooks.slack.com/services/T/B/x')).toBeNull()
    expect(normalizeSlackWebhook('https://example.com/services/T/B/x')).toBeNull()
    expect(normalizeSlackWebhook('https://hooks.slack.com/services/T/B')).toBeNull()
    expect(normalizeSlackWebhook('https://hooks.slack.com/other/T/B/x')).toBeNull()
    expect(normalizeSlackWebhook(`${WEBHOOK}?x=1`)).toBeNull()
    expect(normalizeSlackWebhook(`${WEBHOOK}#frag`)).toBeNull()
    expect(normalizeSlackWebhook('')).toBeNull()
    expect(normalizeSlackWebhook('not a url')).toBeNull()
  })
})

describe('maskSlackWebhook and redactSlackWebhook', () => {
  it('shows only the host and last four characters', () => {
    expect(maskSlackWebhook(WEBHOOK)).toBe('https://hooks.slack.com/…1234')
    expect(maskSlackWebhook('https://hooks.slack.com/triggers/T/B/short')).toBe('https://hooks.slack.com/…')
  })

  it('never leaves a full webhook in an error string', () => {
    const redacted = redactSlackWebhook(`POST ${WEBHOOK} failed for ${WEBHOOK}`, WEBHOOK)
    expect(redacted).not.toContain('SECRETSECRET')
    expect(redacted).toBe('POST https://hooks.slack.com/…1234 failed for https://hooks.slack.com/…1234')
  })
})

describe('mrkdwn helpers', () => {
  it('escapes slack control characters', () => {
    expect(escapeSlackText('a & b <c> | d')).toBe('a &amp; b &lt;c&gt; | d')
  })

  it('builds links with escaped labels', () => {
    expect(slackLink('https://a.test/x', 'Fix <bug> & ship')).toBe(
      '<https://a.test/x|Fix &lt;bug&gt; &amp; ship>',
    )
  })
})

describe('goalCopy and goalCurrentInRange', () => {
  it('formats goal progress and marks met goals', () => {
    expect(goalCopy('prs', 20, 12)).toEqual({ copy: '12 of 20 PRs', met: false })
    expect(goalCopy('prs', 20, 20)).toEqual({ copy: '20 of 20 PRs · met', met: true })
    expect(goalCopy('lines', 1000, 1200)).toEqual({
      copy: '1,200 of 1,000 lines · met',
      met: true,
    })
    expect(goalCopy('prs', 1, 0).copy).toBe('0 of 1 PR')
  })

  it('counts PRs and lines only inside the range and repo', () => {
    const days = [
      { day: '2026-12-20', prs: [{ repo: 'ben/cairn', landedLines: 100 }] },
      {
        day: '2026-12-21',
        prs: [
          { repo: 'ben/cairn', landedLines: 40 },
          { repo: 'ben/cairn', landedLines: 60 },
          { repo: 'ben/other', landedLines: 500 },
        ],
      },
      { day: '2026-12-28', prs: [{ repo: 'ben/cairn', landedLines: 300 }] },
    ]
    expect(goalCurrentInRange({ metric: 'prs' }, 'ben/cairn', days, '2026-12-21', '2026-12-27')).toBe(2)
    expect(goalCurrentInRange({ metric: 'lines' }, 'ben/cairn', days, '2026-12-21', '2026-12-27')).toBe(100)
    expect(goalCurrentInRange({ metric: 'prs' }, 'ben/other', days, '2026-12-21', '2026-12-27')).toBe(1)
  })
})

describe('buildSlackMessage daily', () => {
  it('builds the header, fields, goals, PRs and fallback text', () => {
    const message = buildSlackMessage(
      input({
        repoGoals: [
          { displayName: 'cairn', periodLabel: 'week', copy: '2 of 4 PRs', met: false },
          { displayName: 'ios', periodLabel: 'month', copy: '10 of 10 lines · met', met: true },
        ],
        streak: 1,
      }),
    )
    expect(message.blocks[0]).toEqual({
      type: 'header',
      text: { type: 'plain_text', text: 'Cairn daily digest', emoji: false },
    })
    expect(message.blocks[1]).toEqual({
      type: 'context',
      elements: [{ type: 'mrkdwn', text: 'Wed 30 Dec 2026 · London' }],
    })
    const body = JSON.stringify(message.blocks)
    expect(body).toContain('*PRs merged*\\n1')
    expect(body).toContain('*Landed lines*\\n120')
    expect(body).toContain('*Streak*\\n1 day')
    expect(body).toContain("*This week's goal*\\n3 of 5 PRs")
    expect(body).toContain('*Repo goals*')
    expect(body).toContain('• *cairn* (week): 2 of 4 PRs')
    expect(body).toContain('• *ios* (month): 10 of 10 lines · met')
    expect(body).toContain('*PRs merged yesterday*')
    expect(body).toContain('<https://github.com/benstokoe/cairn/pull/42|cairn#42> Fix digest · 120 lines')
    expect(body).not.toContain('By repo')
    expect(body).not.toContain('Best day')
    expect(message.blocks.at(-1)).toEqual({
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Open Cairn', emoji: false },
          url: 'https://cairn.example/',
          style: 'primary',
        },
      ],
    })
    expect(message.text).toContain('Cairn daily digest · Wed 30 Dec 2026')
    expect(message.text).toContain('3 of 5 PRs')
    expect(message.text).toContain('PRs merged yesterday:')
    expect(message.text).toContain('Open Cairn: https://cairn.example/')
  })

  it('escapes PR titles and truncates long ones', () => {
    const longTitle = `Fix <script> & ${'very long title '.repeat(10)}`
    const message = buildSlackMessage(input({ prs: [pr({ title: longTitle })] }))
    const body = JSON.stringify(message.blocks)
    expect(body).toContain('Fix &lt;script&gt; &amp;')
    expect(body).not.toContain('<script>')
    expect(body).not.toContain(
      'very long title very long title very long title very long title very long title very long',
    )
    expect(body).toContain('…')
  })

  it('caps long PR lists and repo goals with a more note', () => {
    const prs = Array.from({ length: 8 }, (_, index) => pr({ number: index + 1, landedLines: 100 + index }))
    const repoGoals = Array.from({ length: 10 }, (_, index) => ({
      displayName: `repo-${index}`,
      periodLabel: 'week',
      copy: '0 of 3 PRs',
      met: false,
    }))
    const message = buildSlackMessage(input({ prs, repoGoals }))
    const body = JSON.stringify(message.blocks)
    expect(body).toContain('cairn#8')
    expect(body).not.toContain('cairn#1>')
    expect(body).toContain('+2 more PRs on Cairn')
    expect(body).toContain('• +2 more goals')
    expect(message.text).toContain('• +2 more on Cairn')
  })

  it('handles a quiet day and a zero streak', () => {
    const message = buildSlackMessage(input({ landedWork: 0, landedLines: 0, repos: [], prs: [], streak: 0 }))
    const body = JSON.stringify(message.blocks)
    expect(body).toContain('*Streak*\\nNo active streak')
    expect(body).toContain('Quiet day — no PRs merged yesterday.')
    expect(message.text).toContain('Quiet day — no PRs merged yesterday.')
  })

  it('marks a test message', () => {
    const message = buildSlackMessage(input({ test: true }))
    expect(message.blocks[0]).toMatchObject({
      text: { text: 'Cairn daily digest (test)' },
    })
    expect(JSON.stringify(message.blocks[1])).toContain('Test message, not the scheduled digest')
  })
})

describe('buildSlackMessage weekly', () => {
  const weekly = input({
    frequency: 'weekly',
    periodStart: '2026-12-21',
    periodEnd: '2026-12-27',
    landedWork: 2,
    landedLines: 540,
    weeklyGoal: { target: 5, landedWork: 2 },
    bestDay: { day: '2026-12-23', landedWork: 2, landedLines: 540 },
    repos: [
      { repoName: 'cairn', landedWork: 1, landedLines: 420 },
      { repoName: 'ios', landedWork: 1, landedLines: 120 },
    ],
    prs: [
      pr({
        repoName: 'cairn',
        number: 1,
        landedLines: 420,
        url: 'https://github.com/benstokoe/cairn/pull/1',
      }),
      pr({
        repo: 'benstokoe/ios',
        repoName: 'ios',
        number: 2,
        landedLines: 120,
        url: 'https://github.com/benstokoe/ios/pull/2',
      }),
    ],
  })

  it('builds the weekly header, range, best day, repo breakdown and buttons', () => {
    const message = buildSlackMessage(weekly)
    expect(message.blocks[0]).toEqual({
      type: 'header',
      text: { type: 'plain_text', text: 'Cairn weekly digest', emoji: false },
    })
    expect(JSON.stringify(message.blocks[1])).toContain('Mon 21 Dec – Sun 27 Dec 2026 · London')
    const body = JSON.stringify(message.blocks)
    expect(body).toContain('*Best day*\\nWed 23 Dec · 2 PRs')
    expect(body).toContain("*Last week's goal*\\n2 of 5 PRs")
    expect(body).toContain('*By repo*')
    expect(body).toContain('• *cairn* 1 PR · 420 lines')
    expect(body).toContain('*PRs merged last week*')
    expect(body).toContain('<https://github.com/benstokoe/cairn/pull/1|cairn#1>')
    expect(body).toContain('<https://github.com/benstokoe/ios/pull/2|ios#2>')
    expect(message.blocks.at(-1)).toEqual({
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Open Cairn', emoji: false },
          url: 'https://cairn.example/',
          style: 'primary',
        },
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Weekly digest', emoji: false },
          url: 'https://cairn.example/digest',
        },
      ],
    })
    expect(message.text).toContain('Best day: Wed 23 Dec · 2 PRs')
    expect(message.text).toContain('PRs merged last week:')
  })

  it('caps repos at five and handles a quiet week', () => {
    const repos = Array.from({ length: 7 }, (_, index) => ({
      repoName: `repo-${index}`,
      landedWork: 1,
      landedLines: 10,
    }))
    const full = buildSlackMessage({ ...weekly, repos })
    expect(JSON.stringify(full.blocks)).toContain('• +2 more repos')
    expect(JSON.stringify(full.blocks)).not.toContain('*repo-5*')

    const quiet = buildSlackMessage({
      ...weekly,
      landedWork: 0,
      landedLines: 0,
      repos: [],
      prs: [],
      bestDay: null,
    })
    expect(JSON.stringify(quiet.blocks)).toContain('Quiet week — no PRs merged last week.')
    expect(JSON.stringify(quiet.blocks)).not.toContain('*Best day*')
    expect(quiet.text).toContain('Quiet week — no PRs merged last week.')
  })

  it('formats weekly ranges that cross a year boundary', () => {
    const message = buildSlackMessage({
      ...weekly,
      periodStart: '2026-12-28',
      periodEnd: '2027-01-03',
    })
    expect(JSON.stringify(message.blocks[1])).toContain('Mon 28 Dec 2026 – Sun 3 Jan 2027')
  })

  it('exposes mrkdwn section text for snapshot checks', () => {
    const texts = buildSlackMessage(weekly).blocks.flatMap((block) =>
      block.type === 'section' && block.text ? [block.text.text] : [],
    )
    expect(sectionTexts(texts)).toContain("*Last week's goal*")
  })
})
