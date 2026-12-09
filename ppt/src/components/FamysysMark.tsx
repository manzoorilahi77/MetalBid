import { motion } from 'framer-motion'

interface FamysysMarkProps {
  size?: number
  /** Seconds before the squares start popping in. */
  delay?: number
  /** `light` = off-white tile with navy squares, for dark backgrounds. */
  tone?: 'navy' | 'light'
}

const NAVY = '#14304f'
const NAVY_LIGHT = '#1f4572'
const PAPER = '#f6f4f1'
const NAVY_DEEP = '#152f4e'

/** Famysys checker-square logo mark; the four squares pop in one after another. */
export function FamysysMark({ size = 84, delay = 0, tone = 'navy' }: FamysysMarkProps) {
  const isLight = tone === 'light'
  // light: paper tile with two stepped navy blocks (top-right, bottom-left)
  const squares = isLight
    ? [
        { x: 22, y: 5, w: 21, h: 22, fill: NAVY_DEEP },
        { x: 5, y: 22, w: 21, h: 22, fill: NAVY_DEEP },
      ]
    : [
        { x: 0, y: 0, w: 24, h: 24, fill: NAVY },
        { x: 24, y: 0, w: 24, h: 24, fill: '#ffffff' },
        { x: 0, y: 24, w: 24, h: 24, fill: '#ffffff' },
        { x: 24, y: 24, w: 24, h: 24, fill: NAVY_LIGHT },
      ]
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Famysys">
      <rect width="48" height="48" fill={isLight ? PAPER : NAVY} />
      {squares.map((s, i) => (
        <motion.rect
          key={i}
          x={s.x}
          y={s.y}
          width={s.w}
          height={s.h}
          fill={s.fill}
          style={{ transformOrigin: `${s.x + s.w / 2}px ${s.y + s.h / 2}px` }}
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 16, delay: delay + i * 0.12 }}
        />
      ))}
    </svg>
  )
}
