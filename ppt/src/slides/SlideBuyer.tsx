import { Gavel, Lock, Search, Truck, Wallet } from 'lucide-react'
import { AmbientBg } from '../components/AmbientBg'
import { Reveal } from '../components/Reveal'
import { Words } from '../components/Words'
import { StoryStage, type SceneDef } from './story/StoryStage'
import { BidScene, CollectScene, DiscoverScene, EmdScene, FundScene } from './story/buyerScenes'

const SCENES: readonly SceneDef[] = [
  { id: 'discover', label: 'Browse', icon: Search, Scene: DiscoverScene },
  { id: 'fund', label: 'Fund', icon: Wallet, Scene: FundScene },
  { id: 'emd', label: 'Lock', icon: Lock, Scene: EmdScene },
  { id: 'bid', label: 'Bid', icon: Gavel, Scene: BidScene },
  { id: 'collect', label: 'Collect', icon: Truck, Scene: CollectScene },
]

export function SlideBuyer() {
  return (
    <section className="slide slide-light story-slide" aria-labelledby="buyer-title">
      <AmbientBg />
      <header className="story-head">
        <Reveal><p className="eyebrow">For buyers</p></Reveal>
        <h2 id="buyer-title" className="story-title">
          <Words text="Browse." delay={0.1} /> <Words text="Bid." delay={0.25} /> <Words text="Collect." className="ember" delay={0.4} />
        </h2>
      </header>
      <Reveal delay={0.5} className="story-wrap"><StoryStage scenes={SCENES} tone="steel" /></Reveal>
    </section>
  )
}
