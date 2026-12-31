import { createFileRoute } from '@tanstack/react-router'
import { FlowView } from '~/components/ops/Flow'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { formatDayLabel, TIME_ZONE_LABEL } from '~/lib/domain'
import { shareMeta } from '~/lib/meta'
import { requireFlow } from '~/server/guards'
import flowCss from '~/styles/flow.css?url'
import opsCss from '~/styles/ops.css?url'

export const Route = createFileRoute('/flow')({
  head: () => ({
    meta: shareMeta(
      'Flow',
      'Merge times, review activity, pull request sizes and open work at a glance.',
      'week.png',
    ),
    links: [
      { rel: 'stylesheet', href: opsCss },
      { rel: 'stylesheet', href: flowCss },
    ],
  }),
  loader: () => requireFlow(),
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="flow" variant="flow" />,
  component: FlowPage,
})

function FlowPage() {
  const result = Route.useLoaderData()
  if (result.error !== null || result.data === null) {
    return <OpsError message={result.error ?? 'Not signed in'} active="flow" />
  }
  const data = result.data
  return (
    <OpsShell active="flow">
      <header className="ops-head">
        <div className="ops-title-wrap">
          <h1 className="ops-title">Flow</h1>
          <span className="ops-date">
            12 weeks to {formatDayLabel(data.today)} · {TIME_ZONE_LABEL}
          </span>
        </div>
      </header>
      <FlowView data={data} />
    </OpsShell>
  )
}
