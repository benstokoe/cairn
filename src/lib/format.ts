const numberFormatter = new Intl.NumberFormat('en-GB')

export function formatNumber(value: number): string {
  return numberFormatter.format(value)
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
