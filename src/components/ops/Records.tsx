import { Link } from '@tanstack/react-router'
import { plural } from '~/lib/domain'
import { formatNumber } from '~/lib/format'
import { type NewRecord, personalRecords, type RecordsInput } from '~/lib/records'

const longDayFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const monthFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  month: 'short',
  year: 'numeric',
})

function formatLongDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return longDayFormatter.format(new Date(Date.UTC(year, month - 1, date))).replace(',', '')
}

function formatMonth(month: string): string {
  const [year, m] = month.split('-').map(Number)
  return monthFormatter.format(new Date(Date.UTC(year, m - 1, 1)))
}

const shortMonthFormatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' })

function shortMonth(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return `${date} ${shortMonthFormatter.format(new Date(Date.UTC(year, month - 1, 1)))}`
}

function formatRange(startDay: string, endDay: string): string {
  const [startYear, startMonth, startDate] = startDay.split('-').map(Number)
  const [endYear, endMonth, endDate] = endDay.split('-').map(Number)
  const startName = shortMonthFormatter.format(new Date(Date.UTC(startYear, startMonth - 1, 1)))
  const endName = shortMonthFormatter.format(new Date(Date.UTC(endYear, endMonth - 1, 1)))
  if (startYear === endYear && startMonth === endMonth) return `${startDate}–${endDate} ${endName} ${endYear}`
  if (startYear === endYear) return `${startDate} ${startName} – ${endDate} ${endName} ${endYear}`
  return `${startDate} ${startName} ${startYear} – ${endDate} ${endName} ${endYear}`
}

export function PersonalBests({ data }: { data: RecordsInput }) {
  const records = personalRecords(data)
  const empty =
    records.bestDay === null &&
    records.bestWeek === null &&
    records.bestMonth === null &&
    records.longestStreak === null

  return (
    <section className="ops-card ops-records" aria-label="Personal bests">
      <header className="ops-card-head">
        <h2>Personal bests</h2>
        <span>Since {formatLongDay(data.earliestDay)} · every merge Cairn has seen</span>
      </header>
      {empty ? (
        <p className="ops-records-empty">
          No landed work yet — the first merged pull request sets your first record.
        </p>
      ) : (
        <div className="ops-records-grid">
          {records.bestDay ? (
            <div className="ops-record-item">
              <span className="ops-record-label">Best day</span>
              <span className="ops-record-value">
                {formatNumber(records.bestDay.landedWork)}
                <span className="ops-record-unit">{plural(records.bestDay.landedWork, 'PR')}</span>
              </span>
              <span className="ops-record-sub">
                <Link className="ops-record-link" to="/day/$day" params={{ day: records.bestDay.day }}>
                  {formatLongDay(records.bestDay.day)}
                </Link>
                {' · '}
                {formatNumber(records.bestDay.landedLines)} lines
              </span>
            </div>
          ) : null}
          {records.bestDayLines ? (
            <div className="ops-record-item">
              <span className="ops-record-label">Best day · lines</span>
              <span className="ops-record-value">
                {formatNumber(records.bestDayLines.landedLines)}
                <span className="ops-record-unit">lines</span>
              </span>
              <span className="ops-record-sub">
                <Link className="ops-record-link" to="/day/$day" params={{ day: records.bestDayLines.day }}>
                  {formatLongDay(records.bestDayLines.day)}
                </Link>
                {' · '}
                {formatNumber(records.bestDayLines.landedWork)}{' '}
                {plural(records.bestDayLines.landedWork, 'PR')}
              </span>
            </div>
          ) : null}
          {records.bestWeek ? (
            <div className="ops-record-item">
              <span className="ops-record-label">Best week</span>
              <span className="ops-record-value">
                {formatNumber(records.bestWeek.landedWork)}
                <span className="ops-record-unit">{plural(records.bestWeek.landedWork, 'PR')}</span>
              </span>
              <span className="ops-record-sub">
                {formatRange(records.bestWeek.startDay, records.bestWeek.endDay)}
                {' · '}
                {formatNumber(records.bestWeek.landedLines)} lines
                {records.bestWeek.inProgress ? ' · in progress' : ''}
              </span>
            </div>
          ) : null}
          {records.bestMonth ? (
            <div className="ops-record-item">
              <span className="ops-record-label">Best month</span>
              <span className="ops-record-value">
                {formatNumber(records.bestMonth.landedWork)}
                <span className="ops-record-unit">{plural(records.bestMonth.landedWork, 'PR')}</span>
              </span>
              <span className="ops-record-sub">
                {formatMonth(records.bestMonth.month)}
                {' · '}
                {formatNumber(records.bestMonth.landedLines)} lines
                {records.bestMonth.days < records.bestMonth.totalDays ? ' · partial month' : ''}
              </span>
            </div>
          ) : null}
          {records.longestStreak ? (
            <div className="ops-record-item">
              <span className="ops-record-label">Longest streak</span>
              <span className="ops-record-value">
                {formatNumber(records.longestStreak.length)}
                <span className="ops-record-unit">{plural(records.longestStreak.length, 'day')}</span>
              </span>
              <span className="ops-record-sub">
                {formatRange(records.longestStreak.startDay, records.longestStreak.endDay)}
                {records.longestStreak.current ? ' · current' : ''}
              </span>
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}

function recordCopy(record: NewRecord): string {
  switch (record.kind) {
    case 'day':
      return `Most PRs in a day: ${formatNumber(record.value)} today, beating ${formatNumber(record.priorValue)} on ${shortMonth(record.priorDay)}`
    case 'day-lines':
      return `Most landed lines in a day: ${formatNumber(record.value)} today, beating ${formatNumber(record.priorValue)} on ${shortMonth(record.priorDay)}`
    case 'week':
      return `Most PRs in a week: ${formatNumber(record.value)} this week, beating ${formatNumber(record.priorValue)} in the week of ${shortMonth(record.priorDay)}`
    case 'streak':
      return `Longest streak: ${formatNumber(record.value)} ${plural(record.value, 'day')}, beating ${formatNumber(record.priorValue)}`
  }
}

export function NewRecordCallout({ records }: { records: NewRecord[] }) {
  if (records.length === 0) return null
  return (
    <section className="ops-record-callout" aria-label="New personal records">
      <span className="ops-record-flag">New record</span>
      <ul className="ops-record-lines">
        {records.map((record) => (
          <li key={record.kind}>{recordCopy(record)}</li>
        ))}
      </ul>
    </section>
  )
}
