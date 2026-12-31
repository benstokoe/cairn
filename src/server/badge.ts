import { formatNumber } from '~/lib/format'
import type { DashboardData } from './dashboard'

export type BadgeStat = 'prs' | 'streak'

export type BadgeInput = {
  stat: BadgeStat
  value: number | null
  streak?: number
}

export function parseBadgeStat(raw: string | null | undefined): BadgeStat {
  return raw === 'streak' ? 'streak' : 'prs'
}

const FONT_SIZE = 11
const HEIGHT = 20
const PAD_RIGHT = 9
const PAD_LEFT = 8
const MARK_WIDTH = 9
const MARK_GAP = 4
const RADIUS = 4

const NARROW = new Set(['i', 'l', 'j', 't', 'f', 'r', ' ', '.', ',', ':', ';', '!', "'", '|'])
const WIDE = new Set(['m', 'w', 'M', 'W'])

function charWidth(char: string): number {
  if (NARROW.has(char)) return 3.6
  if (WIDE.has(char)) return 9.8
  if (char >= '0' && char <= '9') return 7.4
  if (char >= 'A' && char <= 'Z') return 8.4
  if (char === '-') return 5
  return 6.8
}

export function measureText(text: string, size = FONT_SIZE): number {
  let width = 0
  for (const char of text) width += charWidth(char) * (size / FONT_SIZE)
  return Math.ceil(width) + Math.ceil(text.length * 0.1)
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function badgeValue(input: BadgeInput): string {
  if (input.value === null) return '—'
  if (input.stat === 'streak') {
    return `${formatNumber(input.value)} ${input.value === 1 ? 'day' : 'days'} streak`
  }
  return `${formatNumber(input.value)} ${input.value === 1 ? 'PR' : 'PRs'} today`
}

function mark(x: number, y: number): string {
  return `<g transform="translate(${x} ${y}) scale(0.24)">
    <rect x="10" y="0" width="24" height="9" rx="4.5" fill="#ff8a54"/>
    <rect x="4" y="13" width="36" height="9" rx="4.5" fill="#f4efe6"/>
    <rect x="0" y="26" width="44" height="9" rx="4.5" fill="#ff6b35"/>
  </g>`
}

export function buildBadgeSvg(input: BadgeInput): string {
  const label = 'cairn'
  const value = badgeValue(input)
  const leftWidth = PAD_LEFT + MARK_WIDTH + MARK_GAP + measureText(label) + PAD_RIGHT
  const rightWidth = PAD_LEFT + measureText(value) + PAD_RIGHT
  const width = leftWidth + rightWidth
  const title =
    input.value === null ? 'Cairn — open the dashboard once to warm this badge' : `Cairn — ${value}`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${HEIGHT}" viewBox="0 0 ${width} ${HEIGHT}" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <style>
    .bl{fill:#15171a}
    .blt{fill:#f4efe6}
    .br{fill:#ff6b35}
    .brt{fill:#1c0c04}
    .bs{stroke:#000;stroke-opacity:0.16}
    @media (prefers-color-scheme:dark){
      .bl{fill:#22262b}
      .blt{fill:#f4efe6}
      .br{fill:#ff7a45}
      .brt{fill:#1c0c04}
      .bs{stroke:#fff;stroke-opacity:0.2}
    }
  </style>
  <defs>
    <clipPath id="cairn-badge-clip"><rect width="${width}" height="${HEIGHT}" rx="${RADIUS}"/></clipPath>
  </defs>
  <g clip-path="url(#cairn-badge-clip)">
    <rect width="${leftWidth}" height="${HEIGHT}" class="bl" fill="#15171a"/>
    <rect x="${leftWidth}" width="${rightWidth}" height="${HEIGHT}" class="br" fill="#ff6b35"/>
  </g>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${HEIGHT - 1}" rx="${RADIUS - 0.5}" fill="none" class="bs" stroke="#000" stroke-opacity="0.16"/>
  ${mark(PAD_LEFT, 6.4)}
  <text x="${PAD_LEFT + MARK_WIDTH + MARK_GAP}" y="14" font-family="Verdana, 'DejaVu Sans', 'Liberation Sans', sans-serif" font-size="${FONT_SIZE}" font-weight="600" letter-spacing="0.1" class="blt" fill="#f4efe6">${escapeXml(label)}</text>
  <text x="${leftWidth + PAD_LEFT}" y="14" font-family="Verdana, 'DejaVu Sans', 'Liberation Sans', sans-serif" font-size="${FONT_SIZE}" font-weight="600" letter-spacing="0.1" class="brt" fill="#1c0c04">${escapeXml(value)}</text>
</svg>`
}

export function badgeInput(data: DashboardData | null, stat: BadgeStat): BadgeInput {
  if (!data) return { stat, value: null }
  if (stat === 'streak') return { stat, value: data.streak }
  return { stat, value: data.todaySummary.landedWork }
}
