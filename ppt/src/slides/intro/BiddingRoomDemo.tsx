import { useEffect, useState, type ComponentType } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, Gavel, Monitor, Sparkles, type LucideIcon } from 'lucide-react'
import { useCountdown } from '../../lib/useTimeline'
import { AUCTION_CODE, START_SECONDS } from './demoData'
import { ClassicView } from './ClassicView'
import { BoardView } from './BoardView'
import { QuickView } from './QuickView'
import type { ViewProps } from './demoParts'

type ViewKey = 'classic' | 'board' | 'quick'

interface ViewDef {
  key: ViewKey
  label: string
  icon: LucideIcon
  Component: ComponentType<ViewProps>
  /** How long this view plays before the demo moves to the next one. */
  ms: number
}

const VIEWS: readonly ViewDef[] = [
  { key: 'classic', label: 'Classic', icon: Gavel, Component: ClassicView, ms: 3000 },
  { key: 'board', label: 'Board', icon: Monitor, Component: BoardView, ms: 3000 },
  { key: 'quick', label: 'Quick', icon: Sparkles, Component: QuickView, ms: 3000 },
]

const nextIndex = (i: number) => (i + 1) % VIEWS.length

/** Self-playing replica of the three FerroBid bidding-room layouts. Click a tab to jump. */
export function BiddingRoomDemo() {
  const [index, setIndex] = useState(0)
  const clock = useCountdown(START_SECONDS)
  const view = VIEWS[index]

  useEffect(() => {
    const id = window.setTimeout(() => setIndex(nextIndex), view.ms)
    return () => window.clearTimeout(id)
  }, [view])

  const View = view.Component

  return (
    <div className="demo-frame" aria-label="Animated preview of the FerroBid bidding room">
      <div className="demo-chrome">
        <span className="demo-dots"><i /><i /><i /></span>
        <span className="demo-url">ferrobid.famysys.com / bidding-room</span>
        <span className="demo-live"><i /> live preview</span>
        <motion.i key={view.key} className="demo-progress" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: view.ms / 1000, ease: 'linear' }} />
      </div>

      <div className="demo-viewport">
        <div className="bx">
          <header className="bx-head">
            <div className="bx-title"><ChevronLeft size={22} /> <span className="bx-ember bx-mono">{AUCTION_CODE}</span> <strong>Bidding room</strong></div>
            <div className="bx-switch" role="tablist">
              {VIEWS.map((v, i) => (
                <button key={v.key} type="button" role="tab" aria-selected={i === index} className={i === index ? 'is-on' : ''} onClick={() => setIndex(i)}>
                  {i === index && <motion.span layoutId="view-pill" className="bx-switch-pill" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />}
                  <v.icon size={18} /> {v.label}
                </button>
              ))}
            </div>
          </header>

          <AnimatePresence mode="wait">
            <motion.div
              key={view.key}
              initial={{ opacity: 0, scale: 0.96, y: 14, filter: 'blur(6px)' }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 1.03, y: -10, filter: 'blur(6px)' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              <View clock={clock} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
