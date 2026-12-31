import { formatDayLabel, plural } from './domain'
import { formatNumber, formatShortDay } from './format'
import type { ProfileData } from './profile'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

function mark(x: number, y: number): string {
  return `
    <g transform="translate(${x} ${y})">
      <rect x="10" y="0" width="24" height="9" rx="4.5" fill="#ff8a54" />
      <rect x="4" y="13" width="36" height="9" rx="4.5" fill="#f4efe6" />
      <rect x="0" y="26" width="44" height="9" rx="4.5" fill="#ff6b35" />
    </g>`
}

function highlight(x: number, label: string, value: string): string {
  return `<text x="${x}" y="512" font-family="Gabarito" font-weight="500" font-size="15" fill="#9a958d">${escapeXml(label)}</text>
  <text x="${x}" y="542" font-family="Gabarito" font-weight="650" font-size="24" fill="#f4efe6">${escapeXml(value)}</text>`
}

function prCountLabel(prefix: string, count: number | null): string {
  if (count === null) return prefix
  return `${prefix} · ${count} ${plural(count, 'PR')}`
}

export function buildProfileCardSvg(profile: ProfileData): string {
  const login = clip(profile.login, 20)
  const topRepo = profile.topRepos[0] ?? null
  const topRepoName = topRepo ? clip(topRepo.repoName, 18) : '—'
  const bestDay = profile.bestDay
  const bestMonth = profile.bestMonth
  const repos = profile.totals.repos
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="glow" cx="85%" cy="0%" r="80%">
      <stop offset="0%" stop-color="#ff6b35" stop-opacity="0.22" />
      <stop offset="55%" stop-color="#ff6b35" stop-opacity="0.04" />
      <stop offset="100%" stop-color="#ff6b35" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="#0b0c0e" />
  <rect width="1200" height="630" fill="url(#glow)" />
  <rect x="48" y="48" width="1104" height="534" rx="32" fill="#15171a" stroke="rgba(255,255,255,0.08)" />
  ${mark(92, 88)}
  <text x="152" y="112" font-family="Sora" font-weight="700" font-size="26" fill="#f4efe6">Cairn</text>
  <text x="1108" y="108" text-anchor="end" font-family="Gabarito" font-weight="650" font-size="22" fill="#9a958d">Public profile</text>
  <text x="92" y="196" font-family="Sora" font-weight="700" font-size="54" letter-spacing="-1.5" fill="#f4efe6">@${escapeXml(login)}</text>
  <text x="92" y="236" font-family="Gabarito" font-weight="500" font-size="22" fill="#9a958d">${escapeXml(`Public GitHub · last 12 weeks · updated ${formatShortDay(profile.today)}`)}</text>
  <text x="92" y="382" font-family="Gabarito" font-weight="760" font-size="160" letter-spacing="-5" fill="#ff8a54">${formatNumber(profile.totals.landedWork)}</text>
  <text x="98" y="432" font-family="Gabarito" font-weight="650" font-size="26" fill="#f4efe6">PRs merged · public repos</text>
  <text x="98" y="462" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">${escapeXml(`${plural(profile.totals.landedWork, 'pull request')} across ${repos} public ${plural(repos, 'repo')}`)}</text>
  <line x1="700" y1="292" x2="700" y2="478" stroke="rgba(255,255,255,0.08)" />
  <text x="744" y="326" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">Landed lines</text>
  <text x="744" y="372" font-family="Gabarito" font-weight="760" font-size="44" fill="#f4efe6">${formatNumber(profile.totals.landedLines)}</text>
  <text x="744" y="424" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">Streak</text>
  <text x="744" y="470" font-family="Gabarito" font-weight="760" font-size="44" fill="#f4efe6">${profile.streak}<tspan dx="8" font-size="22" font-weight="500" fill="#9a958d">${plural(profile.streak, 'day')}</tspan></text>
  <text x="936" y="326" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">This year · ${profile.thisYear.year}</text>
  <text x="936" y="372" font-family="Gabarito" font-weight="760" font-size="44" fill="#f4efe6">${formatNumber(profile.thisYear.landedWork)}</text>
  <text x="936" y="424" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">Active days</text>
  <text x="936" y="470" font-family="Gabarito" font-weight="760" font-size="44" fill="#f4efe6">${profile.totals.activeDays}</text>
  ${highlight(
    92,
    prCountLabel('Best day', bestDay ? bestDay.landedWork : null),
    bestDay ? formatDayLabel(bestDay.day) : '—',
  )}
  ${highlight(
    420,
    prCountLabel('Best month', bestMonth ? bestMonth.landedWork : null),
    bestMonth ? bestMonth.label : '—',
  )}
  ${highlight(744, prCountLabel('Top repo', topRepo ? topRepo.landedWork : null), topRepoName)}
</svg>`
}
