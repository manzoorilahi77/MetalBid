import { AnimatePresence, motion } from 'framer-motion'
import { Check, Gavel, Lock } from 'lucide-react'
import { offerFor, type DemoLot } from './demoData'

export interface ViewProps {
  clock: string
}

export function LotChips({ lot }: { lot: DemoLot }) {
  return (
    <div className="bx-chips">
      <strong className="bx-lotid">{lot.id}</strong>
      <span className="bx-chip bx-chip-steel">{lot.metal}</span>
      <span className="bx-chip">{lot.grade}</span>
      <span className="bx-chip bx-chip-live"><i /> Live</span>
    </div>
  )
}

interface OfferFormProps {
  lot: DemoLot
  typed: string
  isTyping: boolean
  isPressed: boolean
  isSealed: boolean
}

/** Offer input + submit button, driven entirely by the parent's timeline. */
export function OfferForm({ lot, typed, isTyping, isPressed, isSealed }: OfferFormProps) {
  const hasTyped = typed.length > 0
  return (
    <div className="bx-offer">
      <label className="bx-label">Your offer (₹/KG) — minimum ₹{lot.rate}</label>
      <div className={`bx-input ${isTyping ? 'is-focus' : ''} ${isSealed ? 'is-sealed' : ''}`}>
        <span className={hasTyped || isSealed ? '' : 'bx-ghost'}>{isSealed ? offerFor(lot) : hasTyped ? typed : lot.rate}</span>
        {isTyping && <i className="bx-caret" />}
        {isSealed && <Lock size={18} />}
      </div>
      <motion.button
        type="button"
        tabIndex={-1}
        className={`bx-submit ${isSealed ? 'is-sealed' : ''}`}
        animate={{ scale: isPressed ? 0.96 : 1 }}
        transition={{ type: 'spring', stiffness: 500, damping: 18 }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={isSealed ? 'sealed' : 'idle'}
            className="bx-submit-label"
            initial={{ y: 14, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -14, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {isSealed ? <Check size={22} strokeWidth={3} /> : <Gavel size={22} />}
            {isSealed ? 'Offer sealed' : 'Submit offer'}
          </motion.span>
        </AnimatePresence>
        {isPressed && (
          <motion.i className="bx-ripple" initial={{ scale: 0, opacity: 0.55 }} animate={{ scale: 5, opacity: 0 }} transition={{ duration: 0.6 }} />
        )}
      </motion.button>
    </div>
  )
}

/** Right-hand "sealed tender" panel; rings pulse out when the offer lands. */
export function SealedPanel({ isSealed }: { isSealed: boolean }) {
  return (
    <div className={`bx-sealed ${isSealed ? 'is-sealed' : ''}`}>
      <div className="bx-lock">
        {isSealed &&
          [0, 1, 2].map((i) => (
            <motion.i
              key={i}
              className="bx-ring"
              initial={{ scale: 0.6, opacity: 0.6 }}
              animate={{ scale: 1.9, opacity: 0 }}
              transition={{ duration: 1.6, delay: i * 0.45, repeat: Infinity }}
            />
          ))}
        <motion.span animate={isSealed ? { rotate: [0, -12, 10, 0], scale: [1, 1.2, 1] } : { rotate: 0 }} transition={{ duration: 0.6 }}>
          <Lock size={30} />
        </motion.span>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={isSealed ? 'a' : 'b'}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25 }}
        >
          {isSealed
            ? 'Your offer is sealed. Bidders stay masked; offers open when this catalogue closes.'
            : 'Sealed tender — no visible bid ladder. Offers are opened when this catalogue closes.'}
        </motion.p>
      </AnimatePresence>
    </div>
  )
}
