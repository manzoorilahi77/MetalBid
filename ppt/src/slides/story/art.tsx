import { User } from 'lucide-react'

interface LotArtProps {
  width?: number
}

const BAR_ROWS = [
  { y: 112, xs: [24, 74, 124, 174] },
  { y: 84, xs: [49, 99, 149] },
  { y: 56, xs: [74, 124] },
  { y: 28, xs: [99] },
] as const

/** A pallet of stacked steel bars, drawn in SVG so it scales cleanly at any size. */
export function LotArt({ width = 240 }: LotArtProps) {
  return (
    <svg viewBox="0 0 240 170" width={width} role="img" aria-label="Metal lot" className="lot-art">
      <defs>
        <linearGradient id="lot-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d3deea" />
          <stop offset="1" stopColor="#6b83a2" />
        </linearGradient>
        <linearGradient id="lot-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9a06b" />
          <stop offset="1" stopColor="#a47a49" />
        </linearGradient>
      </defs>
      <ellipse cx="120" cy="160" rx="110" ry="8" fill="rgb(28 25 23 / .12)" />
      <rect x="12" y="140" width="216" height="12" rx="3" fill="url(#lot-wood)" />
      <rect x="22" y="152" width="30" height="8" rx="2" fill="#a47a49" />
      <rect x="105" y="152" width="30" height="8" rx="2" fill="#a47a49" />
      <rect x="188" y="152" width="30" height="8" rx="2" fill="#a47a49" />
      {BAR_ROWS.flatMap((row) =>
        row.xs.map((x) => (
          <g key={`${row.y}-${x}`}>
            <rect x={x} y={row.y} width="44" height="26" rx="6" fill="url(#lot-steel)" stroke="#5a7090" strokeWidth="1" />
            <rect x={x + 5} y={row.y + 4} width="34" height="4" rx="2" fill="#fff" opacity=".55" />
          </g>
        )),
      )}
    </svg>
  )
}

const AVATAR_TONES = ['#2b4c7e', '#e4572e', '#1e7f4f', '#7a5aa6', '#b45309', '#0f766e'] as const

interface AvatarProps {
  size?: number
  tone?: number
  /** Masked bidder tag, e.g. "#R15". */
  tag?: string
  ring?: boolean
}

/** Faceless buyer avatar with an optional masked-bidder tag. */
export function Avatar({ size = 84, tone = 0, tag, ring = false }: AvatarProps) {
  return (
    <span className={`avatar ${ring ? 'is-ring' : ''}`} style={{ width: size, height: size, background: AVATAR_TONES[tone % AVATAR_TONES.length] }}>
      <User size={size * 0.5} strokeWidth={2} />
      {tag && <em className="avatar-tag">{tag}</em>}
    </span>
  )
}

/** Gold rupee coin. */
export function Coin({ size = 52 }: { size?: number }) {
  return <span className="coin" style={{ width: size, height: size, fontSize: size * 0.5 }}>₹</span>
}
