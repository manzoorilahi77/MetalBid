import { MotionConfig } from 'framer-motion'
import { useRoute } from './lib/route'
import { Landing } from './components/Landing'
import { Deck } from './components/Deck'
import { SLIDES } from './slides'

export function App() {
  const route = useRoute()
  const index = route.view === 'deck' ? Math.min(route.slide, SLIDES.length) - 1 : 0
  return (
    <MotionConfig reducedMotion="user">
      {route.view === 'landing' ? <Landing /> : <Deck index={index} />}
    </MotionConfig>
  )
}
