import { Link, useNavigate } from '@tanstack/react-router'
import { useMemo } from 'react'
import { OpsShell } from '~/components/ops/OpsShell'
import {
  type CompareRange,
  compareRepos,
  defaultCompareRanges,
  formatRange,
  metricDelta,
  monthKey,
  monthOfRange,
  monthRange,
  type PeriodStats,
  parseRange,
  summarizePeriod,
} from '~/lib/compare'
import { formatDayLabel, plural, repoSlug, TIME_ZONE_LABEL } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import type { AllTimeData } from '~/server/alltime'

const monthFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  month: 'short',
  year: 'numeric',
})

const shortDayFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
})

function monthLabel(month: string): string {
  const [year, m] = month.split('-').map(Number)
  return monthFormatter.format(new Date(Date.UTC(year, m - 1, 1)))
}

function rangeLabel(range: CompareRange): string {
  const month = monthOfRange(range)
  if (month) return monthLabel(month)
  const [fy, fm, fd] = range.from.split('-').map(Number)
  const [ty, tm, td] = range.to.split('-').map(Number)
  const fromText = `${fd} ${shortDayFormatter.format(new Date(Date.UTC(fy, fm - 1, 1)))}`
  const toText = `${td} ${shortDayFormatter.format(new Date(Date.UTC(ty, tm - 1, 1)))}`
  if (fy === ty) return `${fromText} – ${toText} ${ty}`
  return `${fromText} ${fy} – ${toText} ${ty}`
}

function DeltaChip({ a, b }: { a: number; b: number }) {
  const delta = metricDelta(a, b)
  if (delta.direction === 'flat') {
    return (
      <span className="cmp-delta is-flat">
        0<span className="ops-sr"> no change</span>
      </span>
    )
  }
  const sign = delta.direction === 'up' ? '+' : '−'
  const magnitude = formatNumber(Math.abs(delta.diff))
  const pct = delta.pct !== null && delta.pct !== 0 ? `, ${sign}${Math.abs(delta.pct)}%` : ''
  return (
    <span className={`cmp-delta is-${delta.direction}`}>
      {sign}
      {magnitude}
      {pct ? (
        <span className="cmp-delta-pct">
          ({sign}
          {Math.abs(delta.pct ?? 0)}%)
        </span>
      ) : null}
      <span className="ops-sr"> from A to B</span>
    </span>
  )
}

type Metric = {
  label: string
  value: (stats: PeriodStats) => number
  sub?: (stats: PeriodStats) => string
}

const METRICS: Metric[] = [
  { label: 'PRs merged', value: (stats) => stats.landedWork },
  { label: 'Landed lines', value: (stats) => stats.landedLines },
  { label: 'Repos with work', value: (stats) => stats.repoCount },
  {
    label: 'Active days',
    value: (stats) => stats.activeDays,
    sub: (stats) => `of ${plural(stats.coveredDays, 'day')} in history`,
  },
]

function MetricRow({ metric, a, b }: { metric: Metric; a: PeriodStats; b: PeriodStats }) {
  const valueA = metric.value(a)
  const valueB = metric.value(b)
  const scale = Math.max(1, valueA, valueB)
  return (
    <tr>
      <th scope="row">
        <span className="cmp-metric-label">{metric.label}</span>
        {metric.sub ? <span className="cmp-metric-sub">{metric.sub(a)}</span> : null}
      </th>
      <td>
        <span className="cmp-cell">
          <span className="cmp-num">{formatNumber(valueA)}</span>
          <span className="cmp-bar" aria-hidden="true">
            <span style={{ width: `${(valueA / scale) * 100}%` }} />
          </span>
        </span>
      </td>
      <td>
        <span className="cmp-cell">
          <span className="cmp-num">{formatNumber(valueB)}</span>
          <span className="cmp-bar" aria-hidden="true">
            <span style={{ width: `${(valueB / scale) * 100}%` }} />
          </span>
        </span>
      </td>
      <td className="cmp-delta-cell">
        <DeltaChip a={valueA} b={valueB} />
      </td>
    </tr>
  )
}

function MonthPicker({
  label,
  slot,
  range,
  months,
  onChange,
}: {
  label: string
  slot: 'a' | 'b'
  range: CompareRange
  months: string[]
  onChange: (range: CompareRange) => void
}) {
  const selected = monthOfRange(range)
  const options = months.includes(selected ?? '') || selected === null ? months : [selected, ...months]
  return (
    <label className={`cmp-field cmp-field-${slot}`}>
      <span className="cmp-field-label">{label}</span>
      <select
        className="cmp-select"
        value={selected ?? 'custom'}
        onChange={(event) => {
          const next = monthRange(event.target.value)
          if (next) onChange(next)
        }}
      >
        {selected === null ? (
          <option value="custom" disabled>
            Custom range
          </option>
        ) : null}
        {options.map((month) => (
          <option key={month} value={month}>
            {monthLabel(month)}
          </option>
        ))}
      </select>
      <span className="cmp-field-range">
        {formatDayLabel(range.from)} – {formatDayLabel(range.to)}
      </span>
    </label>
  )
}

export function CompareView({
  data,
  searchA,
  searchB,
}: {
  data: AllTimeData
  searchA?: string
  searchB?: string
}) {
  const navigate = useNavigate()
  const defaults = useMemo(() => defaultCompareRanges(data.today), [data.today])
  const rangeA = parseRange(searchA) ?? defaults.a
  const rangeB = parseRange(searchB) ?? defaults.b

  const statsA = summarizePeriod(data.days, rangeA, {
    earliestDay: data.earliestDay,
    today: data.today,
  })
  const statsB = summarizePeriod(data.days, rangeB, {
    earliestDay: data.earliestDay,
    today: data.today,
  })
  const repos = compareRepos(statsA, statsB)

  const months = useMemo(() => {
    const found = new Set<string>()
    for (const day of data.days) found.add(monthKey(day.day))
    const earliest = monthKey(data.earliestDay)
    const latest = monthKey(data.today)
    const list = [...found]
      .filter((month) => month >= earliest && month <= latest)
      .sort()
      .reverse()
    return list.length > 0 ? list : [latest]
  }, [data.days, data.earliestDay, data.today])

  const go = (a: CompareRange, b: CompareRange) => {
    navigate({ to: '/compare', search: { a: formatRange(a), b: formatRange(b) } })
  }

  const labelA = rangeLabel(rangeA)
  const labelB = rangeLabel(rangeB)
  const bothQuiet = statsA.landedWork === 0 && statsB.landedWork === 0
  const clipped = statsA.coveredDays < statsA.rangeDays || statsB.coveredDays < statsB.rangeDays

  return (
    <OpsShell active="compare">
      <header className="ops-head">
        <div className="ops-title-wrap">
          <h1 className="ops-title">Compare</h1>
          <span className="ops-date">Two periods side by side · {TIME_ZONE_LABEL}</span>
        </div>
      </header>

      <section className="cmp-pickbar" aria-label="Choose periods">
        <MonthPicker
          label="Period A"
          slot="a"
          range={rangeA}
          months={months}
          onChange={(next) => go(next, rangeB)}
        />
        <button
          className="cmp-swap"
          type="button"
          onClick={() => go(rangeB, rangeA)}
          aria-label="Swap period A and period B"
          title="Swap periods"
        >
          <svg
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 8h14" />
            <path d="m14 4 4 4-4 4" />
            <path d="M20 16H6" />
            <path d="m10 12-4 4 4 4" />
          </svg>
          <span>Swap</span>
        </button>
        <MonthPicker
          label="Period B"
          slot="b"
          range={rangeB}
          months={months}
          onChange={(next) => go(rangeA, next)}
        />
      </section>

      {clipped ? (
        <p className="cmp-note">
          History starts {formatDayLabel(data.earliestDay)} and runs to today — only days Cairn holds are
          counted.
        </p>
      ) : null}

      <section className="ops-card cmp-card">
        <header className="ops-card-head">
          <h2>Side by side</h2>
          <span>
            A = {labelA} · B = {labelB}
          </span>
        </header>
        <div className="cmp-table-wrap">
          <table className="cmp-table">
            <thead>
              <tr>
                <th scope="col" className="cmp-measure-col">
                  Measure
                </th>
                <th scope="col">
                  <span className="cmp-col-tag">A</span>
                  {labelA}
                </th>
                <th scope="col">
                  <span className="cmp-col-tag">B</span>
                  {labelB}
                </th>
                <th scope="col" className="cmp-delta-col">
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {METRICS.map((metric) => (
                <MetricRow key={metric.label} metric={metric} a={statsA} b={statsB} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ops-card cmp-repos">
        <header className="ops-card-head">
          <h2>By repo</h2>
          <span>
            A → B · {labelA} → {labelB}
          </span>
        </header>
        {bothQuiet ? (
          <p className="cmp-empty">No landed work in either period — two quiet stretches.</p>
        ) : (
          <div className="cmp-table-wrap">
            <table className="ops-table cmp-repo-table">
              <thead>
                <tr>
                  <th>Repo</th>
                  <th className="num">PRs · A → B</th>
                  <th className="num">Landed lines · A → B</th>
                </tr>
              </thead>
              <tbody>
                {repos.map((row) => (
                  <tr key={row.repo}>
                    <td className="repo">
                      <Link className="ops-repo-link" to="/repo/$name" params={{ name: repoSlug(row.repo) }}>
                        {row.repoName}
                      </Link>
                    </td>
                    <td className="num" data-label="PRs · A → B">
                      <span className="cmp-flow">
                        <span className="cmp-flow-a">{formatNumber(row.a.landedWork)}</span>
                        <span className="cmp-flow-arrow" aria-hidden="true">
                          →
                        </span>
                        <span className="cmp-flow-b">{formatNumber(row.b.landedWork)}</span>
                      </span>
                      <DeltaChip a={row.a.landedWork} b={row.b.landedWork} />
                    </td>
                    <td className="num" data-label="Landed lines · A → B">
                      <span className="cmp-flow">
                        <span className="cmp-flow-a">{formatNumber(row.a.landedLines)}</span>
                        <span className="cmp-flow-arrow" aria-hidden="true">
                          →
                        </span>
                        <span className="cmp-flow-b">{formatNumber(row.b.landedLines)}</span>
                      </span>
                      <DeltaChip a={row.a.landedLines} b={row.b.landedLines} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </OpsShell>
  )
}
