export function isStreakAtRisk(streak: number, landedWorkToday: number): boolean {
  return streak > 0 && landedWorkToday === 0
}
