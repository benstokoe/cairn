import { Link } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { addDays, formatDayLabel, heatLevel, plural } from '~/lib/domain'
import type { DaySummary } from '~/server/dashboard'

const WEEKDAY_LABELS: Record<number, string> = { 0: 'Mon', 2: 'Wed', 4: 'Fri' }
const WEEKDAY_SHORT: Record<number, string> = { 0: 'M', 2: 'W', 4: 'F' }

export function ActivityHeatmap({
  weeks,
  days,
  today,
  selected,
  onPick,
}: {
  weeks: { startDay: string }[]
  days: Map<string, DaySummary>
  today: string
  selected?: string
  onPick?: (day: string) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = scroller.current
    if (node) node.scrollLeft = node.scrollWidth
  }, [])

  return (
    <>
      <div className="ops-hist-scroll">
        <div className="ops-hist-heat" ref={scroller}>
          <div className="ops-hist-row">
            <div className="ops-hist-weekdays" aria-hidden="true">
              {Array.from({ length: 7 }, (_, index) => (
                <span className="ops-hist-weekday" key={index}>
                  {WEEKDAY_LABELS[index] ? (
                    <>
                      <span className="ops-hist-weekday-full">{WEEKDAY_LABELS[index]}</span>
                      <span className="ops-hist-weekday-short">{WEEKDAY_SHORT[index]}</span>
                    </>
                  ) : null}
                </span>
              ))}
            </div>
            {weeks.map((week) => (
              <div className="ops-hist-col" key={week.startDay}>
                {Array.from({ length: 7 }, (_, index) => {
                  const day = addDays(week.startDay, index)
                  const summary = days.get(day)
                  const isFuture = day > today || !summary
                  const count = summary?.landedWork ?? 0
                  const classes = [
                    'ops-cell',
                    isFuture ? 'is-future' : `heat-${heatLevel(count)}`,
                    day === today ? 'is-today' : '',
                    day === selected ? 'is-selected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')
                  if (isFuture) return <span className={classes} key={day} />
                  const label =
                    count === 0
                      ? `${formatDayLabel(day)}: quiet day — nothing landed`
                      : `${formatDayLabel(day)}: ${count} ${plural(count, 'pull request')} merged`
                  if (onPick) {
                    return (
                      <button
                        type="button"
                        className={classes}
                        key={day}
                        aria-label={label}
                        aria-pressed={day === selected}
                        title={label}
                        onClick={() => onPick(day)}
                      />
                    )
                  }
                  return (
                    <Link
                      className={classes}
                      key={day}
                      to="/history"
                      search={{ day }}
                      title={label}
                      aria-label={label}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="ops-hist-hint" aria-hidden="true">
        ← Scroll for earlier weeks
      </p>
    </>
  )
}

export function HeatmapFooter({ start, end }: { start: string; end: string }) {
  return (
    <div className="ops-heat-foot">
      <span>
        {formatDayLabel(start)} – {formatDayLabel(end)}
      </span>
      <span className="ops-legend" aria-hidden="true">
        <span>Less</span>
        {([0, 1, 2, 3, 4] as const).map((level) => (
          <span className={`ops-swatch heat-${level}`} key={level} />
        ))}
        <span>More</span>
      </span>
    </div>
  )
}
