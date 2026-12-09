import { AnimatePresence, motion } from 'framer-motion'
import { LayoutList } from 'lucide-react'
import { AnimatedNumber } from '../../components/AnimatedNumber'
import { useTimeline, useTyped } from '../../lib/useTimeline'
import { AUCTION_CODE, LOTS, formatRate, offerFor } from './demoData'
import { LotChips, OfferForm, SealedPanel, type ViewProps } from './demoParts'

/** ms after mount: [LOT-02, LOT-03, LOT-04, start typing, press, sealed] */
const OFFSETS = [350, 700, 1050, 1450, 2150, 2450] as const

export function BoardView({ clock }: ViewProps) {
  const step = useTimeline(OFFSETS)
  const lot = LOTS[Math.min(step, 3)]
  const isSealed = step >= 6
  const typed = useTyped(offerFor(lot), step >= 4, 110)

  return (
    <div className="bx-body bx-board">
      <motion.div className="bx-card bx-market" initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.45 }}>
        <div className="bx-market-head"><LayoutList size={20} /> Market — <span className="bx-ember">{AUCTION_CODE}</span></div>
        <div className="bx-seg">
          <span>All (5)</span>
          <span className="is-on">Shortlist (5)</span>
        </div>
        {LOTS.map((l, i) => (
          <motion.div
            key={l.id}
            className="bx-row"
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.15 + i * 0.07 }}
          >
            {lot.id === l.id && <motion.span layoutId="board-sel" className="bx-rowsel" transition={{ type: 'spring', stiffness: 340, damping: 30 }} />}
            <div className="bx-row-main">
              <strong>{l.id}</strong>
              <span className="bx-muted bx-mono">{clock}</span>
              <span className="bx-row-start">Start {formatRate(l.rate)}</span>
              <span className="bx-chip bx-chip-open"><i /> Open</span>
            </div>
            <span className="bx-muted bx-row-grade">{l.grade}</span>
          </motion.div>
        ))}
      </motion.div>

      <motion.div className="bx-card bx-center" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}>
        <div className="bx-detail-head">
          <LotChips lot={lot} />
          <span className="bx-timer">{clock}</span>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={lot.id} className="bx-desc" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            {lot.desc}
          </motion.p>
        </AnimatePresence>
        <div className="bx-bigrate">
          Start ₹<AnimatedNumber value={lot.rate} duration={0.5} /><small>/KG</small>
        </div>
        <OfferForm lot={lot} typed={typed} isTyping={step >= 4 && !isSealed} isPressed={step === 5} isSealed={isSealed} />
      </motion.div>

      <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.45, delay: 0.15 }}>
        <SealedPanel isSealed={isSealed} />
      </motion.div>
    </div>
  )
}
