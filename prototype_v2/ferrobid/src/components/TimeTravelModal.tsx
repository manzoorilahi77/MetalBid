/* ---------------------------------------------------------------------------
   QA-only time travel: lets a tester jump the app's clock forward or back so
   countdowns, anti-snipe, bot bidding and auto-closing can be exercised
   without waiting real time out. Drives engineSlice's `clockOffset` only —
   see the note there for what it does and does not touch.
--------------------------------------------------------------------------- */
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Clock, RotateCcw } from 'lucide-react'
import { useStore } from '../store/store'
import { useNow } from '../lib/useTick'
import { Button, Modal } from './ui'

const HOUR = 3600_000
const DAY = 24 * HOUR

/** yyyy-MM-ddThh:mm — the format <input type="datetime-local"> reads/writes,
 *  built from local time components so the picker shows what the clock shows. */
function toLocalInputValue(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function TimeTravelModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const now = useNow()
  const clockOffset = useStore((s) => s.clockOffset)
  const setClockOffset = useStore((s) => s.setClockOffset)
  const [draft, setDraft] = useState(() => toLocalInputValue(now))

  const jumpBy = (deltaMs: number) => setClockOffset(clockOffset + deltaMs)
  const jumpTo = () => {
    const target = new Date(draft).getTime()
    if (Number.isNaN(target)) return
    setClockOffset(target - Date.now())
  }

  return (
    <Modal open={open} onClose={onClose} title="Time travel">
      <div className="space-y-5">
        <div>
          <div className="text-xs font-semibold text-ink-faint uppercase tracking-wider mb-1">App clock right now</div>
          <div className="text-lg font-bold num">{new Date(now).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'medium' })}</div>
          {clockOffset !== 0 && (
            <div className="text-xs text-ember-strong font-semibold mt-0.5">
              {clockOffset > 0 ? '+' : ''}{(clockOffset / HOUR).toFixed(1)}h from real time
            </div>
          )}
        </div>

        <div>
          <div className="text-xs font-semibold text-ink-faint uppercase tracking-wider mb-1.5">Jump to a date &amp; time</div>
          <div className="flex gap-2">
            <input type="datetime-local" value={draft} onChange={(e) => setDraft(e.target.value)}
              className="flex-1 h-10 px-3 rounded-xl bg-surface-2 border border-line text-sm focus:outline-2 focus:outline-ember/50" />
            <Button size="md" onClick={jumpTo}>Go</Button>
          </div>
          <p className="text-xs text-ink-faint mt-1.5">
            Countdowns, anti-snipe, bot bidding and auto-closing all run off this clock — the real clock keeps ticking forward from whatever you set here.
          </p>
        </div>

        <div>
          <div className="text-xs font-semibold text-ink-faint uppercase tracking-wider mb-1.5">Quick jump</div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => jumpBy(-HOUR)}>&minus;1 hour</Button>
            <Button variant="secondary" size="sm" onClick={() => jumpBy(HOUR)}>+1 hour</Button>
            <Button variant="secondary" size="sm" onClick={() => jumpBy(-DAY)}>&minus;1 day</Button>
            <Button variant="secondary" size="sm" onClick={() => jumpBy(DAY)}>+1 day</Button>
            <Button variant="secondary" size="sm" onClick={() => jumpBy(7 * DAY)}>+7 days</Button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-line">
          <Button variant="ghost" size="sm" onClick={() => { setClockOffset(0); setDraft(toLocalInputValue(Date.now())) }}>
            <RotateCcw size={14} /> Reset to real time
          </Button>
          <Button size="sm" onClick={onClose}>Done</Button>
        </div>
      </div>
    </Modal>
  )
}

/** The navbar entry point — a clock icon that opens the modal above. */
export function TimeTravelButton() {
  const [open, setOpen] = useState(false)
  const isShifted = useStore((s) => s.clockOffset !== 0)
  return (
    <>
      <button onClick={() => setOpen(true)} title="Time travel (testing)"
        aria-label="Open time travel testing tool"
        className="relative size-9 rounded-xl grid place-items-center text-ink-muted hover:bg-surface-2 hover:text-ink">
        <Clock size={17} />
        {isShifted && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-ember" />}
      </button>
      {/* Portalled to <body>: the navbar's backdrop-blur makes it the containing
          block for `fixed` descendants, so rendered in place the dialog was sized
          and clipped to the header strip instead of centring in the viewport. */}
      {createPortal(<TimeTravelModal open={open} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}
