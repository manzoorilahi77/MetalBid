import type { StoreGet, StoreSet, InternalHelpers } from '../internal'
import type { State } from '../types'
import { CLOCK_OFFSET_KEY } from '../constants'

export const createEngineSlice = (
  set: StoreSet, get: StoreGet, helpers: InternalHelpers,
): Pick<State, 'tick' | 'setClockOffset'> => ({
  /* ------------------------------ engine ------------------------------ */
  tick: () => {
    const now = Date.now() + get().clockOffset
    // paused catalogues freeze their countdowns: shift end times forward
    const s = get()
    const pausedIds = Object.keys(s.paused).filter((k) => s.paused[k])
    if (pausedIds.length) {
      const dms = now - s.now
      set((st) => ({
        catalogues: st.catalogues.map((c) => (pausedIds.includes(c.id) ? { ...c, endsAt: new Date(Date.parse(c.endsAt) + dms).toISOString() } : c)),
        lots: st.lots.map((l) => (l.catalogueId && pausedIds.includes(l.catalogueId) ? { ...l, endsAt: new Date(Date.parse(l.endsAt) + dms).toISOString() } : l)),
      }))
    }
    set({ now })
    /* With a server, bidding, auto-bidding and closing are the server's (FB-042,
       D5): a browser inventing bot bids or proxy answers would only disagree
       with it. The clock above keeps running for countdowns. */
    if (get().serverStatus !== 'connected') {
      helpers.runBots()
      helpers.runProxyBids()
      helpers.closeDueLots()
    }
  },

  setClockOffset: (offsetMs) => {
    try {
      localStorage.setItem(CLOCK_OFFSET_KEY, String(offsetMs))
    } catch {
      /* private mode — offset just won't survive the refresh */
    }
    set({ clockOffset: offsetMs })
    get().tick()
  },
})
