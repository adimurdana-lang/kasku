export type MascotMood = 'happy' | 'calm' | 'thinking' | 'alert'

interface KasKuMascotProps {
  mood?: MascotMood
  size?: number
  className?: string
  title?: string
}

export function KasKuMascot({
  mood = 'calm',
  size = 36,
  className = '',
  title = 'Koko',
}: KasKuMascotProps) {
  const accent =
    mood === 'alert'
      ? '#DF4346'
      : mood === 'happy'
      ? '#229A56'
      : mood === 'thinking'
      ? '#3A67C0'
      : '#3A67C0'

  const mouthPath =
    mood === 'happy'
      ? 'M 18 28 Q 24 33 30 28'
      : mood === 'alert'
      ? 'M 19 31 Q 24 27 29 31'
      : mood === 'thinking'
      ? 'M 19 29 L 29 28'
      : 'M 19 29 Q 24 32 29 29'

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={title}
      className={`kasku-mascot-bob shrink-0 ${className}`}
    >
      {/* Rounded wallet-coin body */}
      <rect x="6" y="10" width="36" height="30" rx="13" fill={accent} />
      {/* Subtle sheen */}
      <path d="M 14 15 Q 24 12 34 15" fill="none" stroke="rgba(255,255,255,0.34)" strokeWidth="2.2" strokeLinecap="round" />
      {/* Little top antenna / coin sprout */}
      <line x1="24" y1="10" x2="24" y2="5.5" stroke="#101921" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="24" cy="4.5" r="2.6" fill="#FBBF24" stroke="#101921" strokeWidth="1.2" />
      {/* Dark face visor */}
      <rect x="11" y="18" width="26" height="17" rx="8.5" fill="#101921" />
      {/* Expressive eyes with gentle blink */}
      <g className="kasku-mascot-blink" style={{ transformOrigin: '24px 24px' }}>
        {mood === 'happy' ? (
          <>
            <path d="M 16.5 24 Q 18.8 21.2 21 24" fill="none" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M 27 24 Q 29.2 21.2 31.5 24" fill="none" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx={mood === 'thinking' ? 19.5 : 18.5} cy={mood === 'thinking' ? 23.2 : 24} r="2.2" fill="#FFFFFF" />
            <circle cx={mood === 'thinking' ? 30.5 : 29.5} cy={mood === 'thinking' ? 23.2 : 24} r="2.2" fill="#FFFFFF" />
          </>
        )}
      </g>
      {/* Mouth */}
      <path
        d={mouthPath}
        fill="none"
        stroke={mood === 'alert' ? '#FDA4AF' : mood === 'happy' ? '#86EFAC' : '#93C5FD'}
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Tiny cheeks */}
      <circle cx="15.2" cy="27.8" r="1.4" fill="rgba(255,255,255,0.22)" />
      <circle cx="32.8" cy="27.8" r="1.4" fill="rgba(255,255,255,0.22)" />
    </svg>
  )
}
