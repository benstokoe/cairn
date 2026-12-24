import { createFileRoute } from '@tanstack/react-router'
import { VariantA } from '~/components/variants/VariantA'
import { getDashboard } from '~/server/fns'
import variantsCss from '~/styles/design-variants.css?url'

export const Route = createFileRoute('/design/a')({
  head: () => ({
    meta: [{ title: 'Cairn — Variant A · Chalkboard' }],
    links: [{ rel: 'stylesheet', href: variantsCss }],
  }),
  loader: () => getDashboard(),
  component: VariantAPage,
})

function VariantAPage() {
  const result = Route.useLoaderData()
  if (result.error !== null) {
    return (
      <div className="world-a">
        <div className="dv-error">Could not load GitHub data: {result.error}</div>
      </div>
    )
  }
  return <VariantA data={result.data} />
}
