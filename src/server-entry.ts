import { waitUntil } from 'cloudflare:workers'
import { createServerEntry, createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server'
import { refreshSnapshot } from './server/cron'
import { runWithRequestScope } from './server/request-scope'
import { handleYearCardRequest } from './server/year-share'

const start = createStartHandler(defaultStreamHandler)

type ScheduledContext = {
  waitUntil(promise: Promise<unknown>): void
}

const app = createServerEntry({
  async fetch(request) {
    return runWithRequestScope(
      async () => {
        const card = await handleYearCardRequest(request)
        if (card) return card
        return start(request)
      },
      { waitUntil: (promise) => waitUntil(promise) },
    )
  },
})

export default {
  fetch: app.fetch,
  async scheduled(_controller: unknown, ctx: ScheduledContext) {
    await runWithRequestScope(() => refreshSnapshot(), {
      waitUntil: (promise) => ctx.waitUntil(promise),
    })
  },
}
