import { useEffect, useState } from 'react'

export type Route = { view: 'landing' } | { view: 'deck'; slide: number }

/** `#/` → landing · `#/deck/3` → slide 3 (1-based, clamped by the caller). */
export function parseHash(hash: string): Route {
  const match = /^#\/deck\/(\d+)/.exec(hash)
  if (!match) return { view: 'landing' }
  return { view: 'deck', slide: Math.max(1, Number(match[1])) }
}

export const deckHash = (slide: number) => `#/deck/${slide}`

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash))
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
