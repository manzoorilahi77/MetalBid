import { useEffect, useState, type ComponentType } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, type LucideIcon } from 'lucide-react'

export interface SceneDef {
  id: string
  /** One word shown on the rail and in the scene corner. */
  label: string
  icon: LucideIcon
  Scene: ComponentType
}

interface StoryStageProps {
  scenes: readonly SceneDef[]
  tone: 'ember' | 'steel'
}

/** Step-by-step story: one still scene at a time. ArrowUp = next step, ArrowDown = back; the rail is clickable too. */
export function StoryStage({ scenes, tone }: StoryStageProps) {
  const [index, setIndex] = useState(0)
  const scene = scenes[index]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setIndex((i) => Math.min(i + 1, scenes.length - 1))
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setIndex((i) => Math.max(i - 1, 0))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [scenes.length])

  const Scene = scene.Scene

  return (
    <div className={`story story-${tone}`}>
      <div className="story-canvas">
        <AnimatePresence mode="wait">
          <motion.div
            key={scene.id}
            className="story-scene"
            initial={{ opacity: 0, scale: 0.97, y: 24, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 1.02, y: -16, filter: 'blur(8px)' }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="story-chip">
              <span className="story-num">{index + 1}</span>
              <strong>{scene.label}</strong>
            </div>
            <Scene />
          </motion.div>
        </AnimatePresence>
      </div>

      <ol className="rail" aria-label="Story steps">
        {scenes.map((s, i) => {
          const state = i < index ? 'done' : i === index ? 'now' : 'next'
          return (
            <li key={s.id} className={`rail-item is-${state}`}>
              <button type="button" className="rail-btn" onClick={() => setIndex(i)} aria-label={s.label}>
                <span className="rail-dot">
                  {state === 'done' ? <Check size={30} strokeWidth={3} /> : <s.icon size={30} strokeWidth={2} />}
                  {state === 'now' && <i className="rail-pulse" />}
                </span>
                <span className="rail-label">{s.label}</span>
              </button>
              {i < scenes.length - 1 && (
                <span className="rail-line">{state === 'done' && <i className="rail-fill" />}</span>
              )}
            </li>
          )
        })}
      </ol>
      <p className="story-keys"><kbd>↑</kbd> next <kbd>↓</kbd> back</p>
    </div>
  )
}
