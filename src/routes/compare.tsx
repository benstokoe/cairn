import { createFileRoute } from '@tanstack/react-router'
import { CompareView } from '~/components/ops/Compare'
import { OpsError, OpsLoading } from '~/components/ops/OpsShell'
import { parseRange } from '~/lib/compare'
import { shareMeta } from '~/lib/meta'
import { requireAllTime } from '~/server/guards'
import compareCss from '~/styles/compare.css?url'
import opsCss from '~/styles/ops.css?url'

export const Route = createFileRoute('/compare')({
  head: () => ({
    meta: shareMeta('Compare', 'Two periods of landed work, side by side, with deltas.', 'week.png'),
    links: [
      { rel: 'stylesheet', href: opsCss },
      { rel: 'stylesheet', href: compareCss },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { a?: string; b?: string } => {
    const result: { a?: string; b?: string } = {}
    if (parseRange(typeof search.a === 'string' ? search.a : undefined)) result.a = search.a as string
    if (parseRange(typeof search.b === 'string' ? search.b : undefined)) result.b = search.b as string
    return result
  },
  loader: () => requireAllTime(),
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="compare" variant="all-time" />,
  component: ComparePage,
})

function ComparePage() {
  const result = Route.useLoaderData()
  const search = Route.useSearch()
  if (result.error !== null || result.data === null) {
    return <OpsError message={result.error ?? 'Not signed in'} active="compare" />
  }
  return <CompareView data={result.data} searchA={search.a} searchB={search.b} />
}
