import { createFileRoute } from '@tanstack/react-router'
import { VariantB } from '~/components/variants/VariantB'
import { requireDashboard } from '~/server/loaders'
import variantsCss from '~/styles/design-variants.css?url'

export const Route = createFileRoute('/design/b')({
  head: () => ({
    meta: [{ title: 'Cairn — Variant B · Flight deck' }],
    links: [{ rel: 'stylesheet', href: variantsCss }],
  }),
  loader: () => requireDashboard(),
  component: VariantBPage,
})

function VariantBPage() {
  const result = Route.useLoaderData()
  if (result.error !== null || result.data === null) {
    return (
      <div className="world-b">
        <div className="dv-error">Could not load GitHub data: {result.error ?? 'Not signed in'}</div>
      </div>
    )
  }
  return <VariantB data={result.data} />
}
