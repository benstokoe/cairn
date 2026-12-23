import { createFileRoute } from '@tanstack/react-router'
import { errorMessage } from '~/server/fns'
import { loadDashboard } from '~/server/dashboard'

export const Route = createFileRoute('/api/today')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const data = await loadDashboard()
          return Response.json({
            generatedAt: data.generatedAt,
            day: data.today,
            landedWork: data.todaySummary.landedWork,
            landedLines: data.todaySummary.landedLines,
            repos: data.todaySummary.repos,
            prs: data.todaySummary.prs,
            streak: data.streak,
            weekSoFar: data.weekSoFar,
          })
        } catch (error) {
          return Response.json({ error: errorMessage(error) }, { status: 500 })
        }
      },
    },
  },
})
