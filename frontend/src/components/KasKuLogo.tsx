interface KasKuLogoProps {
  size?: number
  className?: string
  title?: string
}

export function KasKuLogo({
  size = 32,
  className = '',
  title = 'KasKu',
}: KasKuLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      role="img"
      aria-label={title}
      className={`shrink-0 ${className}`}
    >
      <rect width="48" height="48" rx="12" fill="#101921" />
      <rect
        x="4"
        y="4"
        width="40"
        height="40"
        rx="9"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth="1"
      />
      <path d="M14 13v22" stroke="#FFFFFF" strokeWidth="4.4" strokeLinecap="round" />
      <path
        d="M31.5 14L20.5 24L32.5 34.5"
        stroke="#6B9BF5"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M20.5 24L27.5 17.5" stroke="#FFFFFF" strokeWidth="4.4" strokeLinecap="round" />
      <circle cx="35.5" cy="13.5" r="3.2" fill="#229A56" />
    </svg>
  )
}
