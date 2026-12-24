import { createFileRoute } from '@tanstack/react-router'
import { VariantD } from '~/components/variants/VariantD'
import { requireDashboard } from '~/server/loaders'
import variantsCss from '~/styles/design-variants.css?url'
import variantsTwoCss from '~/styles/design-variants-2.css?url'

export const Route = createFileRoute('/design/d')({
  head: () => ({
    meta: [{ title: 'Cairn — Variant D · Ops console' }],
    links: [
      { rel: 'stylesheet', href: variantsCss },
      { rel: 'stylesheet', href: variantsTwoCss },
    ],
  }),
  loader: () => requireDashboard(),
  component: VariantDPage,
})

function VariantDPage() {
  const result = Route.useLoaderData()
  if (result.error !== null || result.data === null) {
    return (
      <div className="world-d">
        <div className="dv-error">Could not load GitHub data: {result.error ?? 'Not signed in'}</div>
      </div>
    )
  }
  return <VariantD data={result.data} />
}
