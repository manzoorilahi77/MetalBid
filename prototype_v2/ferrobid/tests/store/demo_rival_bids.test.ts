import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { freshStore } from '../helpers/freshStore'

/** Demo build: 20 seconds after the signed-in buyer bids, a rival bids one
 *  increment above them, so the buyer drops to H2. */
describe('demo rival bids', () => {
  type Store = Awaited<ReturnType<typeof freshStore>>

  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  const setup = async (type: 'forward' | 'tender') => {
    const useStore = await freshStore()
    const { installDemoRivalBids } = await import('../../src/api/demoRivalBids')
    useStore.getState().signIn('buy@gmail.com', 'FerroBid@Dev2026')
    const now = useStore.getState().now
    const lot = useStore.getState().lots.find((l) => l.catalogueId)!
    useStore.setState((s) => ({
      catalogues: s.catalogues.map((c) => (c.id === lot.catalogueId ? { ...c, status: 'live', type, antiSnipeMinutes: 5 } : c)),
      lots: s.lots.map((l) => (l.id === lot.id
        ? { ...l, status: 'live', startRate: 1000, increment: 100, currentRate: null, leadingBidderId: null, bidCount: 0, endsAt: new Date(now + 3_600_000).toISOString(), extensions: 0 }
        : l)),
      bids: s.bids.filter((b) => b.lotId !== lot.id),
      paused: { ...s.paused, [lot.catalogueId!]: false },
    }))
    installDemoRivalBids(useStore)
    return { useStore, lotId: lot.id, catalogueId: lot.catalogueId!, me: useStore.getState().currentUser!.id }
  }

  const lotOf = (useStore: Store, lotId: string) => useStore.getState().lots.find((l) => l.id === lotId)!
  const bidsOn = (useStore: Store, lotId: string) => useStore.getState().bids.filter((b) => b.lotId === lotId)

  it('a rival outbids the buyer by one increment after 20 seconds', async () => {
    const { useStore, lotId, me } = await setup('forward')
    expect(useStore.getState().placeBid(lotId, 1000)).toEqual({ ok: true })

    vi.advanceTimersByTime(19_999)
    expect(lotOf(useStore, lotId).leadingBidderId).toBe(me)

    vi.advanceTimersByTime(1)
    const lot = lotOf(useStore, lotId)
    expect(lot.currentRate).toBe(1100)
    expect(lot.leadingBidderId).not.toBe(me)
    expect(bidsOn(useStore, lotId).map((b) => b.rate).sort()).toEqual([1000, 1100])
    expect(useStore.getState().notifications.some((n) => n.userId === me && n.title === `Outbid on ${lot.lotNo}`)).toBe(true)
  })

  it('a new bid restarts the wait, and only one rival bid follows', async () => {
    const { useStore, lotId, me } = await setup('forward')
    useStore.getState().placeBid(lotId, 1000)
    vi.advanceTimersByTime(15_000)
    useStore.getState().placeBid(lotId, 1100)

    vi.advanceTimersByTime(19_999)
    expect(lotOf(useStore, lotId).leadingBidderId).toBe(me)
    vi.advanceTimersByTime(1)
    expect(lotOf(useStore, lotId).currentRate).toBe(1200)
    vi.advanceTimersByTime(60_000)
    expect(bidsOn(useStore, lotId)).toHaveLength(3)
  })

  it('stages nothing when the buyer has already been overtaken', async () => {
    const { useStore, lotId } = await setup('forward')
    useStore.getState().placeBid(lotId, 1000)
    useStore.getState().placeBid(lotId, 1100, 'u-buyer-4')
    vi.advanceTimersByTime(20_000)
    expect(lotOf(useStore, lotId).currentRate).toBe(1100)
    expect(bidsOn(useStore, lotId)).toHaveLength(2)
  })

  it('stages nothing when the auction is paused', async () => {
    const { useStore, lotId, catalogueId } = await setup('forward')
    useStore.getState().placeBid(lotId, 1000)
    useStore.setState((s) => ({ paused: { ...s.paused, [catalogueId]: true } }))
    vi.advanceTimersByTime(20_000)
    expect(bidsOn(useStore, lotId)).toHaveLength(1)
  })

  it('on a sealed tender a rival offers one increment above the buyer', async () => {
    const { useStore, lotId, me } = await setup('tender')
    useStore.getState().placeBid(lotId, 1050, undefined, 'tender')
    vi.advanceTimersByTime(20_000)
    const offers = bidsOn(useStore, lotId)
    expect(offers).toHaveLength(2)
    const rival = offers.find((b) => b.bidderId !== me)!
    expect(rival.rate).toBe(1150)
  })
})
