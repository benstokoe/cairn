import { formatNumber } from '~/lib/format'
import type { DashboardData } from './dashboard'

export type CardKind = 'streak' | 'alltime'

export type CardInput = {
  kind: CardKind
  streak: number | null
  todayPrs: number | null
  landedWork: number | null
  landedLines: number | null
  activeDays: number | null
  repos: number | null
  longestStreak: number | null
}

export function parseCardPath(raw: string | undefined | null): CardKind | null {
  if (raw === 'streak.svg') return 'streak'
  if (raw === 'alltime.svg') return 'alltime'
  return null
}

export function cardInput(data: DashboardData | null, kind: CardKind): CardInput {
  if (!data) {
    return {
      kind,
      streak: null,
      todayPrs: null,
      landedWork: null,
      landedLines: null,
      activeDays: null,
      repos: null,
      longestStreak: null,
    }
  }
  const allTime = data.allTime ?? null
  return {
    kind,
    streak: data.streak ?? null,
    todayPrs: data.todaySummary?.landedWork ?? null,
    landedWork: allTime?.landedWork ?? null,
    landedLines: allTime?.landedLines ?? null,
    activeDays: allTime?.activeDays ?? null,
    repos: allTime?.repos ?? null,
    longestStreak: allTime?.longestStreak ?? null,
  }
}

const WIDTH = 800
const HEIGHT = 208
const PAD_X = 36
const FONT = "Verdana, 'DejaVu Sans', 'Liberation Sans', sans-serif"
const STAT_X = [392, 546, 672]
const SMALL_STAT_X = [320, 504, 650]

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function mark(x: number, y: number, scale: number): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <rect x="10" y="0" width="24" height="9" rx="4.5" class="mark-top" fill="#ff8a54"/>
    <rect x="4" y="13" width="36" height="9" rx="4.5" class="mark-mid" fill="#1d1a16"/>
    <rect x="0" y="26" width="44" height="9" rx="4.5" class="mark-bottom" fill="#d64a16"/>
  </g>`
}

function heroFontSize(text: string): number {
  if (text.length <= 5) return 78
  if (text.length <= 7) return 64
  return 52
}

function smallHeroFontSize(text: string): number {
  if (text.length <= 4) return 96
  if (text.length <= 6) return 72
  if (text.length <= 8) return 60
  if (text.length <= 10) return 50
  return 34
}

function statFontSize(text: string): number {
  if (text.length > 8) return 20
  if (text.length > 6) return 24
  if (text.length > 4) return 27
  return 30
}

function smallStatFontSize(text: string): number {
  if (text.length > 10) return 22
  if (text.length > 8) return 26
  if (text.length > 6) return 30
  if (text.length > 4) return 34
  return 38
}

type Stat = {
  label: string
  value: number | null
  unit?: string
}

type StatLayout = {
  x: number
  labelY: number
  valueY: number
  labelSize: number
  unitSize: number
  valueSize: (text: string) => number
}

function statColumn(layout: StatLayout, stat: Stat): string {
  const text = stat.value === null ? '—' : formatNumber(stat.value)
  const size = layout.valueSize(text)
  const valueClass = stat.value === null ? 'muted' : 'ink'
  const valueFill = stat.value === null ? '#6b655c' : '#1d1a16'
  const unitPart =
    stat.value !== null && stat.unit
      ? `<tspan dx="5" font-size="${layout.unitSize}" font-weight="500" class="muted" fill="#6b655c">${escapeXml(stat.unit)}</tspan>`
      : ''
  return `<text x="${layout.x}" y="${layout.labelY}" font-family="${FONT}" font-size="${layout.labelSize}" font-weight="600" letter-spacing="0.1" class="muted" fill="#6b655c">${escapeXml(stat.label)}</text>
  <text x="${layout.x}" y="${layout.valueY}" font-family="${FONT}" font-size="${size}" font-weight="700" letter-spacing="-0.4" class="${valueClass}" fill="${valueFill}">${escapeXml(text)}${unitPart}</text>`
}

const WIDE_STAT_LAYOUT: Omit<StatLayout, 'x'> = {
  labelY: 104,
  valueY: 146,
  labelSize: 16,
  unitSize: 17,
  valueSize: statFontSize,
}

const SMALL_STAT_LAYOUT: Omit<StatLayout, 'x'> = {
  labelY: 96,
  valueY: 140,
  labelSize: 20,
  unitSize: 22,
  valueSize: smallStatFontSize,
}

function statsMarkup(xs: number[], layout: Omit<StatLayout, 'x'>, stats: Stat[]): string {
  return stats
    .map((stat, index) => statColumn({ ...layout, x: xs[index] ?? xs[xs.length - 1] }, stat))
    .join('\n  ')
}

type CardFrame = {
  title: string
  tag: string
  hero: string
  caption: string
  warm: boolean
  stats: Stat[]
}

function cardFrame(frame: CardFrame): string {
  const heroSize = heroFontSize(frame.hero)
  const smallHeroSize = smallHeroFontSize(frame.hero)
  const captionSize = frame.warm ? 18 : 16
  const wideStats = statsMarkup(STAT_X, WIDE_STAT_LAYOUT, frame.stats)
  const smallStats = statsMarkup(SMALL_STAT_X, SMALL_STAT_LAYOUT, frame.stats)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escapeXml(frame.title)}">
  <title>${escapeXml(frame.title)}</title>
  <defs>
    <clipPath id="cairn-card-clip"><rect width="${WIDTH}" height="${HEIGHT}" rx="24"/></clipPath>
    <radialGradient id="cairn-card-glow" cx="86%" cy="0%" r="85%">
      <stop offset="0%" stop-color="#c2410c" stop-opacity="0.1" class="glow-a"/>
      <stop offset="55%" stop-color="#c2410c" stop-opacity="0.03" class="glow-b"/>
      <stop offset="100%" stop-color="#c2410c" stop-opacity="0" class="glow-c"/>
    </radialGradient>
  </defs>
  <style>
    .surface{fill:#fdfaf4}
    .card-line{stroke:rgba(35,28,20,0.12)}
    .divider{stroke:rgba(35,28,20,0.12)}
    .ink{fill:#1d1a16}
    .muted{fill:#6b655c}
    .accent{fill:#c2410c}
    .mark-top{fill:#ff8a54}
    .mark-mid{fill:#1d1a16}
    .mark-bottom{fill:#d64a16}
    .glow-a{stop-color:#c2410c;stop-opacity:0.10}
    .glow-b{stop-color:#c2410c;stop-opacity:0.03}
    .glow-c{stop-color:#c2410c;stop-opacity:0}
    .small{display:none}
    @media (max-width:520px){
      .wide{display:none}
      .small{display:inline}
    }
    @media (prefers-color-scheme:dark){
      .surface{fill:#15171a}
      .card-line{stroke:rgba(255,255,255,0.08)}
      .divider{stroke:rgba(255,255,255,0.08)}
      .ink{fill:#f4efe6}
      .muted{fill:#9a958d}
      .accent{fill:#ff8a54}
      .mark-top{fill:#ff8a54}
      .mark-mid{fill:#f4efe6}
      .mark-bottom{fill:#ff6b35}
      .glow-a{stop-color:#ff6b35;stop-opacity:0.16}
      .glow-b{stop-color:#ff6b35;stop-opacity:0.04}
      .glow-c{stop-color:#ff6b35;stop-opacity:0}
    }
  </style>
  <g clip-path="url(#cairn-card-clip)">
    <rect width="${WIDTH}" height="${HEIGHT}" class="surface" fill="#fdfaf4"/>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#cairn-card-glow)"/>
  </g>
  <rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${HEIGHT - 1}" rx="23.5" fill="none" class="card-line" stroke="rgba(35,28,20,0.12)"/>
  <g class="wide">
    ${mark(PAD_X, 32, 0.36)}
    <text x="62" y="46" font-family="${FONT}" font-size="22" font-weight="700" letter-spacing="-0.2" class="ink" fill="#1d1a16">Cairn</text>
    <text x="${WIDTH - PAD_X}" y="44" text-anchor="end" font-family="${FONT}" font-size="14" font-weight="600" letter-spacing="1.6" class="muted" fill="#6b655c">${escapeXml(frame.tag)}</text>
    <text x="${PAD_X}" y="146" font-family="${FONT}" font-size="${heroSize}" font-weight="700" letter-spacing="-2" class="accent" fill="#c2410c">${escapeXml(frame.hero)}</text>
    <text x="${PAD_X}" y="177" font-family="${FONT}" font-size="${captionSize}" font-weight="500" class="muted" fill="#6b655c">${escapeXml(frame.caption)}</text>
    <line x1="372" y1="86" x2="372" y2="164" class="divider" stroke="rgba(35,28,20,0.12)"/>
    ${wideStats}
  </g>
  <g class="small">
    ${mark(PAD_X, 29, 0.5)}
    <text x="68" y="46" font-family="${FONT}" font-size="30" font-weight="700" letter-spacing="-0.3" class="ink" fill="#1d1a16">Cairn</text>
    <text x="${WIDTH - PAD_X}" y="44" text-anchor="end" font-family="${FONT}" font-size="22" font-weight="600" letter-spacing="1.2" class="muted" fill="#6b655c">${escapeXml(frame.tag)}</text>
    <text x="${PAD_X}" y="136" font-family="${FONT}" font-size="${smallHeroSize}" font-weight="700" letter-spacing="-2" class="accent" fill="#c2410c">${escapeXml(frame.hero)}</text>
    <text x="${PAD_X}" y="176" font-family="${FONT}" font-size="24" font-weight="500" class="muted" fill="#6b655c">${escapeXml(frame.caption)}</text>
    ${smallStats}
  </g>
</svg>`
}

const COLD_TITLE = 'Cairn — open the dashboard once to warm this card'
const COLD_CAPTION = 'open Cairn signed in to warm this card'

export function buildStreakCardSvg(input: CardInput): string {
  const warm = input.streak !== null
  const hero = warm && input.streak !== null ? formatNumber(input.streak) : '—'
  const caption = warm ? (input.streak === 1 ? 'consecutive day' : 'consecutive days') : COLD_CAPTION
  const stats: Stat[] = [
    {
      label: 'Longest streak',
      value: input.longestStreak,
      unit: input.longestStreak === 1 ? 'day' : 'days',
    },
    { label: 'Active days', value: input.activeDays },
    { label: 'PRs today', value: input.todayPrs },
  ]
  return cardFrame({
    title: warm ? `Cairn — ${hero} day streak` : COLD_TITLE,
    tag: 'STREAK',
    hero,
    caption,
    warm,
    stats,
  })
}

export function buildAlltimeCardSvg(input: CardInput): string {
  const warm = input.landedWork !== null
  const hero = warm && input.landedWork !== null ? formatNumber(input.landedWork) : '—'
  const caption = warm
    ? input.landedWork === 1
      ? 'pull request merged'
      : 'pull requests merged'
    : COLD_CAPTION
  const stats: Stat[] = [
    { label: 'Landed lines', value: input.landedLines },
    { label: 'Active days', value: input.activeDays },
    { label: 'Repos', value: input.repos },
  ]
  const title = warm
    ? `Cairn — ${hero} ${input.landedWork === 1 ? 'pull request' : 'pull requests'} merged all time`
    : COLD_TITLE
  return cardFrame({
    title,
    tag: 'ALL TIME',
    hero,
    caption,
    warm,
    stats,
  })
}

export function buildCardSvg(input: CardInput): string {
  return input.kind === 'streak' ? buildStreakCardSvg(input) : buildAlltimeCardSvg(input)
}
