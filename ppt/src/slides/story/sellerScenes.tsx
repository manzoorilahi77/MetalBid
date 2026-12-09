import { AnimatePresence, motion } from 'framer-motion'
import {
  Check, ClipboardCheck, Camera, Eye, FilePlus2, Gavel, Globe, HardHat, Image as ImageIcon, Layers, Lock, Megaphone,
  MousePointer2, Percent, Scale, Search, ShieldCheck, Timer, UploadCloud, Wallet,
} from 'lucide-react'
import { AnimatedNumber } from '../../components/AnimatedNumber'
import { Avatar, Coin, LotArt } from './art'

const POP = { type: 'spring', stiffness: 300, damping: 17 } as const
const SOFT = { type: 'spring', stiffness: 140, damping: 18 } as const

/* ───────────── 1 · list the lot ───────────── */

export function ListScene() {
  const step: number = 5 // still frame: the finished state of this step
  return (
    <div className="sc sc-row">
      <motion.div className="card form-card" initial={{ opacity: 0, x: -70 }} animate={{ opacity: 1, x: 0 }} transition={SOFT}>
        <div className="form-top">
          <span className="icon-bubble"><FilePlus2 size={36} /></span>
          <i className="skeleton" style={{ width: 200 }} />
        </div>
        <div className="form-row">
          <Layers size={38} />
          <motion.span className="pill" initial={{ scale: 0 }} animate={{ scale: step >= 1 ? 1 : 0 }} transition={POP}>SS 304</motion.span>
        </div>
        <div className="form-row">
          <Scale size={38} />
          <span className="num-big">{step >= 2 ? <AnimatedNumber value={5000} duration={0.9} /> : '0'}</span>
          <small>kg</small>
        </div>
        <div className="form-row">
          <Camera size={38} />
          <div className="photos">
            {[0, 1, 2].map((i) => (
              <motion.span key={i} className="photo" initial={{ scale: 0, rotate: -24 }} animate={step >= 3 ? { scale: 1, rotate: 0 } : { scale: 0 }} transition={{ ...POP, delay: i * 0.12 }}>
                <ImageIcon size={30} />
              </motion.span>
            ))}
          </div>
        </div>
        <motion.div className={`btn-big ${step >= 5 ? 'is-done' : ''}`} animate={step === 4 ? { scale: [1, 0.92, 1] } : { scale: 1 }} transition={{ duration: 0.35 }}>
          {step >= 5 ? <Check size={42} strokeWidth={3} /> : <UploadCloud size={42} />}
        </motion.div>
      </motion.div>

      <div className="stream" aria-hidden>
        {step >= 5 && [0, 1, 2, 3].map((i) => (
          <motion.i key={i} className="fly-dot" initial={{ x: 0, opacity: 0 }} animate={{ x: 250, opacity: [0, 1, 1, 0] }} transition={{ duration: 0.9, delay: i * 0.14, ease: 'easeIn' }} />
        ))}
      </div>

      <div className="lot-slot">
        <div className="ghost" />
        <motion.div className="lot-wrap" initial={{ scale: 0.4, opacity: 0, y: 50 }} animate={step >= 5 ? { scale: 1, opacity: 1, y: 0 } : { scale: 0.4, opacity: 0, y: 50 }} transition={{ ...POP, delay: 0.5 }}>
          <LotArt width={400} />
          <motion.span className="lot-tag" initial={{ scale: 0 }} animate={{ scale: step >= 5 ? 1 : 0 }} transition={{ ...POP, delay: 0.9 }}>LOT-07</motion.span>
        </motion.div>
      </div>
    </div>
  )
}

/* ───────────── 2 · field inspection ───────────── */
const CHECKS = [Scale, Layers, Camera] as const

export function InspectScene() {
  const step: number = 4 // still frame: the finished state of this step
  return (
    <div className="sc sc-row sc-inspect">
      <motion.div className="inspector" initial={{ opacity: 0, x: -60 }} animate={{ opacity: 1, x: 0 }} transition={{ x: SOFT, opacity: { duration: 0.4 } }}>
        <HardHat size={92} strokeWidth={1.8} />
      </motion.div>

      <div className="inspect-lot">
        <LotArt width={470} />
        <motion.span className="magnifier" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1, x: -60, y: -20, rotate: -8 }} transition={SOFT}>
          <Search size={140} strokeWidth={2} />
        </motion.span>
        <motion.span className="verified" initial={{ scale: 0, rotate: -40 }} animate={step >= 4 ? { scale: 1, rotate: 0 } : { scale: 0 }} transition={POP}>
          <ShieldCheck size={96} strokeWidth={2} />
          <i className="verified-ring" />
        </motion.span>
      </div>

      <div className="checklist">
        {CHECKS.map((Icon, i) => (
          <motion.div key={i} className="card check-row" initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SOFT, delay: 0.25 + i * 0.15 }}>
            <Icon size={44} strokeWidth={1.8} />
            <span className="chk-bar"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: step >= i + 1 ? 1 : 0 }} transition={{ duration: 0.7, ease: 'easeOut' }} /></span>
            <motion.span className="chk-ok" initial={{ scale: 0 }} animate={{ scale: step >= i + 1 ? 1 : 0 }} transition={{ ...POP, delay: 0.5 }}><Check size={34} strokeWidth={3.4} /></motion.span>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

/* ───────────── 3 · approve + catalogue ───────────── */
const CARDS = ['LOT-05', 'LOT-06', 'LOT-07'] as const

export function ApproveScene() {
  const step: number = 3 // still frame: the finished state of this step
  return (
    <div className="sc sc-col">
      <motion.div className="manager" initial={{ opacity: 0, y: -40 }} animate={{ opacity: 1, y: 0 }} transition={SOFT}>
        <ClipboardCheck size={64} strokeWidth={1.8} />
      </motion.div>

      <div className="approve-row">
        {CARDS.map((code, i) => {
          const isTarget = i === 2
          return (
            <motion.div
              key={code}
              className={`card approve-card ${step >= 3 ? 'is-listed' : ''}`}
              initial={{ opacity: 0, y: 60 }}
              animate={isTarget && step === 2 ? { opacity: 1, y: [0, 14, 0] } : { opacity: 1, y: 0 }}
              transition={isTarget && step === 2 ? { duration: 0.35 } : { ...SOFT, delay: 0.2 + i * 0.12 }}
            >
              <LotArt width={230} />
              <span className="mono-code">{code}</span>
              {!isTarget && (
                <motion.span className="tick-badge" initial={{ scale: 0 }} animate={{ scale: step >= 1 ? 1 : 0 }} transition={{ ...POP, delay: i * 0.18 }}><Check size={30} strokeWidth={3.4} /></motion.span>
              )}
              {isTarget && (
                <>
                  <motion.span className="stamp" initial={{ scale: 3.4, rotate: -26, opacity: 0 }} animate={step >= 2 ? { scale: 1, rotate: -12, opacity: 1 } : {}} transition={{ type: 'spring', stiffness: 380, damping: 15 }}>
                    <Check size={64} strokeWidth={4} />
                  </motion.span>
                  {step >= 2 && <motion.i className="impact" initial={{ scale: 0.3, opacity: 0.7 }} animate={{ scale: 1.5, opacity: 0 }} transition={{ duration: 0.7 }} />}
                </>
              )}
            </motion.div>
          )
        })}
      </div>

      <motion.div className="cat-chip" initial={{ opacity: 0, scale: 0.6, y: 20 }} animate={step >= 3 ? { opacity: 1, scale: 1, y: 0 } : {}} transition={POP}>
        <Layers size={36} /> Catalogue
      </motion.div>
    </div>
  )
}

/* ───────────── 4 · publish: private → public ───────────── */
const VIEWERS = [
  { x: -560, y: -90, tone: 0 }, { x: -500, y: 120, tone: 2 }, { x: -250, y: -230, tone: 4 },
  { x: 560, y: -110, tone: 1 }, { x: 510, y: 110, tone: 3 }, { x: 250, y: -230, tone: 5 },
] as const

export function PublishScene() {
  const step: number = 4 // still frame: the finished state of this step
  const isPublic = step >= 3
  return (
    <div className="sc sc-col">
      <div className="publish-stage">
        {isPublic && [0, 1, 2].map((i) => (
          <motion.i key={i} className="ripple" initial={{ scale: 0.5, opacity: 0.5 }} animate={{ scale: 2.4, opacity: 0 }} transition={{ duration: 1.8, delay: i * 0.4, ease: 'easeOut' }} />
        ))}

        <motion.div className={`card market-screen ${isPublic ? 'is-public' : ''}`} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={SOFT}>
          <LotArt width={300} />
          <div className="skel-col"><i className="skeleton" style={{ width: 220 }} /><i className="skeleton" style={{ width: 150 }} /></div>
          <AnimatePresence mode="wait">
            <motion.span key={isPublic ? 'pub' : 'priv'} className={`state-badge ${isPublic ? 'is-public' : ''}`} initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0, rotate: 90 }} transition={{ ...POP, duration: 0.3 }}>
              {isPublic ? <Globe size={54} /> : <Lock size={54} />}
            </motion.span>
          </AnimatePresence>
        </motion.div>

        {VIEWERS.map((v, i) => (
          <motion.span key={i} className="viewer" style={{ left: `calc(50% + ${v.x}px)`, top: `calc(50% + ${v.y}px)` }} initial={{ scale: 0, opacity: 0 }} animate={step >= 4 ? { scale: 1, opacity: 1 } : {}} transition={{ ...POP, delay: i * 0.12 }}>
            <Avatar size={84} tone={v.tone} />
            <span className="eye-badge"><Eye size={26} /></span>
          </motion.span>
        ))}

        <motion.span className="viewer-count" initial={{ opacity: 0, y: -20 }} animate={step >= 4 ? { opacity: 1, y: 0 } : {}}>
          <Eye size={40} /> {step >= 4 ? <AnimatedNumber value={128} duration={1.2} /> : 0}
        </motion.span>
      </div>

      <div className="publish-bar">
        <motion.button type="button" tabIndex={-1} className={`btn-publish ${isPublic ? 'is-done' : ''}`} animate={step === 2 ? { scale: [1, 0.92, 1] } : { scale: 1 }} transition={{ duration: 0.3 }}>
          <Megaphone size={44} />
        </motion.button>
        <motion.span className="cursor" initial={{ x: 420, y: 260, opacity: 0 }} animate={step >= 1 ? { x: 36, y: 34, opacity: 1 } : {}} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}>
          <MousePointer2 size={56} fill="#1c1917" />
        </motion.span>
      </div>
    </div>
  )
}

/* ───────────── 5 · bids climb, anti-snipe, hammer ───────────── */
const BIDS = [
  { who: 'R15', side: 'L', price: 105, tone: 1 },
  { who: 'M92', side: 'R', price: 112, tone: 3 },
  { who: 'K07', side: 'L', price: 118, tone: 2 },
  { who: 'R15', side: 'L', price: 124, tone: 1 },
] as const
const RESERVE = 110
const PRICE_MAX = 130

export function BidScene() {
  const step: number = 6 // still frame: the finished state of this step
  const bidIndex = Math.min(step, BIDS.length)
  const latest = bidIndex > 0 ? BIDS[bidIndex - 1] : null
  const price = latest ? latest.price : 100
  const isSold = step >= 6
  const ringTarget = step >= 5 ? 0.5 : 0.1
  return (
    <div className="sc sc-row sc-bid">
      <div className="bidders">
        {[BIDS[0], BIDS[2]].map((b) => (
          <motion.div key={b.who} className="bidder" animate={latest && latest.who === b.who && step <= 4 ? { scale: [1, 1.18, 1] } : { scale: 1 }} transition={{ duration: 0.4 }}>
            <Avatar size={96} tone={b.tone} tag={`#${b.who}`} ring={latest?.who === b.who && step <= 4} />
          </motion.div>
        ))}
      </div>

      <div className="card bid-card">
        <div className="timer-ring">
          <svg viewBox="0 0 160 160" width="190" height="190">
            <circle cx="80" cy="80" r="68" className="ring-bg" />
            <motion.circle cx="80" cy="80" r="68" className="ring-fg" initial={{ pathLength: 1 }} animate={{ pathLength: ringTarget }} transition={{ duration: step >= 5 ? 0.6 : 3.4, ease: step >= 5 ? 'easeOut' : 'linear' }} />
          </svg>
          <Timer size={54} />
          <AnimatePresence>
            {step === 5 && (
              <motion.span className="plus-time" initial={{ scale: 0, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ opacity: 0 }} transition={POP}>+3</motion.span>
            )}
          </AnimatePresence>
        </div>

        <div className={`price ${price >= RESERVE ? 'is-over' : ''} ${isSold ? 'is-sold' : ''}`}>
          <span>₹</span><AnimatedNumber value={price} duration={0.45} />
        </div>

        <div className="reserve-track">
          <motion.i className="reserve-fill" animate={{ width: `${(price / PRICE_MAX) * 100}%` }} transition={{ duration: 0.5, ease: 'easeOut' }} />
          <span className="reserve-mark" style={{ left: `${(RESERVE / PRICE_MAX) * 100}%` }}>
            <Lock size={22} />
          </span>
        </div>

        <AnimatePresence>
          {latest && step <= 4 && (
            <motion.span key={step} className={`bid-chip ${latest.side === 'L' ? 'from-left' : 'from-right'}`} initial={{ opacity: 0, x: latest.side === 'L' ? -220 : 220, scale: 0.6 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, y: -40 }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>
              <Coin size={44} />
            </motion.span>
          )}
        </AnimatePresence>

        {isSold && (
          <>
            <motion.span className="gavel" initial={{ rotate: -70, x: 90, y: -60, opacity: 0 }} animate={{ rotate: [-70, 8, -8, 0], x: 0, y: 0, opacity: 1 }} transition={{ duration: 0.55 }}>
              <Gavel size={110} strokeWidth={1.8} />
            </motion.span>
            <motion.i className="impact impact-green" initial={{ scale: 0.3, opacity: 0.6 }} animate={{ scale: 2.6, opacity: 0 }} transition={{ delay: 0.3, duration: 0.8 }} />
            <motion.span className="stamp stamp-green" initial={{ scale: 3, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: -9, opacity: 1 }} transition={{ type: 'spring', stiffness: 340, damping: 15, delay: 0.3 }}>
              <Check size={64} strokeWidth={4} />
            </motion.span>
          </>
        )}
      </div>

      <div className="bidders">
        <motion.div className="bidder" animate={latest && latest.who === 'M92' && step <= 4 ? { scale: [1, 1.18, 1] } : { scale: 1 }} transition={{ duration: 0.4 }}>
          <Avatar size={96} tone={3} tag="#M92" ring={latest?.who === 'M92' && step <= 4} />
        </motion.div>
      </div>
    </div>
  )
}

/* ───────────── 6 · paid, 10% of the upside to FerroBid ───────────── */
const UPSIDE_BLOCKS = 10

export function PayScene() {
  const step: number = 3 // still frame: the finished state of this step
  const isCut = step >= 3
  return (
    <div className="sc sc-abs">
      <div className="pay-box">
        <motion.span className="payer" initial={{ opacity: 0, x: -50 }} animate={{ opacity: 1, x: 0 }} transition={SOFT}>
          <Avatar size={120} tone={0} />
        </motion.span>
        {step >= 1 && [0, 1, 2].map((i) => (
          <motion.span key={i} className="coin-fly" initial={{ left: 140, top: 110, opacity: 0, scale: 0.5 }} animate={{ left: 230 + i * 34, top: 126, opacity: [0, 1, 0], scale: 1 }} transition={{ duration: 0.7, delay: i * 0.16 }}>
            <Coin size={50} />
          </motion.span>
        ))}

        <motion.div className="money-bar" animate={step >= 4 ? { x: 760, scale: 0.3, opacity: 0 } : { x: 0, scale: 1, opacity: 1 }} transition={{ duration: 0.9, ease: [0.5, 0, 0.75, 0] }}>
          <motion.div className="bar-reserve" initial={{ width: 0 }} animate={{ width: step >= 1 ? 520 : 0 }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} />
          <div className="bar-upside">
            {Array.from({ length: UPSIDE_BLOCKS - 1 }, (_, i) => (
              <motion.i key={i} className="up-block" initial={{ scaleY: 0, opacity: 0 }} animate={{ scaleY: step >= 2 ? 1 : 0, opacity: step >= 2 ? 1 : 0 }} transition={{ delay: step >= 2 ? i * 0.05 : 0, ...POP }} />
            ))}
          </div>
          <span className="bar-label">
            <AnimatedNumber value={step >= 2 ? 120000 : 100000} prefix="₹" duration={0.9} />
          </span>
        </motion.div>

        <motion.i
          className="up-block commission-block"
          initial={{ scaleY: 0, opacity: 0 }}
          animate={isCut ? { scaleY: 1, opacity: 1, y: 250, x: -342, rotate: 16, scale: 1.3 } : { scaleY: step >= 2 ? 1 : 0, opacity: step >= 2 ? 1 : 0, y: 0, x: 0, rotate: 0, scale: 1 }}
          transition={isCut ? { duration: 0.8, ease: [0.5, 0, 0.5, 1] } : { delay: 0.5, ...POP }}
        />

        <motion.div className="fb-slot" initial={{ opacity: 0, y: 30 }} animate={isCut ? { opacity: 1, y: 0 } : {}} transition={SOFT}>
          <img src="./ferrobid-icon.png" alt="FerroBid" />
          <span className="fb-amount"><Percent size={26} strokeWidth={3} /> <AnimatedNumber value={isCut ? 2000 : 0} prefix="₹" duration={0.7} delay={0.5} /></span>
        </motion.div>

        <motion.div className="seller-wallet" animate={{ scale: [1, 1.12, 1] }} transition={{ delay: 0.7, duration: 0.5 }}>
          <Wallet size={130} strokeWidth={1.6} />
          <span className="wallet-amt">{step >= 3 ? <AnimatedNumber value={118000} prefix="₹" duration={1.2} delay={0.7} /> : '₹0'}</span>
        </motion.div>
      </div>
    </div>
  )
}
