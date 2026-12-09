import { Fragment } from 'react'
import { motion } from 'framer-motion'

interface WordsProps {
  text: string
  /** Seconds before the first word appears. */
  delay?: number
  className?: string
}

const STAGGER = 0.07

/** Headline text revealed word by word, each word rising out of a mask. Use inside an h1/h2. */
export function Words({ text, delay = 0, className }: WordsProps) {
  return (
    <>
      {text.split(' ').map((word, i) => (
        <Fragment key={`${word}-${i}`}>
          <span className="word-mask">
            <motion.span
            className={`word ${className ?? ''}`}
            initial={{ y: '115%', rotate: 4 }}
            animate={{ y: '0%', rotate: 0 }}
            transition={{ duration: 0.7, delay: 0.4 + delay + i * STAGGER, ease: [0.16, 1, 0.3, 1] }}
          >
              {word}
            </motion.span>
          </span>{' '}
        </Fragment>
      ))}
    </>
  )
}
