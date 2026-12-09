import type { CSSProperties, ReactNode } from 'react'
import { motion } from 'framer-motion'

interface RevealProps {
  children: ReactNode
  /** Seconds to wait after the slide mounts. */
  delay?: number
  from?: 'up' | 'left' | 'right' | 'scale' | 'pop'
  className?: string
  style?: CSSProperties
}

const OFFSETS = {
  up: { y: 28 },
  left: { x: -40 },
  right: { x: 40 },
  scale: { scale: 0.92 },
  pop: { scale: 0.8, y: 20 },
} as const

/** Staggered entrance. Uses transform + opacity only. */
export function Reveal({ children, delay = 0, from = 'up', className, style }: RevealProps) {
  return (
    <motion.div
      className={className}
      style={style}
      initial={{ opacity: 0, ...OFFSETS[from] }}
      animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      transition={
        from === 'pop'
          ? { type: 'spring', stiffness: 220, damping: 16, delay: 0.35 + delay }
          : { duration: 0.6, delay: 0.35 + delay, ease: [0.16, 1, 0.3, 1] }
      }
    >
      {children}
    </motion.div>
  )
}
