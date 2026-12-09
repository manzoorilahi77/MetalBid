import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, ExternalLink, LayoutGrid, Maximize, X } from 'lucide-react'
import { SLIDES } from '../slides'
import { deckHash } from '../lib/route'
import { useStageScale } from '../lib/useStageScale'

interface DeckProps {
  index: number
}

const FERRO_URL = 'https://ferro.famysys.com'

const goTo = (slideNumber: number) => {
  window.location.hash = deckHash(slideNumber)
}

export function Deck({ index }: DeckProps) {
  const [isOverview, setIsOverview] = useState(false)
  const lastIndex = useRef(index)
  const direction = index >= lastIndex.current ? 1 : -1
  const wrapRef = useRef<HTMLDivElement>(null)
  const scale = useStageScale(wrapRef)
  const total = SLIDES.length
  const Current = SLIDES[index].Component

  useEffect(() => {
    lastIndex.current = index
  }, [index])

  const next = useCallback(() => index < total - 1 && goTo(index + 2), [index, total])
  const prev = useCallback(() => index > 0 && goTo(index), [index])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      switch (e.key) {
        case 'ArrowRight': case 'PageDown': case ' ': e.preventDefault(); next(); break
        case 'ArrowLeft': case 'PageUp': e.preventDefault(); prev(); break
        case 'Home': goTo(1); break
        case 'End': goTo(total); break
        case 'f': case 'F': toggleFullscreen(); break
        case 'o': case 'O': setIsOverview((v) => !v); break
        case 'Escape':
          if (isOverview) setIsOverview(false)
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, prev, toggleFullscreen, isOverview, total])

  return (
    <div className="deck">
      <header className="topbar">
        <a className="brand" href="#/" aria-label="FerroBid home">
          <img src="./ferrobid-icon.png" alt="" />
          FerroBid
        </a>
        <nav className="tabs" aria-label="Slides">
          {SLIDES.map((s, i) => (
            <button key={s.id} className="tab" aria-current={i === index} onClick={() => goTo(i + 1)}>
              <span className="n">{String(i + 1).padStart(2, '0')}</span>
              {s.tab}
            </button>
          ))}
        </nav>
        <button className="chrome-btn" aria-label="Overview (O)" onClick={() => setIsOverview(true)}>
          <LayoutGrid size={19} />
        </button>
        <button className="chrome-btn" aria-label="Fullscreen (F)" onClick={toggleFullscreen}>
          <Maximize size={19} />
        </button>
      </header>

      <div className="stage-wrap" ref={wrapRef}>
        <div className="stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={SLIDES[index].id}
              style={{ position: 'absolute', inset: 0 }}
              custom={direction}
              initial={{ opacity: 0, x: 120 * direction, scale: 0.96, filter: 'blur(10px)' }}
              animate={{ opacity: 1, x: 0, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, x: -120 * direction, scale: 1.03, filter: 'blur(10px)' }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              <Current />
            </motion.div>
          </AnimatePresence>
        </div>

        {isOverview && (
          <div className="overview" role="dialog" aria-label="Slide overview">
            <button
              className="chrome-btn"
              style={{ position: 'fixed', top: 80, right: 24 }}
              aria-label="Close overview"
              onClick={() => setIsOverview(false)}
            >
              <X size={20} />
            </button>
            {SLIDES.map((s, i) => (
              <button
                key={s.id}
                className="ov-card"
                aria-current={i === index}
                onClick={() => {
                  goTo(i + 1)
                  setIsOverview(false)
                }}
              >
                <span className="n">{String(i + 1).padStart(2, '0')}</span>
                <h3>{s.title}</h3>
                <p>{s.blurb}</p>
              </button>
            ))}
          </div>
        )}
      </div>

      <footer className="bottombar">
        <div className="nav-left">
          <button className="nav-btn" onClick={prev} disabled={index === 0}>
            <ChevronLeft size={16} /> Back
          </button>
          <a className="nav-btn" href={FERRO_URL} target="_blank" rel="noopener noreferrer">
            Visit FerroBid <ExternalLink size={15} />
          </a>
        </div>
        <div className="progress" role="tablist" aria-label="Progress">
          {SLIDES.map((s, i) => (
            <button
              key={s.id}
              aria-label={`Go to slide ${i + 1}: ${s.tab}`}
              aria-current={i === index}
              data-done={i < index}
              onClick={() => goTo(i + 1)}
            />
          ))}
        </div>
        <span className="hint">
          <kbd>←</kbd> <kbd>→</kbd> navigate · <kbd>O</kbd> overview · <kbd>F</kbd> fullscreen
        </span>
        <button className="nav-btn primary" onClick={next} disabled={index === total - 1}>
          Next <ChevronRight size={16} />
        </button>
      </footer>
    </div>
  )
}
