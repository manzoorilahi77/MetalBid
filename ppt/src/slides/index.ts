import type { ComponentType } from 'react'
import { SlideIntro } from './SlideIntro'
import { SlideSeller } from './SlideSeller'
import { SlideBuyer } from './SlideBuyer'
import { SlideOutro } from './SlideOutro'

export interface SlideDef {
  id: string
  /** Short label for the top-bar tab. */
  tab: string
  title: string
  /** One-liner shown in the overview grid. */
  blurb: string
  Component: ComponentType
}

export const SLIDES: readonly SlideDef[] = [
  {
    id: 'intro',
    tab: 'Intro',
    title: 'Meet FerroBid',
    blurb: 'What FerroBid is, a live look inside the bidding room, and the Famysys team behind it.',
    Component: SlideIntro,
  },
  {
    id: 'seller',
    tab: 'Seller',
    title: 'Seller: lot submission & flow',
    blurb: 'Submit → inspect → approve → publish → sell → settle. Nothing is public until publish.',
    Component: SlideSeller,
  },
  {
    id: 'buyer',
    tab: 'Buyer',
    title: 'Buyer workflow',
    blurb: 'Discover, fund the wallet, lock EMD per lot, bid live or sealed, then pay and lift.',
    Component: SlideBuyer,
  },
  {
    id: 'outro',
    tab: 'Outro',
    title: 'Thank you',
    blurb: 'Next steps and how to reach the Famysys team.',
    Component: SlideOutro,
  },
]
