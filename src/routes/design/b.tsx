import { createFileRoute } from '@tanstack/react-router'
import { VariantB } from '~/components/variants/VariantB'
import variantsCss from '~/styles/design-variants.css?url'
import { getDashboard } from '~/server/fns'

export const Route = createFileRoute('/design/b')({
  head: () => ({
    meta: [{ title: 'Cairn — Variant B · Flight deck' }],
    links: [{ rel: 'stylesheet', href: variantsCss }],
  }),
  loader: () => getDashboard(),
  component: VariantBPage,
})

function VariantBPage() {
  const result = Route.useLoaderData()
  if (result.error !== null) {
    return (
      <div className="world-b">
        <div className="dv-error">Could not load GitHub data: {result.error}</div>
      </div>
    )
  }
  return <VariantB data={result.data} />
}
