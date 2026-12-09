import { AnimatePresence, motion } from 'framer-motion'
import { Check, Gavel } from 'lucide-react'
import { useTimeline, useTyped } from '../../lib/useTimeline'
import { LOTS, formatRate, offerFor, type DemoLot } from './demoData'
import type { ViewProps } from './demoParts'

/** Three steps per card: start typing, press, sealed. Cards 1–3 are bid on in turn. */
const OFFSETS = [350, 750, 950, 1250, 1650, 1850, 2150, 2550, 2750] as const
const QUICK_LOTS = LOTS.slice(0, 4)
const LOTS_BID_ON = 3

type CardPhase = 'idle' | 'typing' | 'pressed' | 'sealed'

const phaseFor = (step: number, index: number): CardPhase => {
  const s = step - index * 3
  if (s <= 0) return 'idle'
  if (s === 1) return 'typing'
  if (s === 2) return 'pressed'
  return 'sealed'
}

interface QuickCardProps {
  lot: DemoLot
  index: number
  phase: CardPhase
}

function QuickCard({ lot, index, phase }: QuickCardProps) {
  const typed = useTyped(offerFor(lot), phase !== 'idle', 90)
  const isSealed = phase === 'sealed'
  return (
    <motion.div
      className={`bx-card bx-qcard ${isSealed ? 'is-sealed' : ''}`}
      initial={{ opacity: 0, y: 26, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: 0.1 + index * 0.09, type: 'spring', stiffness: 200, damping: 20 }}
    >
      <div className="bx-detail-head">
        <div className="bx-chips">
          <strong className="bx-lotid">{lot.id}</strong>
          <span className="bx-chip bx-chip-steel">{lot.metal}</span>
          <span className="bx-chip bx-chip-live"><i /> Live</span>
        </div>
      </div>
      <p className="bx-desc bx-desc-sm">{lot.desc}</p>
      <div className="bx-floor">
        <div>
          <span className="bx-eyebrow">Sealed — floor</span>
          <strong className="bx-floor-rate">{formatRate(lot.rate)}<small>/KG</small></strong>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={isSealed ? 's' : 'n'}
            className={`bx-chip ${isSealed ? 'bx-chip-ok' : 'bx-chip-plain'}`}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 20 }}
          >
            {isSealed ? <><Check size={16} strokeWidth={3} /> Offer sealed</> : 'No offer yet'}
          </motion.span>
        </AnimatePresence>
      </div>
      <div className="bx-qrow">
        <div className={`bx-input ${phase === 'typing' ? 'is-focus' : ''} ${isSealed ? 'is-sealed' : ''}`}>
          <span className={typed || isSealed ? '' : 'bx-ghost'}>{isSealed ? offerFor(lot) : typed || lot.rate}</span>
          {phase === 'typing' && <i className="bx-caret" />}
        </div>
        <motion.button
          type="button"
          tabIndex={-1}
          className={`bx-submit bx-submit-sm ${isSealed ? 'is-sealed' : ''}`}
          animate={{ scale: phase === 'pressed' ? 0.94 : 1 }}
          transition={{ type: 'spring', stiffness: 500, damping: 18 }}
        >
          {isSealed ? <Check size={20} strokeWidth={3} /> : <Gavel size={20} />}
          {isSealed ? 'Sealed' : 'Offer'}
        </motion.button>
      </div>
    </motion.div>
  )
}

export function QuickView(_: ViewProps) {
  const step = useTimeline(OFFSETS)
  const sealedCount = Math.min(LOTS_BID_ON, Math.max(0, Math.floor((step + 0) / 3)))
  const needsBid = QUICK_LOTS.length + 1 - sealedCount

  return (
    <div className="bx-body">
      <div className="bx-tabs-row">
        <div className="bx-seg bx-seg-lg">
          <span className="is-on">All lots <em>5</em></span>
          <span><i className="dot dot-red" /> Needs bid <em>{needsBid}</em></span>
          <span><i className="dot dot-green" /> Leading <em>0</em></span>
          <span><i className="dot dot-amber" /> Closing <em>0</em></span>
        </div>
        <p className="bx-note">Rates are per unit of measure, exclusive of GST &amp; TCS. A bid in a lot’s final 3 minutes extends that lot by 3 minutes.</p>
      </div>
      <div className="bx-qgrid">
        {QUICK_LOTS.map((lot, i) => (
          <QuickCard key={lot.id} lot={lot} index={i} phase={i < LOTS_BID_ON ? phaseFor(step, i) : 'idle'} />
        ))}
      </div>
    </div>
  )
}
