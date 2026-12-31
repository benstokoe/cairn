import { createFileRoute } from '@tanstack/react-router'
import { handleGitHubWebhook } from '~/server/github-webhook'

export const Route = createFileRoute('/api/github/webhook')({
  server: {
    handlers: {
      ANY: ({ request }) => handleGitHubWebhook(request),
    },
  },
})
