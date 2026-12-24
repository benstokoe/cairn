import { createFileRoute } from '@tanstack/react-router'
import { VariantC } from '~/components/variants/VariantC'
import { requireDashboard } from '~/server/loaders'
import variantsCss from '~/styles/design-variants.css?url'

export const Route = createFileRoute('/design/c')({
  head: () => ({
    meta: [{ title: 'Cairn — Variant C · Morning paper' }],
    links: [{ rel: 'stylesheet', href: variantsCss }],
  }),
  loader: () => requireDashboard(),
  component: VariantCPage,
})

function VariantCPage() {
  const result = Route.useLoaderData()
  if (result.error !== null || result.data === null) {
    return (
      <div className="world-c">
        <div className="dv-error">Could not load GitHub data: {result.error ?? 'Not signed in'}</div>
      </div>
    )
  }
  return <VariantC data={result.data} />
}
