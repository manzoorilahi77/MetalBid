import { motion } from 'framer-motion'
import { Mail, MapPin } from 'lucide-react'
import { AmbientBg } from '../components/AmbientBg'
import { FamysysMark } from '../components/FamysysMark'
import { Reveal } from '../components/Reveal'
import { Words } from '../components/Words'

const PARTICLE_COUNT = 18

/** Deterministic spread so particles do not clump and render identically every time. */
const PARTICLES = Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
  left: (i * 37 + 8) % 100,
  size: 8 + ((i * 7) % 5) * 4,
  delay: (i * 0.9) % 9,
  duration: 9 + ((i * 5) % 7),
  steel: i % 3 === 0,
}))

export function SlideOutro() {
  return (
    <section className="slide slide-hero outro" aria-labelledby="outro-title">
      <AmbientBg />
      {PARTICLES.map((p, i) => (
        <i
          key={i}
          className={`particle ${p.steel ? 'particle-steel' : ''}`}
          style={{ left: `${p.left}%`, width: p.size, height: p.size, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s` }}
          aria-hidden
        />
      ))}

      <div className="outro-logo">
        <motion.img
          className="outro-mark"
          src="./ferrobid-icon.png"
          alt="FerroBid"
          initial={{ scale: 0, rotate: -25 }}
          animate={{ scale: 1, rotate: 0, y: [0, -8, 0] }}
          transition={{ scale: { type: 'spring', stiffness: 200, damping: 12, delay: 0.4 }, rotate: { type: 'spring', stiffness: 200, damping: 12, delay: 0.4 }, y: { duration: 3.2, repeat: Infinity, ease: 'easeInOut', delay: 1.2 } }}
        />
      </div>

      <h2 id="outro-title" className="display outro-title">
        <Words text="Thank" delay={0.2} />
        <Words text="you" className="ember" delay={0.4} />
      </h2>

      <Reveal delay={1.5} className="contact">
        <div className="contact-mail"><Mail size={28} /> <span className="shimmer-text shimmer-ink">support@ferrobid.com</span></div>
        <div className="contact-addr"><MapPin size={20} /> 291/A Sai Tech Park, Hebbal Industrial Area, Mysore - 570016</div>
        <div className="contact-by">
          <span>Powered by</span>
          <span className="by-lockup">
            <FamysysMark size={76} delay={1.8} tone="light" />
            <span className="by-word">Famysys</span>
          </span>
        </div>
      </Reveal>
    </section>
  )
}
