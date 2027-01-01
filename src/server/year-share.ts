import { formatDayLabel, plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { renderSharePng } from './share'
import type { YearData } from './year'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function mark(x: number, y: number): string {
  return `
    <g transform="translate(${x} ${y})">
      <rect x="10" y="0" width="24" height="9" rx="4.5" fill="#ff8a54" />
      <rect x="4" y="13" width="36" height="9" rx="4.5" fill="#f4efe6" />
      <rect x="0" y="26" width="44" height="9" rx="4.5" fill="#ff6b35" />
    </g>`
}

function shortDay(day: string): string {
  return formatDayLabel(day).split(' ').slice(1).join(' ')
}

function monthName(month: string): string {
  const [year, m] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long' }).format(
    new Date(Date.UTC(year, m - 1, 1)),
  )
}

function monthBars(data: YearData): string {
  const max = Math.max(1, ...data.months.map((month) => month.landedWork))
  const slot = 34
  const width = 22
  const colX = (index: number) => index * slot + (slot - width) / 2
  const centerX = (index: number) => index * slot + slot / 2
  const parts: string[] = []
  data.months.forEach((month, index) => {
    const height = month.landedWork === 0 ? 0 : Math.max(4, Math.round((month.landedWork / max) * 58))
    parts.push(
      `<rect x="${colX(index)}" y="18" width="${width}" height="58" rx="7" fill="rgba(255,255,255,0.06)" />`,
    )
    if (height > 0) {
      parts.push(
        `<rect x="${colX(index)}" y="${76 - height}" width="${width}" height="${height}" rx="7" fill="#ff8a54" />`,
      )
    }
    if (month.landedWork > 0) {
      parts.push(
        `<text x="${centerX(index)}" y="12" text-anchor="middle" font-family="Gabarito" font-weight="650" font-size="11" fill="#b3aea6">${month.landedWork}</text>`,
      )
    }
    parts.push(
      `<text x="${centerX(index)}" y="94" text-anchor="middle" font-family="Gabarito" font-weight="500" font-size="11" fill="#9a958d">${escapeXml(month.label)}</text>`,
    )
  })
  return parts.join('')
}

function highlight(x: number, label: string, value: string): string {
  return `<text x="${x}" y="512" font-family="Gabarito" font-weight="500" font-size="15" fill="#9a958d">${escapeXml(label)}</text>
  <text x="${x}" y="542" font-family="Gabarito" font-weight="650" font-size="24" fill="#f4efe6">${escapeXml(value)}</text>`
}

export function yearCardSvg(data: YearData): string {
  const dayRange =
    data.startDay === data.endDay
      ? shortDay(data.startDay)
      : `${shortDay(data.startDay)} – ${shortDay(data.endDay)}`
  const bestDay = data.bestDay
  const bestMonth = data.bestMonth
  const topRepo = data.topRepo
  const repoName = topRepo
    ? topRepo.repoName.length > 14
      ? `${topRepo.repoName.slice(0, 13)}…`
      : topRepo.repoName
    : '—'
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
  <text x="1108" y="108" text-anchor="end" font-family="Gabarito" font-weight="650" font-size="22" fill="#9a958d">Year in review</text>
  <text x="92" y="196" font-family="Sora" font-weight="700" font-size="54" letter-spacing="-1.5" fill="#f4efe6">${data.year} in review</text>
  <text x="92" y="236" font-family="Gabarito" font-weight="500" font-size="22" fill="#9a958d">${escapeXml(dayRange)} · ${escapeXml(data.timeZoneLabel)}</text>
  <text x="92" y="382" font-family="Gabarito" font-weight="760" font-size="160" letter-spacing="-5" fill="#ff8a54">${formatNumber(data.overall.landedWork)}</text>
  <text x="98" y="432" font-family="Gabarito" font-weight="650" font-size="26" fill="#f4efe6">PRs merged in ${data.year}</text>
  <line x1="700" y1="292" x2="700" y2="478" stroke="rgba(255,255,255,0.08)" />
  <text x="744" y="326" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">Landed lines</text>
  <text x="744" y="372" font-family="Gabarito" font-weight="760" font-size="52" fill="#f4efe6">${formatNumber(data.overall.landedLines)}</text>
  <text x="744" y="424" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">Repos</text>
  <text x="744" y="470" font-family="Gabarito" font-weight="760" font-size="44" fill="#f4efe6">${data.repos}</text>
  <text x="900" y="424" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">Best streak</text>
  <text x="900" y="470" font-family="Gabarito" font-weight="760" font-size="44" fill="#f4efe6">${data.bestStreak}<tspan font-size="22" font-weight="500" fill="#9a958d"> ${plural(data.bestStreak, 'day')}</tspan></text>
  <g transform="translate(92 452)">${monthBars(data)}</g>
  ${highlight(
    700,
    bestDay ? `Best day · ${bestDay.landedWork} ${plural(bestDay.landedWork, 'PR')}` : 'Best day',
    bestDay ? shortDay(bestDay.day) : '—',
  )}
  ${highlight(
    836,
    bestMonth ? `Best month · ${bestMonth.landedWork} ${plural(bestMonth.landedWork, 'PR')}` : 'Best month',
    bestMonth ? monthName(bestMonth.month) : '—',
  )}
  ${highlight(
    972,
    topRepo ? `Top repo · ${topRepo.landedWork} ${plural(topRepo.landedWork, 'PR')}` : 'Top repo',
    repoName,
  )}
</svg>`
}

export function renderYearPng(data: YearData): Promise<Uint8Array> {
  return renderSharePng(yearCardSvg(data))
}

export async function handleYearCardRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url)
  const match = /^\/year\/(\d{4})\.png$/.exec(url.pathname)
  const profileMatch = /^\/u\/([^/]+)\/year\/(\d{4})\.png$/.exec(url.pathname)
  if ((!match && !profileMatch) || request.method !== 'GET') return null
  const year = Number(match ? match[1] : profileMatch?.[2])
  if (year < 2008 || year > 2100) return new Response('Not found', { status: 404 })
  const { sessionFromCookieHeader } = await import('./session')
  const { resolveSessionLogin } = await import('./session-login')
  const { readGitHubToken } = await import('./token-store')
  const { canonicalLogin } = await import('~/lib/profile')
  const session = await sessionFromCookieHeader(request.headers.get('cookie'))
  const requestedRaw = url.searchParams.get('login') ?? (profileMatch ? decodeSafe(profileMatch[1]) : null)
  let login: string | null = null
  if (requestedRaw !== null) {
    login = canonicalLogin(requestedRaw)?.toLowerCase() ?? null
    if (!login) return new Response('Not found', { status: 404 })
  } else if (session) {
    try {
      login = await resolveSessionLogin(session)
    } catch {
      return new Response('Could not verify the signed-in account.', { status: 401 })
    }
  }
  if (!login) return new Response('Sign in to Cairn to render this share card.', { status: 404 })
  let token: string | null = null
  if (session) {
    try {
      const sessionLogin = await resolveSessionLogin(session)
      if (sessionLogin === login) token = session.token
    } catch {
      token = null
    }
  }
  if (!token) token = await readGitHubToken(login)
  if (!token)
    return new Response('Open Cairn while signed in once to warm the year share card.', { status: 404 })
  const { loadYear } = await import('./year')
  try {
    const data = await loadYear(token, year, new Date(), { login, publicOnly: true })
    const png = await renderYearPng(data)
    return new Response(png as unknown as BodyInit, {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' },
    })
  } catch {
    return new Response('Could not render the year share card.', { status: 502 })
  }
}

function decodeSafe(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
