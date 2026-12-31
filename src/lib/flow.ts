import { addDays, toDayString, weekStart } from './domain'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

export const FLOW_WEEKS = 12

export function quantile(values: number[], q: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const clamped = Math.min(1, Math.max(0, q))
  const position = (sorted.length - 1) * clamped
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  const weight = position - lower
  return sorted[lower] + (sorted[upper] - sorted[lower]) * weight
}

export function median(values: number[]): number | null {
  return quantile(values, 0.5)
}

export function p75(values: number[]): number | null {
  return quantile(values, 0.75)
}

export type MergeTimes = {
  createdAt?: string | null
  mergedAt?: string | null
}

export function timeToMergeMs(pull: MergeTimes): number | null {
  if (!pull.createdAt || !pull.mergedAt) return null
  const created = Date.parse(pull.createdAt)
  const merged = Date.parse(pull.mergedAt)
  if (!Number.isFinite(created) || !Number.isFinite(merged)) return null
  const duration = merged - created
  return duration < 0 ? null : duration
}

export type TimeToMergeStats = {
  count: number
  medianMs: number | null
  p75Ms: number | null
}

export function timeToMergeStats(pulls: MergeTimes[]): TimeToMergeStats {
  const durations: number[] = []
  for (const pull of pulls) {
    const duration = timeToMergeMs(pull)
    if (duration !== null) durations.push(duration)
  }
  return {
    count: durations.length,
    medianMs: median(durations),
    p75Ms: p75(durations),
  }
}

export type FlowWindow = {
  startDay: string
  endDay: string
  weekStarts: string[]
}

export function flowWindow(today: string, weeks = FLOW_WEEKS): FlowWindow {
  if (weeks <= 0) return { startDay: today, endDay: today, weekStarts: [] }
  const currentWeekStart = weekStart(today)
  const startDay = addDays(currentWeekStart, -7 * (weeks - 1))
  const weekStarts = Array.from({ length: weeks }, (_, index) => addDays(startDay, index * 7))
  return { startDay, endDay: today, weekStarts }
}

export function flowWindowPulls<T extends MergeTimes>(pulls: T[], today: string, weeks = FLOW_WEEKS): T[] {
  const { startDay, endDay } = flowWindow(today, weeks)
  return pulls.filter((pull) => {
    if (!pull.mergedAt) return false
    const merged = Date.parse(pull.mergedAt)
    if (!Number.isFinite(merged)) return false
    const day = toDayString(new Date(merged))
    return day >= startDay && day <= endDay
  })
}

export type FlowWeek = {
  startDay: string
  endDay: string
  merged: number
  medianMs: number | null
  p75Ms: number | null
}

export function weeklyMerges(pulls: MergeTimes[], today: string, weeks = FLOW_WEEKS): FlowWeek[] {
  const { weekStarts } = flowWindow(today, weeks)
  const grouped = new Map<string, MergeTimes[]>(weekStarts.map((day) => [day, []]))
  for (const pull of flowWindowPulls(pulls, today, weeks)) {
    const day = toDayString(new Date(Date.parse(pull.mergedAt as string)))
    const key = weekStart(day)
    const bucket = grouped.get(key)
    if (bucket) bucket.push(pull)
  }
  return weekStarts.map((start) => {
    const bucket = grouped.get(start) ?? []
    const stats = timeToMergeStats(bucket)
    return {
      startDay: start,
      endDay: addDays(start, 6),
      merged: bucket.length,
      medianMs: stats.medianMs,
      p75Ms: stats.p75Ms,
    }
  })
}

export type SizeBucketId = 'tiny' | 'small' | 'medium' | 'large' | 'huge'

export type FlowBucket = {
  id: string
  label: string
  count: number
  share: number
}

export type SizeBucket = FlowBucket & { id: SizeBucketId }

const SIZE_BUCKETS: { id: SizeBucketId; label: string; max: number | null }[] = [
  { id: 'tiny', label: '0–50', max: 50 },
  { id: 'small', label: '51–150', max: 150 },
  { id: 'medium', label: '151–500', max: 500 },
  { id: 'large', label: '501–1,500', max: 1500 },
  { id: 'huge', label: '1,501+', max: null },
]

export type SizeDistribution = {
  total: number
  buckets: SizeBucket[]
  medianLines: number | null
  p75Lines: number | null
}

export function sizeDistribution(pulls: { landedLines?: number | null }[]): SizeDistribution {
  const lines = pulls.map((pull) => Math.max(0, Math.round(pull.landedLines ?? 0)))
  const counts = SIZE_BUCKETS.map(() => 0)
  for (const value of lines) {
    const index = SIZE_BUCKETS.findIndex((bucket) => bucket.max === null || value <= bucket.max)
    if (index >= 0) counts[index] += 1
  }
  const total = lines.length
  return {
    total,
    buckets: SIZE_BUCKETS.map((bucket, index) => ({
      id: bucket.id,
      label: bucket.label,
      count: counts[index],
      share: total > 0 ? counts[index] / total : 0,
    })),
    medianLines: median(lines),
    p75Lines: p75(lines),
  }
}

export type AgingBucketId = 'under-1d' | '1-2d' | '3-6d' | '7-13d' | '14-29d' | '30d-plus'

const AGING_BUCKETS: { id: AgingBucketId; label: string; maxDaysExclusive: number | null }[] = [
  { id: 'under-1d', label: '<1d', maxDaysExclusive: 1 },
  { id: '1-2d', label: '1–2d', maxDaysExclusive: 3 },
  { id: '3-6d', label: '3–6d', maxDaysExclusive: 7 },
  { id: '7-13d', label: '7–13d', maxDaysExclusive: 14 },
  { id: '14-29d', label: '14–29d', maxDaysExclusive: 30 },
  { id: '30d-plus', label: '30d+', maxDaysExclusive: null },
]

export function ageDays(createdAt: string | null | undefined, now: Date = new Date()): number | null {
  if (!createdAt) return null
  const created = Date.parse(createdAt)
  if (!Number.isFinite(created)) return null
  const diff = now.getTime() - created
  if (!Number.isFinite(diff)) return null
  return Math.max(0, diff / DAY_MS)
}

export type AgingDistribution = {
  total: number
  buckets: FlowBucket[]
}

export function agingDistribution(
  pulls: { createdAt?: string | null }[],
  now: Date = new Date(),
): AgingDistribution {
  const ages: number[] = []
  for (const pull of pulls) {
    const age = ageDays(pull.createdAt, now)
    if (age !== null) ages.push(age)
  }
  const counts = AGING_BUCKETS.map(() => 0)
  for (const age of ages) {
    const index = AGING_BUCKETS.findIndex(
      (bucket) => bucket.maxDaysExclusive === null || age < bucket.maxDaysExclusive,
    )
    if (index >= 0) counts[index] += 1
  }
  const total = ages.length
  return {
    total,
    buckets: AGING_BUCKETS.map((bucket, index) => ({
      id: bucket.id,
      label: bucket.label,
      count: counts[index],
      share: total > 0 ? counts[index] / total : 0,
    })),
  }
}

export type ReviewEvent = {
  author: string
  createdAt: string
}

export type FlowReviewPr = {
  repo: string
  number: number
  author: string
  reviews: ReviewEvent[]
  comments: ReviewEvent[]
}

export type ReviewWeek = {
  startDay: string
  count: number
}

export type ReviewSummary = {
  prsReviewed: number
  reviews: number
  comments: number
  total: number
  weekly: ReviewWeek[]
}

export function reviewSummary(
  prs: FlowReviewPr[],
  login: string,
  today: string,
  weeks = FLOW_WEEKS,
): ReviewSummary {
  const needle = login.toLowerCase()
  const { startDay, endDay, weekStarts } = flowWindow(today, weeks)
  const weeklyCounts = new Map<string, number>(weekStarts.map((day) => [day, 0]))
  let prsReviewed = 0
  let reviews = 0
  let comments = 0

  function recordWeek(createdAt: string) {
    const timestamp = Date.parse(createdAt)
    if (!Number.isFinite(timestamp)) return
    const day = toDayString(new Date(timestamp))
    if (day < startDay || day > endDay) return
    const key = weekStart(day)
    const current = weeklyCounts.get(key)
    if (current !== undefined) weeklyCounts.set(key, current + 1)
  }

  for (const pr of prs) {
    if (pr.author.toLowerCase() === needle) continue
    let reviewedPr = false
    for (const review of pr.reviews) {
      if (review.author.toLowerCase() !== needle) continue
      reviews += 1
      reviewedPr = true
      recordWeek(review.createdAt)
    }
    if (reviewedPr) prsReviewed += 1
    for (const comment of pr.comments) {
      if (comment.author.toLowerCase() !== needle) continue
      comments += 1
      recordWeek(comment.createdAt)
    }
  }

  return {
    prsReviewed,
    reviews,
    comments,
    total: reviews + comments,
    weekly: weekStarts.map((day) => ({ startDay: day, count: weeklyCounts.get(day) ?? 0 })),
  }
}

function decimal(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 60_000) return '<1m'
  const minutes = ms / 60_000
  if (minutes < 60) return `${Math.round(minutes)}m`
  const hours = ms / HOUR_MS
  if (hours < 48) return `${hours < 10 ? decimal(hours) : Math.round(hours)}h`
  const days = ms / DAY_MS
  return `${days < 10 ? decimal(days) : Math.round(days)}d`
}

export function formatAgeDays(days: number | null | undefined): string {
  if (days === null || days === undefined || !Number.isFinite(days)) return '—'
  const clamped = Math.max(0, days)
  if (clamped < 1) {
    const hours = clamped * 24
    if (hours < 1) return '<1h'
    return `${Math.max(1, Math.round(hours))}h`
  }
  if (clamped < 10) return `${decimal(clamped)}d`
  return `${Math.round(clamped)}d`
}
