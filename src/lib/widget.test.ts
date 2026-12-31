import { describe, expect, it } from 'vitest'
import { isStreakAtRisk } from './widget'

describe('widget streak risk', () => {
  it('is at risk when a live streak has no landed work yet today', () => {
    expect(isStreakAtRisk(16, 0)).toBe(true)
  })

  it('is safe once landed work has landed today', () => {
    expect(isStreakAtRisk(16, 1)).toBe(false)
  })

  it('is not at risk when there is no streak to lose', () => {
    expect(isStreakAtRisk(0, 0)).toBe(false)
  })
})
