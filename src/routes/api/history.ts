import { createFileRoute } from '@tanstack/react-router'
import { errorMessage } from '~/server/fns'
import { loadDashboard } from '~/server/dashboard'

export const Route = createFileRoute('/api/history')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const data = await loadDashboard()
          return Response.json({
            generatedAt: data.generatedAt,
            today: data.today,
            gridStart: data.gridStart,
            days: data.days,
            weeks: data.weeks,
            repoTotals: data.repoTotals,
            overall: data.overall,
            streak: data.streak,
          })
        } catch (error) {
          return Response.json({ error: errorMessage(error) }, { status: 500 })
        }
      },
    },
  },
})
