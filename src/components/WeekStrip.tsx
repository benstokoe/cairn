import { heatLevel } from '~/lib/domain'
import { formatNumber } from '~/lib/format'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export type WeekStripDay = {
  day: string
  landedWork: number
  landedLines: number
  isToday: boolean
  isFuture: boolean
}

export function WeekStrip({ days }: { days: WeekStripDay[] }) {
  return (
    <div className="week-strip">
      {days.map((day, index) => {
        const level = day.isFuture ? 0 : heatLevel(day.landedWork)
        const classes = [
          'week-cell',
          `heat-${level}`,
          day.isToday ? 'is-today' : '',
          day.isFuture ? 'is-future' : '',
        ]
          .filter(Boolean)
          .join(' ')
        return (
          <div className="week-col" key={day.day}>
            <span className="week-letter">{LETTERS[index]}</span>
            <span className={classes} title={`${formatNumber(day.landedWork)} landed work`}>
              {!day.isFuture && day.landedWork > 0 ? day.landedWork : ''}
            </span>
          </div>
        )
      })}
    </div>
  )
}
