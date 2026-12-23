export function CairnMark({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="brand-mark"
    >
      <ellipse cx="12" cy="19" rx="8.6" ry="3.1" fill="currentColor" opacity="0.9" />
      <ellipse cx="12" cy="13.1" rx="6.1" ry="2.7" fill="currentColor" opacity="0.68" />
      <ellipse cx="12" cy="7.9" rx="3.9" ry="2.2" fill="currentColor" opacity="0.46" />
    </svg>
  )
}
