import { createServerEntry, createStartHandler, defaultStreamHandler } from '@tanstack/react-start/server'
import { handleYearCardRequest } from './server/year-share'

const start = createStartHandler(defaultStreamHandler)

export default createServerEntry({
  async fetch(request) {
    const card = await handleYearCardRequest(request)
    if (card) return card
    return start(request)
  },
})
