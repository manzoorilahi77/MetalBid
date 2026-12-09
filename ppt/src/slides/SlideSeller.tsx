import { FileUp, Gavel, Megaphone, SearchCheck, Stamp, Wallet } from 'lucide-react'
import { AmbientBg } from '../components/AmbientBg'
import { Reveal } from '../components/Reveal'
import { Words } from '../components/Words'
import { StoryStage, type SceneDef } from './story/StoryStage'
import { ApproveScene, BidScene, InspectScene, ListScene, PayScene, PublishScene } from './story/sellerScenes'

const SCENES: readonly SceneDef[] = [
  { id: 'list', label: 'List', icon: FileUp, Scene: ListScene },
  { id: 'inspect', label: 'Inspect', icon: SearchCheck, Scene: InspectScene },
  { id: 'approve', label: 'Approve', icon: Stamp, Scene: ApproveScene },
  { id: 'publish', label: 'Publish', icon: Megaphone, Scene: PublishScene },
  { id: 'sell', label: 'Sell', icon: Gavel, Scene: BidScene },
  { id: 'paid', label: 'Paid', icon: Wallet, Scene: PayScene },
]

export function SlideSeller() {
  return (
    <section className="slide slide-light story-slide" aria-labelledby="seller-title">
      <AmbientBg />
      <header className="story-head">
        <Reveal><p className="eyebrow">For sellers</p></Reveal>
        <h2 id="seller-title" className="story-title">
          <Words text="List." delay={0.1} /> <Words text="Sell." delay={0.25} /> <Words text="Get paid." className="ember" delay={0.4} />
        </h2>
      </header>
      <Reveal delay={0.5} className="story-wrap"><StoryStage scenes={SCENES} tone="ember" /></Reveal>
    </section>
  )
}
