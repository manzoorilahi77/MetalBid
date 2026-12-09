export interface DemoLot {
  id: string
  metal: string
  grade: string
  /** Start / floor rate, ₹ per KG. */
  rate: number
  desc: string
}

export const AUCTION_CODE = 'AUC-2502'
/** Catalogue closes in 5h 52m 55s when the demo mounts. */
export const START_SECONDS = 5 * 3600 + 52 * 60 + 55

export const LOTS: readonly DemoLot[] = [
  { id: 'LOT-01', metal: 'SS 304', grade: '304 Offcuts', rate: 131, desc: 'SS 304 coil-end offcuts and side trims, 0.5–3 mm, coils strapped' },
  { id: 'LOT-02', metal: 'SS 316', grade: '316 Offcuts', rate: 179, desc: 'SS 316L sheet offcuts, mixed sizes, mill finish, bundled on pallets' },
  { id: 'LOT-03', metal: 'SS 409', grade: '409 Scrap', rate: 67, desc: 'SS 409 ferritic scrap, punchings and skeletons, baled' },
  { id: 'LOT-04', metal: 'SS 304', grade: '304 Turnings', rate: 93, desc: 'SS 304 turnings, compacted briquettes, oil ≤ 2 % as inspected' },
  { id: 'LOT-05', metal: 'CRC', grade: 'CRC End Cuts', rate: 41600, desc: 'CRC end cuts, galvanised free, strapped on skids' },
]

export const QTY_NOTE = '11,400 KG indicative · final on weighment · as-is-where-is'

export const formatRate = (n: number): string => `₹${n.toLocaleString('en-IN')}`

/** The demo bidder always offers a little above the floor. */
export const offerFor = (lot: DemoLot): string => String(lot.rate + 2)
