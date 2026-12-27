const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export type WeekStripDay = { day: string; landedWork: number; isFuture?: boolean }

export function WeekStrip({ days, highlight }: { days: WeekStripDay[]; highlight?: string }) {
  const max = Math.max(1, ...days.map((day) => day.landedWork))
  return (
    <div className="ops-week-row">
      {days.map((day, index) => {
        const height = day.landedWork === 0 ? 0 : Math.max(0.18, day.landedWork / max)
        return (
          <div
            className={`ops-week-day${day.day === highlight ? ' is-today' : ''}${day.isFuture ? ' is-future' : ''}${day.landedWork === 0 ? ' is-zero' : ''}`}
            key={day.day}
            title={`${day.landedWork} merged`}
          >
            <span className="ops-week-letter">{LETTERS[index]}</span>
            <span className="ops-week-bar">
              <span className="ops-week-bar-fill" style={{ transform: `scaleY(${height})` }} />
            </span>
            <span className="ops-week-count">{day.isFuture ? '–' : day.landedWork}</span>
          </div>
        )
      })}
    </div>
  )
}
