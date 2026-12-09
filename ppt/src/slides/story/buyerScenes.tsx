import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRightLeft, Check, EyeOff, Factory, Gavel, Hand, Landmark, Lock, LockOpen, QrCode, Star, Trophy, Truck, Undo2, Wallet, type LucideIcon,
} from 'lucide-react'
import { AnimatedNumber } from '../../components/AnimatedNumber'
import { Avatar, Coin, LotArt } from './art'

const POP = { type: 'spring', stiffness: 300, damping: 17 } as const
const SOFT = { type: 'spring', stiffness: 140, damping: 18 } as const

/* ───────────── 1 · discover + shortlist ───────────── */
const TILES = ['./tile_steel.jpg', './tile_copper.jpg', './tile_aluminium.jpg', './tile_pipes.jpg'] as const
const CARD_W = 300
const CARD_GAP = 36
const STARRED_AT = { 1: 2, 3: 4 } as const // card index → step at which it is starred
const CURSOR_AT = [
  { x: 1300, y: 430 },
  { x: 1 * (CARD_W + CARD_GAP) + 150, y: 140 },
  { x: 1 * (CARD_W + CARD_GAP) + 252, y: 44 },
  { x: 3 * (CARD_W + CARD_GAP) + 150, y: 140 },
  { x: 3 * (CARD_W + CARD_GAP) + 252, y: 44 },
  { x: 620, y: 440 },
] as const

export function DiscoverScene() {
  const step: number = 5 // still frame: the finished state of this step
  const starredIds = TILES.map((_, i) => i).filter((i) => i in STARRED_AT && step >= STARRED_AT[i as 1 | 3])
  const hovered = step === 1 || step === 2 ? 1 : step === 3 || step === 4 ? 3 : -1
  return (
    <div className="sc sc-abs sc-mid">
      <div className="disc-box">
        <div className="disc-row">
          {TILES.map((src, i) => {
            const isStarred = starredIds.includes(i)
            return (
              <motion.div
                key={src}
                className={`card lot-card ${isStarred ? 'is-starred' : ''}`}
                initial={{ opacity: 0, y: 70 }}
                animate={{ opacity: 1, y: 0, scale: hovered === i ? 1.06 : 1 }}
                transition={{ ...SOFT, delay: 0.15 + i * 0.12 }}
              >
                <img src={src} alt="" />
                <div className="lot-meta"><i className="skeleton" style={{ width: 120 }} /><i className="skeleton" style={{ width: 70 }} /></div>
                {isStarred ? (
                  <motion.span className="star-btn is-on" initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={POP}><Star size={32} fill="currentColor" /></motion.span>
                ) : (
                  <motion.span layoutId={`star-${i}`} className="star-btn"><Star size={32} /></motion.span>
                )}
              </motion.div>
            )
          })}
        </div>

        <div className="tray">
          <Star size={44} />
          <div className="tray-slots">
            {starredIds.map((i) => (
              <motion.span key={i} layoutId={`star-${i}`} className="star-btn is-on tray-star" transition={{ type: 'spring', stiffness: 160, damping: 16 }}>
                <Star size={32} fill="currentColor" />
              </motion.span>
            ))}
          </div>
          <span className="tray-count">{starredIds.length}</span>
        </div>

        <motion.span className="cursor" initial={{ opacity: 0, ...CURSOR_AT[0] }} animate={{ opacity: 1, ...CURSOR_AT[Math.min(step, CURSOR_AT.length - 1)] }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>
          <CursorIcon />
        </motion.span>
      </div>
    </div>
  )
}

function CursorIcon() {
  return (
    <svg width="54" height="54" viewBox="0 0 24 24" aria-hidden>
      <path d="M4 3l16 7-7 2.4L10.5 20z" fill="#1c1917" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

/* ───────────── 2 · fund the wallet ───────────── */
const METHODS: readonly { icon: LucideIcon; label: string }[] = [
  { icon: QrCode, label: 'UPI' },
  { icon: Landmark, label: 'NetBanking' },
  { icon: ArrowRightLeft, label: 'RTGS' },
]
const BALANCES = [0, 50000, 100000, 200000] as const
const FILLS = [0, 26, 52, 100] as const
const PILL_TOP = [40, 170, 300] as const

export function FundScene() {
  const step: number = 3 // still frame: the finished state of this step
  const active = Math.min(step, 3) - 1
  return (
    <div className="sc sc-abs sc-mid">
      <div className="fund-box">
        {METHODS.map((m, i) => (
          <motion.div key={m.label} className={`card method ${active === i ? 'is-active' : ''} ${i < active ? 'is-used' : ''}`} style={{ top: PILL_TOP[i] }} initial={{ opacity: 0, x: -60 }} animate={{ opacity: 1, x: active === i ? 14 : 0 }} transition={{ ...SOFT, delay: 0.2 + i * 0.12 }}>
            <m.icon size={54} strokeWidth={1.8} />
            <span>{m.label}</span>
            {i < active && <span className="tick-badge small"><Check size={24} strokeWidth={3.4} /></span>}
          </motion.div>
        ))}

        {step >= 1 && step <= 3 && [0, 1, 2, 3].map((i) => (
          <motion.span key={`${step}-${i}`} className="coin-run" style={{ top: PILL_TOP[step - 1] + 40 }} initial={{ left: 400, opacity: 0, scale: 0.5 }} animate={{ left: 900, opacity: [0, 1, 1, 0], scale: 1, y: [0, -50, 165 - PILL_TOP[step - 1]] }} transition={{ duration: 1, delay: i * 0.17, ease: 'easeInOut' }}>
            <Coin size={54} />
          </motion.span>
        ))}

        <motion.div className="jar" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...SOFT, delay: 0.3 }}>
          <motion.i className="jar-fill" animate={{ height: `${FILLS[Math.min(step, 3)]}%` }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }} />
          <Wallet size={150} strokeWidth={1.5} className="jar-icon" />
        </motion.div>
        <motion.span className="balance" animate={step >= 3 ? { scale: [1, 1.12, 1] } : { scale: 1 }} transition={{ delay: 0.8, duration: 0.5 }}>
          <AnimatedNumber value={BALANCES[Math.min(step, 3)]} prefix="₹" duration={0.9} />
        </motion.span>
      </div>
    </div>
  )
}

/* ───────────── 3 · lock EMD per lot ───────────── */
const EMD_LEFT = 600
const EMD_STEP = 290
const WALLET_VALUES = [200000, 185000, 170000, 155000] as const

export function EmdScene() {
  const step: number = 4 // still frame: the finished state of this step
  const flying = step >= 1 && step <= 3 ? step - 1 : -1
  const endX = EMD_LEFT + Math.max(flying, 0) * EMD_STEP + 125 - 27
  return (
    <div className="sc sc-abs">
      <div className="emd-box">
        <motion.div className="emd-wallet" initial={{ opacity: 0, x: -60 }} animate={{ opacity: 1, x: 0 }} transition={SOFT}>
          <Wallet size={190} strokeWidth={1.5} />
          <span className="balance"><AnimatedNumber value={WALLET_VALUES[Math.min(step, 3)]} prefix="₹" duration={0.7} /></span>
        </motion.div>

        {TILES.slice(0, 3).map((src, i) => {
          const locked = step >= i + 2
          return (
            <motion.div key={src} className={`card lot-card emd-card ${locked ? 'is-locked' : ''}`} style={{ left: EMD_LEFT + i * EMD_STEP }} initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SOFT, delay: 0.2 + i * 0.12 }}>
              <img src={src} alt="" />
              <div className="lot-meta"><i className="skeleton" style={{ width: 110 }} /></div>
              <AnimatePresence mode="wait">
                <motion.span key={locked ? 'on' : 'off'} className={`lock-badge ${locked ? 'is-on' : ''}`} initial={{ scale: 0, rotate: locked ? -60 : 0 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ ...POP, duration: 0.25 }}>
                  {locked ? <Lock size={44} /> : <LockOpen size={44} />}
                </motion.span>
              </AnimatePresence>
            </motion.div>
          )
        })}

        {flying >= 0 && (
          <motion.span key={flying} className="coin-run emd-coin" initial={{ left: 250, top: 190, opacity: 0, scale: 0.5 }} animate={{ left: [250, (250 + endX) / 2, endX], top: [190, 20, 76], opacity: [0, 1, 1, 0], scale: [0.6, 1.3, 1] }} transition={{ duration: 0.95, ease: 'easeInOut' }}>
            <Coin size={54} />
          </motion.span>
        )}
      </div>
    </div>
  )
}

/* ───────────── 4 · bid live, or seal an offer ───────────── */
const LIVE_PRICES = [100, 105, 112, 118] as const

export function BidScene() {
  const step: number = 8 // still frame: the finished state of this step
  const livePrice = LIVE_PRICES[Math.min(step, 3)]
  const youBid = step >= 3 && step < 4
  return (
    <div className="sc sc-row sc-bidchoice">
      <motion.div className="card mode-card" animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5 }}>
        <span className="mode-chip is-live"><i /> LIVE</span>
        <div className="live-price"><span>₹</span><AnimatedNumber value={livePrice} duration={0.4} /></div>
        <div className="live-row">
          <motion.span animate={step === 1 ? { scale: [1, 1.2, 1] } : { scale: 1 }}><Avatar size={88} tone={1} tag="#R15" /></motion.span>
          <motion.span animate={step === 2 ? { scale: [1, 1.2, 1] } : { scale: 1 }}><Avatar size={88} tone={3} tag="#M92" /></motion.span>
          <motion.span className="you" animate={youBid ? { scale: [1, 1.22, 1], y: [0, -26, 0] } : { scale: 1 }} transition={{ duration: 0.6 }}>
            <Avatar size={88} tone={0} ring={step >= 3} />
            <AnimatePresence>
              {step >= 3 && <motion.span className="hand" initial={{ scale: 0, y: 20 }} animate={{ scale: 1, y: 0 }} transition={POP}><Hand size={34} /></motion.span>}
            </AnimatePresence>
          </motion.span>
        </div>
        <i className="ladder">{[0, 1, 2, 3].map((i) => <motion.b key={i} initial={{ scaleX: 0 }} animate={{ scaleX: step >= i ? 1 : 0 }} transition={{ duration: 0.4 }} />)}</i>
      </motion.div>

      <motion.div className="card mode-card" animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5 }}>
        <span className="mode-chip is-sealed"><Lock size={26} /> SEALED</span>
        <div className="envelope">
          <motion.div className="env-paper" initial={{ y: -200, opacity: 0 }} animate={step >= 7 ? { y: 90, opacity: 0 } : step >= 5 ? { y: step >= 6 ? 34 : -34, opacity: 1 } : { y: -200, opacity: 0 }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>
            <span>₹ {step >= 5 ? <AnimatedNumber value={95} duration={0.4} /> : 0}</span>
          </motion.div>
          <div className="env-front" />
          <motion.div className="env-flap" initial={{ scaleY: -1 }} animate={{ scaleY: step >= 7 ? 1 : -1 }} transition={{ duration: 0.5, ease: 'easeInOut' }} />
          <motion.span className="env-seal" initial={{ scale: 0 }} animate={{ scale: step >= 7 ? 1 : 0 }} transition={{ ...POP, delay: 0.35 }}><Lock size={42} /></motion.span>
        </div>
        <div className="blind-row">
          {[2, 4].map((t, i) => (
            <motion.span key={t} className="blind" initial={{ opacity: 0, y: 20 }} animate={step >= 8 ? { opacity: 1, y: 0, x: [0, -8, 8, -4, 0] } : {}} transition={{ delay: i * 0.18, duration: 0.5 }}>
              <Avatar size={72} tone={t} />
              <span className="eye-badge no"><EyeOff size={24} /></span>
            </motion.span>
          ))}
        </div>
      </motion.div>
    </div>
  )
}

/* ───────────── 5 · win, pay the seller, lift the lot ───────────── */

export function CollectScene() {
  const step: number = 4 // still frame: the finished state of this step
  return (
    <div className="sc sc-abs">
      <div className="col-box">
        <motion.div className="winner" initial={{ opacity: 0, x: -50 }} animate={{ opacity: 1, x: 0 }} transition={SOFT}>
          <Avatar size={130} tone={0} ring={step >= 1} />
          <motion.span className="trophy" initial={{ scale: 0, rotate: -40 }} animate={step >= 1 ? { scale: 1, rotate: 0 } : {}} transition={POP}><Trophy size={52} /></motion.span>
          {step >= 1 && <motion.i className="impact impact-green" initial={{ scale: 0.4, opacity: 0.6 }} animate={{ scale: 2.4, opacity: 0 }} transition={{ duration: 0.8 }} />}
          {step >= 1 && (
            <motion.span className="gavel-mini" initial={{ rotate: -70, opacity: 0 }} animate={{ rotate: [-70, 6, 0], opacity: 1 }} transition={{ duration: 0.5 }}><Gavel size={70} /></motion.span>
          )}
        </motion.div>

        {step >= 2 && [0, 1, 2, 3].map((i) => (
          <motion.span key={i} className="coin-run" style={{ top: 66 }} initial={{ left: 230, opacity: 0, scale: 0.6 }} animate={{ left: 800, opacity: [0, 1, 1, 0], scale: 1, y: [0, -34, 0] }} transition={{ duration: 1.1, delay: i * 0.16, ease: 'easeInOut' }}>
            <Coin size={50} />
          </motion.span>
        ))}

        <motion.div className="seller-node" initial={{ opacity: 0, x: 50 }} animate={{ opacity: 1, x: 0 }} transition={SOFT}>
          <Factory size={110} strokeWidth={1.6} />
          <motion.span className="tick-badge" initial={{ scale: 0 }} animate={{ scale: step >= 3 ? 1 : 0 }} transition={POP}><Check size={30} strokeWidth={3.4} /></motion.span>
        </motion.div>

        <AnimatePresence>
          {step >= 4 && (
            <motion.div className="refund" initial={{ opacity: 0, y: 30, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={SOFT}>
              <LockOpen size={64} />
              <motion.span animate={{ x: [0, -10, 0] }} transition={{ duration: 1 }}><Undo2 size={54} /></motion.span>
              <Wallet size={84} strokeWidth={1.6} />
              <span className="refund-amt">+<AnimatedNumber value={15000} prefix="₹" duration={1} /></span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="road" />
        <motion.div className="truck" initial={{ x: -420 }} animate={step >= 5 ? { x: 1700 } : step >= 3 ? { x: 560 } : { x: -420 }} transition={step >= 5 ? { duration: 1.3, ease: [0.6, 0, 0.9, 0.5] } : { duration: 1, ease: [0.16, 1, 0.3, 1] }}>
          <motion.span className="crate" initial={{ y: -150, opacity: 0 }} animate={step >= 4 ? { y: 0, opacity: 1 } : {}} transition={{ type: 'spring', stiffness: 220, damping: 13 }}>
            <LotArt width={150} />
          </motion.span>
          <Truck size={230} strokeWidth={1.4} />
          {step >= 5 && [0, 1, 2].map((i) => <motion.i key={i} className="speed-line" style={{ top: 40 + i * 40 }} initial={{ opacity: 0, x: 0 }} animate={{ opacity: [0, 0.8, 0], x: -120 }} transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.12 }} />)}
        </motion.div>
      </div>
    </div>
  )
}
