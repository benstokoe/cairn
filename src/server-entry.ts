import { waitUntil } from 'cloudflare:workers'
import { createServerEntry, createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server'
import { refreshSnapshots, resumePendingRefreshes } from './server/cron'
import { handleProfileCardRequest } from './server/profile-card'
import { runPushChecks } from './server/push-service'
import { runWithRequestScope } from './server/request-scope'
import { runSlackDigests } from './server/slack'
import { handleYearCardRequest } from './server/year-share'

const start = createStartHandler(defaultStreamHandler)

const SLACK_DIGEST_CRON = '0 8 * * *'
const NIGHTLY_REFRESH_CRON = '0 3 * * *'

const entry = createServerEntry({
  async fetch(request) {
    return runWithRequestScope(
      async () => {
        const yearCard = await handleYearCardRequest(request)
        if (yearCard) return yearCard
        const profileCard = await handleProfileCardRequest(request)
        if (profileCard) return profileCard
        return start(request)
      },
      { waitUntil: (promise) => waitUntil(promise) },
    )
  },
})

type ScheduledController = {
  cron?: string
  scheduledTime?: number
}

type ExecutionContext = {
  waitUntil(promise: Promise<unknown>): void
}

export default {
  ...entry,
  async scheduled(
    controller: ScheduledController,
    env: Record<string, unknown> | undefined,
    ctx: ExecutionContext,
  ) {
    if (controller.cron === SLACK_DIGEST_CRON) {
      const runs = await runWithRequestScope(
        () =>
          runSlackDigests(new Date(), {
            baseUrl: typeof env?.CAIRN_PUBLIC_URL === 'string' ? env.CAIRN_PUBLIC_URL : undefined,
          }),
        { waitUntil: (promise) => ctx.waitUntil(promise) },
      )
      console.log(
        `cairn: slack digest cron logins=${runs.length} sent=${runs.filter((run) => run.result.sent).length}`,
      )
      return
    }
    if (controller.cron === NIGHTLY_REFRESH_CRON) {
      const summary = await runWithRequestScope(() => refreshSnapshots(new Date()), {
        waitUntil: (promise) => ctx.waitUntil(promise),
      })
      console.log(
        `cairn: nightly snapshot cron logins=${summary.logins} refreshed=${summary.refreshed} failed=${summary.failed} skipped=${summary.skipped}`,
      )
      return summary
    }
    const summary = await runWithRequestScope(
      async () => {
        const result = await runPushChecks()
        console.log(
          `cairn: push check cron=${controller.cron ?? 'unknown'} configured=${result.configured} logins=${result.logins} sent=${result.sent} failed=${result.results.filter((item) => item.errors.length > 0).length}`,
        )
        const resumed = await resumePendingRefreshes(new Date())
        return { ...result, resumed }
      },
      { waitUntil: (promise) => ctx.waitUntil(promise) },
    )
    return summary
  },
}
