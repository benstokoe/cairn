const numberFormatter = new Intl.NumberFormat('en-GB')

export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

export function statValueClass(...parts: string[]): string {
  const length = parts.join('').length
  if (length >= 11) return 'ops-tile-value is-fit-sm'
  if (length >= 7) return 'ops-tile-value is-fit-md'
  return 'ops-tile-value'
}

export function formatShortDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(new Date(Date.UTC(year, month - 1, date)))
    .replace(',', '')
}
