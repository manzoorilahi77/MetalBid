import { useEffect, useState, type RefObject } from 'react'

export const STAGE_WIDTH = 1920
export const STAGE_HEIGHT = 1080
const STAGE_MARGIN = 16

/** Scale factor that fits the fixed 1920×1080 stage inside its container. */
export function useStageScale(containerRef: RefObject<HTMLElement | null>): number {
  const [scale, setScale] = useState(0.5)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const w = el.clientWidth - STAGE_MARGIN * 2
      const h = el.clientHeight - STAGE_MARGIN * 2
      setScale(Math.max(0.1, Math.min(w / STAGE_WIDTH, h / STAGE_HEIGHT)))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [containerRef])

  return scale
}
