import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_SUBREQUEST_BUDGET,
  remainingSubrequests,
  reserveSubrequest,
  runWithRequestScope,
  subrequestCount,
} from './request-scope'

afterEach(() => {
  delete process.env.CAIRN_SUBREQUEST_BUDGET
})

describe('request subrequest budget', () => {
  it('allows reservations without a request scope', () => {
    expect(reserveSubrequest()).toBe(true)
    expect(remainingSubrequests()).toBe(Number.POSITIVE_INFINITY)
    expect(subrequestCount()).toBe(0)
  })

  it('enforces the budget and isolates each request scope', async () => {
    const first = await runWithRequestScope(
      async () => {
        expect(remainingSubrequests()).toBe(2)
        expect(reserveSubrequest()).toBe(true)
        expect(reserveSubrequest()).toBe(true)
        expect(reserveSubrequest()).toBe(false)
        return { used: subrequestCount(), remaining: remainingSubrequests() }
      },
      { subrequestLimit: 2 },
    )
    expect(first).toEqual({ used: 2, remaining: 0 })

    const second = await runWithRequestScope(
      async () => {
        expect(subrequestCount()).toBe(0)
        expect(remainingSubrequests()).toBe(3)
        reserveSubrequest()
        return subrequestCount()
      },
      { subrequestLimit: 3 },
    )
    expect(second).toBe(1)
  })

  it('defaults to 44 subrequests and accepts a positive env override', async () => {
    expect(DEFAULT_SUBREQUEST_BUDGET).toBe(44)
    expect(await runWithRequestScope(() => remainingSubrequests())).toBe(44)

    process.env.CAIRN_SUBREQUEST_BUDGET = '7'
    expect(await runWithRequestScope(() => remainingSubrequests())).toBe(7)

    process.env.CAIRN_SUBREQUEST_BUDGET = 'nope'
    expect(await runWithRequestScope(() => remainingSubrequests())).toBe(44)
  })
})
