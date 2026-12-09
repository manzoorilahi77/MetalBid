/* ---------------------------------------------------------------------------
   Demo rival bids — offline demo build only (`npm run dev:demo`).

   In a demo, the most useful thing to show after someone places a bid is what
   being overtaken looks like: the outbid alert, the ladder reshuffling, their
   own row dropping to H2. Waiting for the random bots in `tick` to get round to
   it can take minutes. So, 20 seconds after the signed-in buyer places a bid,
   a competing buyer bids one increment above them.

   - Forward auctions: the rival bids the minimum next bid, but only while the
     buyer is still H1. If someone has already overtaken them there is nothing
     to stage.
   - Sealed tenders: a rival who has not yet made an offer on the lot submits
     one increment above the buyer's offer, so the buyer ranks H2 when the
     offers are opened.
   - Every new bid on a lot restarts that lot's 20-second wait.
   - The rival goes through the store's own placeBid, so the usual rules apply:
     a lot that has closed, or an auction that has been paused, simply refuses
     the bid and nothing happens.

   Never installed against the real API. The server takes the bidder from the
   session token, so a rival bid sent from this tab would be recorded as the
   buyer's own bid.
--------------------------------------------------------------------------- */
import type { useStore as Store } from '../store/store'
import { BOT_IDS } from '../store/constants'

export const RIVAL_BID_DELAY_MS = 20_000

const pickOne = (ids: string[]) => ids[Math.floor(Math.random() * ids.length)]

export function installDemoRivalBids(useStore: typeof Store, delayMs = RIVAL_BID_DELAY_MS): void {
  const ownPlaceBid = useStore.getState().placeBid
  const pending = new Map<string, ReturnType<typeof setTimeout>>()

  const counterBid = (lotId: string, buyerId: string, buyerRate: number) => {
    pending.delete(lotId)
    const s = useStore.getState()
    const lot = s.lots.find((l) => l.id === lotId)
    const cat = s.catalogues.find((c) => c.id === lot?.catalogueId)
    if (!lot || !cat) return

    if (cat.type === 'tender') {
      const offered = new Set(s.bids.filter((b) => b.lotId === lotId && b.status === 'valid').map((b) => b.bidderId))
      const rival = pickOne(BOT_IDS.filter((id) => id !== buyerId && !offered.has(id)))
      if (rival) ownPlaceBid(lotId, buyerRate + lot.increment, rival, 'bot')
      return
    }

    if (lot.leadingBidderId !== buyerId || lot.currentRate == null) return
    const rival = pickOne(BOT_IDS.filter((id) => id !== buyerId))
    if (rival) ownPlaceBid(lotId, lot.currentRate + lot.increment, rival, 'bot')
  }

  const placeBid: typeof ownPlaceBid = (lotId, rate, bidderId, type) => {
    const result = ownPlaceBid(lotId, rate, bidderId, type)
    const me = useStore.getState().currentUser?.id
    // Only the person at the screen bidding for themselves draws a rival.
    if (!result.ok || !me || (bidderId && bidderId !== me)) return result

    clearTimeout(pending.get(lotId))
    pending.set(lotId, setTimeout(() => counterBid(lotId, me, rate), delayMs))
    return result
  }

  useStore.setState({ placeBid })
}
