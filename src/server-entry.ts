import { waitUntil } from 'cloudflare:workers'
import { createServerEntry, createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server'
import { runWithRequestScope } from './server/request-scope'
import { handleYearCardRequest } from './server/year-share'

const start = createStartHandler(defaultStreamHandler)

export default createServerEntry({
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
