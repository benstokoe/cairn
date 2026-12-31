import { createFileRoute } from '@tanstack/react-router'
import { MilestonesView } from '~/components/ops/Milestones'
import { OpsError, OpsLoading, OpsShell } from '~/components/ops/OpsShell'
import { formatDayLabel, TIME_ZONE_LABEL } from '~/lib/domain'
import { shareMeta } from '~/lib/meta'
import { requireMilestones } from '~/server/guards'
import milestonesCss from '~/styles/milestones.css?url'
import opsCss from '~/styles/ops.css?url'

export const Route = createFileRoute('/milestones')({
  head: () => ({
    meta: shareMeta(
      'Milestones',
      'Pull request counts, landed lines and streak milestones, and how far the next one is.',
      'week.png',
    ),
    links: [
      { rel: 'stylesheet', href: opsCss },
      { rel: 'stylesheet', href: milestonesCss },
    ],
  }),
  loader: () => requireMilestones(),
  pendingMs: 150,
  pendingMinMs: 300,
  pendingComponent: () => <OpsLoading active="milestones" variant="milestones" />,
  component: MilestonesPage,
})

function MilestonesPage() {
  const result = Route.useLoaderData()
  if (result.error !== null || result.data === null) {
    return <OpsError message={result.error ?? 'Not signed in'} active="milestones" />
  }
  const data = result.data
  return (
    <OpsShell active="milestones">
      <header className="ops-head">
        <div className="ops-title-wrap">
          <h1 className="ops-title">Milestones</h1>
          <span className="ops-date">
            {formatDayLabel(data.earliestDay)} – {formatDayLabel(data.today)} · {TIME_ZONE_LABEL}
          </span>
        </div>
      </header>
      <MilestonesView milestones={data} />
    </OpsShell>
  )
}
