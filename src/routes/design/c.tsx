import { createFileRoute } from '@tanstack/react-router'
import { VariantC } from '~/components/variants/VariantC'
import { getDashboard } from '~/server/fns'
import variantsCss from '~/styles/design-variants.css?url'

export const Route = createFileRoute('/design/c')({
  head: () => ({
    meta: [{ title: 'Cairn — Variant C · Morning paper' }],
    links: [{ rel: 'stylesheet', href: variantsCss }],
  }),
  loader: () => getDashboard(),
  component: VariantCPage,
})

function VariantCPage() {
  const result = Route.useLoaderData()
  if (result.error !== null) {
    return (
      <div className="world-c">
        <div className="dv-error">Could not load GitHub data: {result.error}</div>
      </div>
    )
  }
  return <VariantC data={result.data} />
}
