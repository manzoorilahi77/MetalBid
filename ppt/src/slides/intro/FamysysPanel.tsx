import { motion } from 'framer-motion'
import { FamysysMark } from '../../components/FamysysMark'
import { Reveal } from '../../components/Reveal'
import { Words } from '../../components/Words'

/** Right half of the intro: "Powered by Famysys", in the Famysys visual language. */
export function FamysysPanel() {
  return (
    <motion.div
      className="ix-right"
      initial={{ clipPath: 'inset(0 0 0 100%)' }}
      animate={{ clipPath: 'inset(0 0 0 0%)' }}
      transition={{ duration: 0.9, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="fx-grid" aria-hidden />
      <i className="fx-orb" aria-hidden />

      <div className="fx-content">
        <Reveal from="pop" delay={0.3}>
          <p className="fx-built">
            <FamysysMark size={40} delay={0.5} tone="light" />
            <span>Powered by <b>Famysys</b></span>
            <i aria-hidden />
          </p>
        </Reveal>

        <Reveal from="right" delay={0.4}>
          <div className="fx-brand">
            <span className="fx-mark">
              <i className="fx-ring" aria-hidden />
              <i className="fx-ring fx-ring-b" aria-hidden />
              <FamysysMark size={96} delay={0.9} tone="light" />
            </span>
            <span className="fx-wordmark">Famysys</span>
          </div>
        </Reveal>

        <h2 className="fx-headline">
          <Words text="Engineering" delay={0.7} />{' '}
          <Words text="Clarity" delay={0.95} />
          <motion.sup className="fx-tm" initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.8, type: 'spring', stiffness: 260, damping: 14 }}>™</motion.sup>
        </h2>
        <motion.i
          className="fx-sweep"
          aria-hidden
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ delay: 1.7, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        />

        <Reveal from="up" delay={1.5}>
          <p className="fx-sub">The trusted technology partner for digital transformation.</p>
        </Reveal>

      </div>
    </motion.div>
  )
}
