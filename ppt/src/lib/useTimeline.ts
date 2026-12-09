import { useEffect, useState } from 'react'

/** Number of the given millisecond offsets that have elapsed since mount. Pass a stable (module-level) array. */
export function useTimeline(offsets: readonly number[]): number {
  const [step, setStep] = useState(0)
  useEffect(() => {
    const timers = offsets.map((ms, i) => window.setTimeout(() => setStep(i + 1), ms))
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [offsets])
  return step
}

/** Types `text` one character at a time while `active`; resets to empty when inactive. */
export function useTyped(text: string, active: boolean, charMs = 170): string {
  const [count, setCount] = useState(0)
  useEffect(() => {
    setCount(0)
    if (!active) return
    let i = 0
    const id = window.setInterval(() => {
      i += 1
      setCount(i)
      if (i >= text.length) window.clearInterval(id)
    }, charMs)
    return () => window.clearInterval(id)
  }, [text, active, charMs])
  return text.slice(0, count)
}

/** Index that advances every `ms` (wrapping at `length`) after `startDelay`; -1 until it starts. */
export function useCycle(length: number, ms: number, startDelay = 1500): number {
  const [index, setIndex] = useState(-1)
  useEffect(() => {
    let interval = 0
    const start = window.setTimeout(() => {
      setIndex(0)
      interval = window.setInterval(() => setIndex((p) => (p + 1) % length), ms)
    }, startDelay)
    return () => {
      window.clearTimeout(start)
      window.clearInterval(interval)
    }
  }, [length, ms, startDelay])
  return index
}

/** Counter that increments forever every `ms`. */
export function useTicker(ms: number): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    const id = window.setInterval(() => setN((p) => p + 1), ms)
    return () => window.clearInterval(id)
  }, [ms])
  return n
}

const pad = (n: number) => String(n).padStart(2, '0')

/** HH:MM:SS countdown that ticks once a second, starting from `startSeconds`. */
export function useCountdown(startSeconds: number): string {
  const elapsed = useTicker(1000)
  const left = Math.max(0, startSeconds - elapsed)
  return `${pad(Math.floor(left / 3600))}:${pad(Math.floor((left % 3600) / 60))}:${pad(left % 60)}`
}
