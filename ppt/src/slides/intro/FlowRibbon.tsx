import { motion } from 'framer-motion'
import { useCycle } from '../../lib/useTimeline'

const STAGES = ['Seller submits', 'Field inspection', 'Catalogue published', 'Live or sealed bidding', 'Settlement'] as const
const STAGE_MS = 1300

/** One-line pipeline of the whole platform with a token that keeps travelling along it. */
export function FlowRibbon() {
  const active = useCycle(STAGES.length, STAGE_MS, 2200)
  return (
    <div className="ribbon" aria-label="Platform flow">
      {STAGES.map((label, i) => (
        <div key={label} className={`ribbon-stage ${i <= active ? 'on' : ''} ${i === active ? 'now' : ''}`}>
          <span className="ribbon-dot">
            {i === active && <motion.i layoutId="ribbon-token" className="ribbon-token" transition={{ type: 'spring', stiffness: 300, damping: 26 }} />}
          </span>
          <span className="ribbon-label">{label}</span>
        </div>
      ))}
    </div>
  )
}
