import { motion } from 'framer-motion'
import { AmbientBg } from '../components/AmbientBg'
import { Reveal } from '../components/Reveal'
import { BiddingRoomDemo } from './intro/BiddingRoomDemo'
import { FamysysPanel } from './intro/FamysysPanel'
import { FlowRibbon } from './intro/FlowRibbon'

const FLOATING_TAGS = [
  { text: 'EMD locked ✓', cls: 'tag-emd', delay: 0 },
  { text: 'Bidders masked', cls: 'tag-mask', delay: 0.8 },
  { text: 'Anti-snipe +3 min', cls: 'tag-snipe', delay: 1.6 },
] as const

/** Two themes, one slide: FerroBid (left) and the Famysys team that built it (right), joined at a seam. */
export function SlideIntro() {
  return (
    <section className="slide intro-split" aria-labelledby="intro-title">
      <div className="ix-left">
        <AmbientBg />

        <Reveal from="left" delay={0.1}>
          <h1 id="intro-title" className="ix-brand">
            <span className="ix-icon">
              <i className="ix-pulse" aria-hidden />
              <motion.img
                src="./ferrobid-icon.png"
                alt=""
                initial={{ scale: 0, rotate: -14 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 200, damping: 13, delay: 0.5 }}
              />
            </span>
            <span className="word-mask">
              <motion.span
                className="ix-wordmark"
                initial={{ y: '115%' }}
                animate={{ y: '0%' }}
                transition={{ duration: 0.8, delay: 0.7, ease: [0.16, 1, 0.3, 1] }}
              >
                Ferro<em>Bid</em>
              </motion.span>
            </span>
          </h1>
          <p className="eyebrow eyebrow-ember ix-tagline">B2B metal e-auction · India</p>
        </Reveal>

        <Reveal from="up" delay={0.6} className="demo-wrap">
          <div className="demo-scale"><BiddingRoomDemo /></div>
          {FLOATING_TAGS.map((t) => (
            <motion.span
              key={t.text}
              className={`float-chip ${t.cls}`}
              animate={{ y: [0, -10, 0] }}
              transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut', delay: t.delay }}
            >
              {t.text}
            </motion.span>
          ))}
        </Reveal>

        <Reveal from="up" delay={1.1}><FlowRibbon /></Reveal>
      </div>

      <FamysysPanel />

      <motion.div
        className="ix-seam"
        aria-hidden
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ delay: 0.5, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      >
        <i className="ix-spark ix-spark-a" />
        <i className="ix-spark ix-spark-b" />
        <i className="ix-spark ix-spark-c" />
      </motion.div>
      <motion.div
        className="ix-join"
        aria-hidden
        initial={{ scale: 0, rotate: -180 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 160, damping: 14, delay: 1.1 }}
      >
        <i className="ix-join-orbit" />
        <span>×</span>
      </motion.div>
    </section>
  )
}
