import { AnimatePresence, motion } from 'framer-motion'
import { useTimeline, useTyped } from '../../lib/useTimeline'
import { LOTS, QTY_NOTE, formatRate, offerFor } from './demoData'
import { LotChips, OfferForm, SealedPanel, type ViewProps } from './demoParts'

/** ms after mount: [select LOT-04, start typing, press submit, offer sealed] */
const OFFSETS = [350, 800, 1750, 2150] as const

export function ClassicView({ clock }: ViewProps) {
  const step = useTimeline(OFFSETS)
  const lot = LOTS[step >= 1 ? 3 : 0]
  const isSealed = step >= 4
  const typed = useTyped(offerFor(lot), step >= 2, 110)

  return (
    <div className="bx-body">
      <div className="bx-lotrow">
        {LOTS.map((l, i) => (
          <motion.div
            key={l.id}
            className="bx-lotcard"
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + i * 0.07, type: 'spring', stiffness: 220, damping: 20 }}
          >
            {lot.id === l.id && <motion.span layoutId="classic-sel" className="bx-lotsel" transition={{ type: 'spring', stiffness: 320, damping: 30 }} />}
            <div className="bx-lotcard-top">
              <strong>{l.id}</strong>
              <span className="bx-chip bx-chip-open"><i /> Open</span>
            </div>
            <span className="bx-muted">{l.grade}</span>
            <strong className="bx-start">Start {formatRate(l.rate)}</strong>
            <span className="bx-timer-sm">{clock}</span>
          </motion.div>
        ))}
      </div>

      <div className="bx-split">
        <div className="bx-card bx-detail">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={lot.id}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.28 }}
            >
              <div className="bx-detail-head">
                <LotChips lot={lot} />
                <div className="bx-closes">lot closes <strong>{clock}</strong></div>
              </div>
              <p className="bx-desc">{lot.desc}</p>
              <p className="bx-qty">{QTY_NOTE}</p>
              <div className="bx-info">
                <div><span>Start rate</span><strong>{formatRate(lot.rate)}</strong></div>
                <div><span>Your EMD</span><strong className="bx-ok">Locked ✓</strong></div>
              </div>
            </motion.div>
          </AnimatePresence>
          <OfferForm lot={lot} typed={typed} isTyping={step >= 2 && !isSealed} isPressed={step === 3} isSealed={isSealed} />
        </div>
        <SealedPanel isSealed={isSealed} />
      </div>
    </div>
  )
}
