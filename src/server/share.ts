import { initWasm, Resvg } from '@resvg/resvg-wasm'
import resvgWasm from '@resvg/resvg-wasm/index_bg.wasm'
import {
  addDays,
  formatDayLabel,
  formatWeekLabel,
  heatLevel,
  plural,
  timeZoneLabel,
  weekStart,
} from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import gabarito500 from '../../public/fonts/gabarito-500.ttf?inline'
import gabarito650 from '../../public/fonts/gabarito-650.ttf?inline'
import gabarito760 from '../../public/fonts/gabarito-760.ttf?inline'
import sora700 from '../../public/fonts/sora-700.ttf?inline'
import type { DashboardData } from './dashboard'
import { dedupeInRequest, scheduleBackground } from './request-scope'

export type ShareKind = 'today' | 'week'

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

function heatSquares(data: DashboardData): string {
  const cells: string[] = []
  const size = 11
  const gap = 3
  data.weeks.forEach((week, col) => {
    const dayMap = new Map(data.days.map((d) => [d.day, d]))
    for (let row = 0; row < 7; row++) {
      const day = addDays(week.startDay, row)
      const summary = dayMap.get(day)
      const future = day > data.today || !summary
      const level = future ? -1 : heatLevel(summary?.landedWork ?? 0)
      const fill =
        level < 0
          ? 'rgba(255,255,255,0.03)'
          : [
              'rgba(255,255,255,0.06)',
              'rgba(255,138,84,0.28)',
              'rgba(255,138,84,0.48)',
              'rgba(255,138,84,0.72)',
              '#ff8a54',
            ][level]
      cells.push(
        `<rect x="${col * (size + gap)}" y="${row * (size + gap)}" width="${size}" height="${size}" rx="4" fill="${fill}" />`,
      )
    }
  })
  return cells.join('')
}

export type ShareCardInput = {
  kind: ShareKind
  title: string
  subtitle: string
  value: number
  valueLabel: string
  landedLines: number
  repos: number
  streak: number
  goal?: { landedWork: number; target: number }
  dashboard: DashboardData
}

export function buildShareSvg(input: ShareCardInput): string {
  const { kind, title, subtitle, value, valueLabel, landedLines, repos, streak, goal, dashboard } = input
  const goalPct = goal ? Math.max(0, Math.min(1, goal.landedWork / Math.max(1, goal.target))) : 0
  const goalText = goal ? `${goal.landedWork} of ${goal.target} PRs this week` : ''
  const heat = heatSquares(dashboard)
  const subtitleLine = escapeXml(subtitle)
  const titleLine = escapeXml(title)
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
  <text x="1108" y="108" text-anchor="end" font-family="Gabarito" font-weight="650" font-size="22" fill="#9a958d">${escapeXml(kind === 'today' ? 'Today' : 'This week')}</text>
  <text x="92" y="196" font-family="Sora" font-weight="700" font-size="54" letter-spacing="-1.5" fill="#f4efe6">${titleLine}</text>
  <text x="92" y="236" font-family="Gabarito" font-weight="500" font-size="22" fill="#9a958d">${subtitleLine}</text>
  <text x="92" y="382" font-family="Gabarito" font-weight="760" font-size="160" letter-spacing="-5" fill="#ff8a54">${formatNumber(value)}</text>
  <text x="98" y="432" font-family="Gabarito" font-weight="650" font-size="26" fill="#f4efe6">${escapeXml(valueLabel)}</text>
  <text x="98" y="462" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">${plural(value, 'pull request')} merged</text>
  <line x1="700" y1="292" x2="700" y2="478" stroke="rgba(255,255,255,0.08)" />
  <text x="744" y="326" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">Landed lines</text>
  <text x="744" y="372" font-family="Gabarito" font-weight="760" font-size="52" fill="#f4efe6">${formatNumber(landedLines)}</text>
  <text x="744" y="424" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">Repos</text>
  <text x="744" y="470" font-family="Gabarito" font-weight="760" font-size="44" fill="#f4efe6">${repos}</text>
  <text x="880" y="424" font-family="Gabarito" font-weight="500" font-size="20" fill="#9a958d">Streak</text>
  <text x="880" y="470" font-family="Gabarito" font-weight="760" font-size="44" fill="#f4efe6">${streak}<tspan font-size="22" font-weight="500" fill="#9a958d"> ${plural(streak, 'day')}</tspan></text>
  <g transform="translate(92 480)">${heat}</g>
  <g transform="translate(700 514)">
    <text x="0" y="0" font-family="Gabarito" font-weight="650" font-size="18" fill="#b3aea6">${escapeXml(goalText)}</text>
    <rect x="0" y="14" width="408" height="10" rx="5" fill="rgba(255,255,255,0.08)" />
    <rect x="0" y="14" width="${Math.round(408 * goalPct)}" height="10" rx="5" fill="#ff6b35" />
  </g>
</svg>`
}

function dataUrlBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

let cachedFonts: Uint8Array[] | null = null
let wasmInitialized = false

function fontBuffers(): Uint8Array[] {
  if (!cachedFonts) {
    cachedFonts = [gabarito500, gabarito650, gabarito760, sora700].map(dataUrlBytes)
  }
  return cachedFonts
}

function ensureWasm(): Promise<void> {
  if (wasmInitialized) return Promise.resolve()
  const promise = dedupeInRequest('internal:resvg-wasm', async () => {
    try {
      await initWasm(resvgWasm)
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('Already initialized'))) throw error
    }
    wasmInitialized = true
  })
  scheduleBackground(promise)
  return promise
}

export async function renderSharePng(svg: string): Promise<Uint8Array> {
  await ensureWasm()
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1200 },
    font: { fontBuffers: fontBuffers(), loadSystemFonts: false, defaultFontFamily: 'Gabarito' },
  })
  return resvg.render().asPng()
}

function zoneLabel(data: DashboardData): string {
  return data.timeZoneLabel?.trim() || timeZoneLabel(data.timeZone)
}

export function todayCard(data: DashboardData): ShareCardInput {
  const today = data.todaySummary
  return {
    kind: 'today',
    title: formatDayLabel(data.today),
    subtitle: `${data.today} · ${zoneLabel(data)}`,
    value: today.landedWork,
    valueLabel: 'PRs merged',
    landedLines: today.landedLines,
    repos: today.repos.length,
    streak: data.streak,
    goal: data.goal,
    dashboard: data,
  }
}

export function weekCard(data: DashboardData): ShareCardInput {
  const monday = weekStart(data.today)
  const sunday = addDays(monday, 6)
  const repos = new Set<string>()
  for (const day of data.weekSoFar.days) {
    if (day.isFuture) continue
    const summary = data.days.find((entry) => entry.day === day.day)
    for (const pr of summary?.prs ?? []) repos.add(pr.repo)
  }
  return {
    kind: 'week',
    title: `Week of ${formatWeekLabel(monday)}`,
    subtitle: `${formatDayLabel(monday)} – ${formatDayLabel(sunday)} · ${zoneLabel(data)}`,
    value: data.weekSoFar.landedWork,
    valueLabel: 'PRs merged this week',
    landedLines: data.weekSoFar.landedLines,
    repos: repos.size,
    streak: data.streak,
    goal: data.goal,
    dashboard: data,
  }
}
