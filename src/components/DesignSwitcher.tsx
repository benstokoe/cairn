import { Link } from '@tanstack/react-router'

const VARIANTS = [
  { id: 'a', to: '/design/a', label: 'A · Chalkboard' },
  { id: 'b', to: '/design/b', label: 'B · Flight deck' },
  { id: 'c', to: '/design/c', label: 'C · Morning paper' },
  { id: 'd', to: '/design/d', label: 'D · Ops console' },
  { id: 'e', to: '/design/e', label: 'E · Bento' },
  { id: 'f', to: '/design/f', label: 'F · Coach' },
] as const

export type VariantId = (typeof VARIANTS)[number]['id']

export function DesignSwitcher({ current }: { current: VariantId }) {
  return (
    <nav className="dv-switch" aria-label="Design variants">
      <span className="dv-switch-label">Variant</span>
      {VARIANTS.map((variant) => (
        <Link
          key={variant.id}
          to={variant.to}
          className={`dv-switch-link${variant.id === current ? ' is-current' : ''}`}
          aria-current={variant.id === current ? 'page' : undefined}
        >
          {variant.label}
        </Link>
      ))}
      <Link to="/" className="dv-switch-back">
        Current site
      </Link>
    </nav>
  )
}
