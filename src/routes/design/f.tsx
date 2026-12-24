import { createFileRoute } from '@tanstack/react-router'
import { VariantF } from '~/components/variants/VariantF'
import { requireDashboard } from '~/server/loaders'
import variantsCss from '~/styles/design-variants.css?url'
import variantsTwoCss from '~/styles/design-variants-2.css?url'

export const Route = createFileRoute('/design/f')({
  head: () => ({
    meta: [{ title: 'Cairn — Variant F · Coach' }],
    links: [
      { rel: 'stylesheet', href: variantsCss },
      { rel: 'stylesheet', href: variantsTwoCss },
    ],
  }),
  loader: () => requireDashboard(),
  component: VariantFPage,
})

function VariantFPage() {
  const result = Route.useLoaderData()
  if (result.error !== null || result.data === null) {
    return (
      <div className="world-d">
        <div className="dv-error">Could not load GitHub data: {result.error ?? 'Not signed in'}</div>
      </div>
    )
  }
  return <VariantF data={result.data} />
}
