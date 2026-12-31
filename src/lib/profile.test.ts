import { describe, expect, it } from 'vitest'
import { buildPublicProfile, canonicalLogin, loginMatches, type ProfileSnapshot } from './profile'
import { buildProfileCardSvg } from './profile-card'

function day(dayKey: string, prs: unknown[]) {
  return { day: dayKey, prs }
}

function pull(repo: string, number: number, landedLines: number, extra: Record<string, unknown> = {}) {
  return {
    repo,
    repoName: repo.split('/')[1],
    number,
    title: `Change ${number}`,
    url: `https://github.com/${repo}/pull/${number}`,
    mergedAt: `2026-03-0${number}T12:00:00.000Z`,
    landedLines,
    ...extra,
  }
}

function mustProfile(profile: ReturnType<typeof buildPublicProfile>) {
  if (!profile) throw new Error('expected public profile')
  return profile
}

function snapshot(overrides: Partial<ProfileSnapshot> = {}): ProfileSnapshot {
  return {
    today: '2026-03-31',
    generatedAt: '2026-03-31T08:00:00.000Z',
    gridStart: '2026-03-01',
    streak: 7,
    publicRepos: ['benstokoe/cairn', 'benstokoe/stride'],
    days: [],
    ...overrides,
  }
}

describe('canonicalLogin / loginMatches', () => {
  it('accepts valid GitHub logins and trims', () => {
    expect(canonicalLogin('benstokoe')).toBe('benstokoe')
    expect(canonicalLogin('  Ben-Stokoe  ')).toBe('Ben-Stokoe')
    expect(canonicalLogin('a')).toBe('a')
    expect(canonicalLogin('a'.repeat(39))).toBe('a'.repeat(39))
  })

  it('rejects invalid logins', () => {
    expect(canonicalLogin('')).toBeNull()
    expect(canonicalLogin('-ben')).toBeNull()
    expect(canonicalLogin('ben-')).toBeNull()
    expect(canonicalLogin('ben/stokoe')).toBeNull()
    expect(canonicalLogin('ben stokoe')).toBeNull()
    expect(canonicalLogin('a'.repeat(40))).toBeNull()
    expect(canonicalLogin('ben@example.com')).toBeNull()
  })

  it('matches only the configured login, case-insensitively', () => {
    expect(loginMatches('benstokoe', 'benstokoe')).toBe('benstokoe')
    expect(loginMatches('BenStokoe', 'benstokoe')).toBe('benstokoe')
    expect(loginMatches('other', 'benstokoe')).toBeNull()
    expect(loginMatches('benstokoe', '')).toBeNull()
  })
})

describe('buildPublicProfile selection', () => {
  it('counts only merged PRs in public repos within the window', () => {
    const data = snapshot({
      days: [
        day('2026-02-28', [pull('benstokoe/cairn', 90, 500)]),
        day('2026-03-02', [
          pull('benstokoe/cairn', 1, 100, { author: 'ben', email: 'ben@example.com', token: 'secret' }),
          pull('benstokoe/private-app', 2, 900, { title: 'Secret feature' }),
          pull('benstokoe/unknown', 3, 400),
        ]),
        day('2026-03-03', [pull('benstokoe/stride', 4, 250)]),
        day('2026-04-01', [pull('benstokoe/cairn', 5, 700)]),
      ],
    })

    const profile = buildPublicProfile(data, 'benstokoe')
    expect(profile).not.toBeNull()
    if (!profile) return

    expect(profile.login).toBe('benstokoe')
    expect(profile.windowStart).toBe('2026-03-01')
    expect(profile.windowEnd).toBe('2026-03-31')
    expect(profile.totals).toEqual({
      landedWork: 2,
      landedLines: 350,
      repos: 2,
      activeDays: 2,
    })
    expect(profile.topRepos.map((repo) => repo.repo)).toEqual(['benstokoe/stride', 'benstokoe/cairn'])
    expect(profile.topRepos.find((repo) => repo.repo === 'benstokoe/cairn')?.landedWork).toBe(1)

    const serialized = JSON.stringify(profile)
    expect(serialized).not.toContain('private-app')
    expect(serialized).not.toContain('Secret feature')
    expect(serialized).not.toContain('ben@example.com')
    expect(serialized).not.toContain('secret')
    expect(profile.highlights.map((item) => item.repo)).not.toContain('benstokoe/private-app')
    expect(profile.highlights.map((item) => item.repo)).not.toContain('benstokoe/unknown')
  })

  it('projects highlights to an allowlist without author, email or token keys', () => {
    const data = snapshot({
      days: [
        day('2026-03-05', [
          pull('benstokoe/cairn', 11, 42, {
            author: 'ben',
            authorEmail: 'ben@example.com',
            token: 'ghp_secret',
            email: 'ben@example.com',
          }),
        ]),
      ],
    })

    const profile = mustProfile(buildPublicProfile(data, 'benstokoe'))
    expect(profile.highlights).toHaveLength(1)
    expect(Object.keys(profile.highlights[0]).sort()).toEqual([
      'day',
      'landedLines',
      'mergedAt',
      'number',
      'repo',
      'repoName',
      'title',
      'url',
    ])
    const serialized = JSON.stringify(profile)
    expect(serialized).not.toContain('ben@example.com')
    expect(serialized).not.toContain('ghp_secret')
  })

  it('computes this year only from current-year public PRs in the window', () => {
    const data = snapshot({
      today: '2026-01-15',
      gridStart: '2025-12-20',
      days: [
        day('2025-12-28', [pull('benstokoe/cairn', 1, 100)]),
        day('2026-01-05', [pull('benstokoe/cairn', 2, 40), pull('benstokoe/stride', 3, 60)]),
      ],
    })

    const profile = buildPublicProfile(data, 'benstokoe')
    expect(profile?.thisYear).toEqual({
      year: 2026,
      landedWork: 2,
      landedLines: 100,
      activeDays: 1,
    })
    expect(profile?.totals.landedWork).toBe(3)
    expect(profile?.totals.activeDays).toBe(2)
  })

  it('picks best day and best month with work, lines, then earliest tie-breaks', () => {
    const data = snapshot({
      gridStart: '2026-03-01',
      days: [
        day('2026-03-02', [pull('benstokoe/cairn', 1, 80), pull('benstokoe/cairn', 2, 20)]),
        day('2026-03-01', [pull('benstokoe/cairn', 3, 60), pull('benstokoe/cairn', 4, 60)]),
        day('2026-03-20', [pull('benstokoe/cairn', 5, 30)]),
      ],
    })
    const profile = buildPublicProfile(data, 'benstokoe')
    expect(profile?.bestDay).toEqual({ day: '2026-03-01', landedWork: 2, landedLines: 120 })
    expect(profile?.bestMonth?.month).toBe('2026-03')
    expect(profile?.bestMonth?.landedWork).toBe(5)
    expect(profile?.bestMonth?.landedLines).toBe(250)
    expect(profile?.bestMonth?.label).toBe('March 2026')
  })

  it('ranks top repos by work then lines and caps at five', () => {
    const repos = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
    const prs = repos.map((name, index) => pull(`benstokoe/${name}`, index + 1, name === 'g' ? 500 : 10))
    const data = snapshot({
      publicRepos: repos.map((name) => `benstokoe/${name}`),
      days: [day('2026-03-10', prs)],
    })
    const profile = buildPublicProfile(data, 'benstokoe')
    expect(profile?.topRepos).toHaveLength(5)
    expect(profile?.topRepos.map((repo) => repo.repoName)).toEqual(['g', 'a', 'b', 'c', 'd'])
    expect(profile?.totals.repos).toBe(7)
  })

  it('ranks highlights newest first and caps at six', () => {
    const prs = Array.from({ length: 8 }, (_, index) =>
      pull('benstokoe/cairn', index + 1, 10 + index, {
        mergedAt: `2026-03-0${index + 1}T12:00:00.000Z`,
      }),
    )
    const data = snapshot({ days: [day('2026-03-08', prs)] })
    const profile = buildPublicProfile(data, 'benstokoe')
    expect(profile?.highlights).toHaveLength(6)
    expect(profile?.highlights.map((item) => item.number)).toEqual([8, 7, 6, 5, 4, 3])
    expect(profile?.highlights[0].mergedAt).toBe('2026-03-08T12:00:00.000Z')
  })

  it('clamps streak and falls back to earliest valid day when gridStart is invalid', () => {
    const data = snapshot({
      gridStart: 'not-a-day',
      streak: -4,
      days: [day('2026-03-05', [pull('benstokoe/cairn', 1, 10)])],
    })
    const profile = buildPublicProfile(data, 'benstokoe')
    expect(profile?.streak).toBe(0)
    expect(profile?.windowStart).toBe('2026-03-05')
    expect(profile?.updatedAt).toBe('2026-03-31T08:00:00.000Z')
  })

  it('uses today for updatedAt when generatedAt is missing', () => {
    const profile = buildPublicProfile(snapshot({ generatedAt: undefined }), 'benstokoe')
    expect(profile?.updatedAt).toBe('2026-03-31')
  })
})

describe('buildPublicProfile cold state', () => {
  it('returns null when snapshot is missing or malformed', () => {
    expect(buildPublicProfile(null, 'benstokoe')).toBeNull()
    expect(buildPublicProfile(undefined, 'benstokoe')).toBeNull()
    expect(buildPublicProfile({ today: 'bad' } as ProfileSnapshot, 'benstokoe')).toBeNull()
    expect(buildPublicProfile(snapshot({ days: undefined }), 'benstokoe')).toBeNull()
  })

  it('fails closed when publicRepos is missing or empty', () => {
    expect(buildPublicProfile(snapshot({ publicRepos: undefined }), 'benstokoe')).toBeNull()
    expect(buildPublicProfile(snapshot({ publicRepos: [] }), 'benstokoe')).toBeNull()
    expect(buildPublicProfile(snapshot({ publicRepos: 'benstokoe/cairn' }), 'benstokoe')).toBeNull()
  })

  it('returns null for an invalid login', () => {
    expect(buildPublicProfile(snapshot(), '')).toBeNull()
    expect(buildPublicProfile(snapshot(), 'ben/stokoe')).toBeNull()
  })

  it('returns a zeroed profile when public repos exist but have no public merges', () => {
    const data = snapshot({
      publicRepos: ['benstokoe/cairn'],
      days: [day('2026-03-02', [pull('benstokoe/private-app', 1, 100)])],
    })
    const profile = buildPublicProfile(data, 'benstokoe')
    expect(profile).not.toBeNull()
    expect(profile?.totals).toEqual({ landedWork: 0, landedLines: 0, repos: 0, activeDays: 0 })
    expect(profile?.thisYear).toEqual({ year: 2026, landedWork: 0, landedLines: 0, activeDays: 0 })
    expect(profile?.bestDay).toBeNull()
    expect(profile?.bestMonth).toBeNull()
    expect(profile?.topRepos).toEqual([])
    expect(profile?.highlights).toEqual([])
  })
})

describe('buildProfileCardSvg', () => {
  it('renders public headline values and never private repo names', () => {
    const data = snapshot({
      streak: 12,
      days: [
        day('2026-03-05', [
          pull('benstokoe/cairn', 1, 420),
          pull('benstokoe/private-app', 2, 999, { title: 'Secret launch' }),
        ]),
        day('2026-03-06', [pull('benstokoe/stride', 3, 80)]),
      ],
    })
    const profile = mustProfile(buildPublicProfile(data, 'benstokoe'))
    const svg = buildProfileCardSvg(profile)

    expect(svg).toContain('width="1200" height="630"')
    expect(svg).toContain('@benstokoe')
    expect(svg).toContain('>2<')
    expect(svg).toContain('pull requests across 2 public repos')
    expect(svg).toContain('500')
    expect(svg).toContain('12')
    expect(svg).toContain('March 2026')
    expect(svg).toContain('Top repo · 1 PR')
    expect(svg).toContain('>cairn<')
    expect(svg).not.toContain('private-app')
    expect(svg).not.toContain('Secret launch')
  })

  it('escapes XML and clips long logins and repo names', () => {
    const base = mustProfile(
      buildPublicProfile(
        snapshot({ days: [day('2026-03-05', [pull(`benstokoe/${'r'.repeat(30)}`, 1, 10)])] }),
        'benstokoe',
      ),
    )
    const svg = buildProfileCardSvg({
      ...base,
      login: 'ben<&>"stokoe',
      topRepos: [{ repo: 'benstokoe/long', repoName: 'a'.repeat(40), landedWork: 1000, landedLines: 10 }],
    })
    expect(svg).toContain('@ben&lt;&amp;&gt;&quot;stokoe')
    expect(svg).not.toContain('ben<&>"stokoe')
    expect(svg).toContain(`${'a'.repeat(17)}…`)
    expect(svg).not.toContain('a'.repeat(18))
  })
})
