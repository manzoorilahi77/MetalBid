import { useEffect, useRef, useState } from 'react'
import { animate } from 'framer-motion'

interface AnimatedNumberProps {
  value: number
  /** Seconds to wait before the first count-up. */
  delay?: number
  duration?: number
  prefix?: string
  suffix?: string
}

/** Counts from the previous value to `value` with an ease-out, formatted en-IN. */
export function AnimatedNumber({ value, delay = 0, duration = 1.1, prefix = '', suffix = '' }: AnimatedNumberProps) {
  const [shown, setShown] = useState(0)
  const from = useRef(0)

  useEffect(() => {
    const controls = animate(from.current, value, {
      duration,
      delay,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setShown(Math.round(v)),
      onComplete: () => {
        from.current = value
      },
    })
    return () => controls.stop()
  }, [value, delay, duration])

  return (
    <span>
      {prefix}
      {shown.toLocaleString('en-IN')}
      {suffix}
    </span>
  )
}
