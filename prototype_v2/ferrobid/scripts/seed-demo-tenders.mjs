/* ---------------------------------------------------------------------------
   Client-demo sealed-tender showcase for ferroBid.
   Run: node scripts/seed-demo-tenders.mjs

   Adds nine sealed-tender catalogues to src/data/mock/*.json so every stage of
   the tender lifecycle can be walked through live in front of a client:

     LIVE      AUC-2501 SAIL Bhilai       closes in ~5 h
               AUC-2502 Tata Steel        closes in ~30 h   (buyer-1 has EMD funded)
               AUC-2503 JSW Vijayanagar   closes in ~2 days
     UPCOMING  AUC-2504 NTPC Ramagundam   opens in ~1 day
               AUC-2505 MSTC Eastern      opens in ~3 days
               AUC-2506 BHEL Trichy       opens in ~5 days  (buyer-1 has it on the watchlist)
     CLOSED    AUC-2498 East Coast Rly    closed 2 days ago   (offers opened, H1 declared)
               AUC-2497 MSTC Eastern      closed 5 days ago
               AUC-2495 Tata Steel        closed 9 days ago

   All timestamps are minutes from the anchor (anchor.json), which the app
   rebases to "now" on every load — so "live" stays live and "upcoming" stays
   upcoming whenever the demo is opened.

   Idempotent: everything it adds uses reserved id ranges (cat-40..48,
   lot-400..499, ir-400..499, bid-d*, led-dt*, ntf-dt*) and is stripped before
   being re-added, so it is safe to run repeatedly.
--------------------------------------------------------------------------- */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'mock')
const read = (f) => JSON.parse(readFileSync(join(DIR, f), 'utf8'))
const write = (f, v) => writeFileSync(join(DIR, f), JSON.stringify(v, null, 2) + '\n', 'utf8')

const ANCHOR = Date.parse(read('anchor.json').anchor)
const MIN = 60_000
const HOUR = 60
const DAY = 24 * 60
const iso = (minFromAnchor) => new Date(ANCHOR + minFromAnchor * MIN).toISOString()

// seeded RNG — stable output across runs
let seed = 2026
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
const between = (a, b) => a + rnd() * (b - a)
const roundTo = (n, step) => Math.round(n / step) * step

const BIDDERS = ['u-buyer-2', 'u-buyer-3', 'u-buyer-5', 'u-buyer-6', 'u-buyer-7']
const DEMO_BUYER = 'u-buyer-1'
const PHOTO_LABELS = ['Overview', 'Close-up', 'Stack view', 'Loading bay']

/* ---------------------------- lot templates ------------------------------ */
// [metal, category, grade, uom, startRate, qty, description]
const MS = {
  hms1: ['MS', 'scrap', 'HMS 1', 'MT', 28400, 96, 'Heavy melting scrap — plate cuttings, structural offcuts, thickness ≥ 6 mm'],
  hms2: ['MS', 'scrap', 'HMS 2', 'MT', 25600, 120, 'Mixed heavy melting scrap incl. sheet, pipe and light structural, some rust'],
  turn: ['MS', 'melting-products', 'Turnings', 'MT', 20800, 64, 'MS turnings and borings from machine shop, loose, oil traces present'],
  plate: ['MS', 'scrap', 'Plate Cuttings', 'MT', 30900, 54, 'Prime plate end-cuttings, 8–40 mm, sizes suitable for re-rolling'],
  ciBor: ['CI', 'melting-products', 'Borings', 'MT', 22300, 58, 'Cast iron borings, dry, free from foreign material as inspected'],
  tmt: ['MS', 'long-products', 'Rejected TMT', 'MT', 34800, 42, 'Rejected/off-grade TMT bars, mixed dia 8–32 mm, bent and bundled'],
  rails: ['MS', 'scrap', 'Rail Scrap', 'MT', 32100, 160, 'Released rails 52/60 kg, cut pieces 1.5–6 m, class III condemned'],
  wagon: ['MS', 'assets', 'Wagon Bodies', 'MT', 27200, 180, 'Condemned BOXN wagon bodies without wheelsets, as-is at siding'],
  brake: ['CI', 'scrap', 'Brake Blocks', 'MT', 23400, 38, 'Worn cast iron brake blocks, loose in heaps, yard stack no. 14'],
  psc: ['MS', 'scrap', 'PSC Sleeper Scrap', 'MT', 13400, 220, 'Scrap from PSC sleepers — embedded MS inserts and SGCI, mixed'],
  ohe: ['Copper', 'scrap', 'OHE Cu Wire', 'KG', 648, 3400, 'Released OHE copper contact wire, cut lengths, verified purity 99 %+'],
}
const SS = {
  s304: ['SS 304', 'flat-products', '304 Offcuts', 'KG', 128, 14000, 'SS 304 coil-end offcuts and side trims, 0.5–3 mm, coils strapped'],
  s316: ['SS 316', 'flat-products', '316 Offcuts', 'KG', 182, 8500, 'SS 316L sheet offcuts, mixed sizes, mill finish, bundled on pallets'],
  s409: ['SS 409', 'scrap', '409 Scrap', 'KG', 69, 19000, 'SS 409 ferritic scrap, punchings and skeletons, baled'],
  t304: ['SS 304', 'melting-products', '304 Turnings', 'KG', 92, 11000, 'SS 304 turnings, compacted briquettes, oil ≤ 2 % as inspected'],
  crc: ['MS', 'flat-products', 'CRC End Cuts', 'MT', 40900, 36, 'Cold-rolled coil end cuts, prime surface, 0.6–1.6 mm'],
}
const NF = {
  al1050: ['Aluminium', 'flat-products', 'Al Sheet 1050', 'KG', 158, 9500, 'Aluminium sheet offcuts 1050 grade, 0.8–3 mm, palletised'],
  alIng: ['Aluminium', 'melting-products', 'Al Ingot Rejects', 'KG', 169, 6200, 'Off-spec aluminium ingots, analysis reports attached'],
  cuWire: ['Copper', 'scrap', 'Cu Wire Millberry', 'KG', 678, 2600, 'Bright bare copper wire scrap (Millberry), coiled, no attachments'],
  brass: ['Brass', 'scrap', 'Brass Honey', 'KG', 405, 3200, 'Mixed brass scrap (honey), valves and fittings, dezinced excluded'],
  zinc: ['Zinc', 'melting-products', 'Zinc Dross', 'MT', 126000, 14, 'Galvanising zinc dross, top dross, drummed, Zn ≥ 85 %'],
  fesimg: ['Ferro Alloys', 'ferro-alloys', 'FeSiMg Fines', 'MT', 74000, 18, 'Ferro silicon magnesium fines, bagged 1 MT jumbo bags'],
}
const COAL = {
  wash: ['Coal', 'coal', 'Washery Rejects', 'MT', 1650, 1800, 'Coal washery rejects, GCV 2200–2800, ex-stack loading'],
  unb: ['Coal', 'coal', 'Unburnt Coal', 'MT', 2750, 900, 'Mill reject unburnt coal, GCV 3000–3600, loose at ash dyke'],
  fly: ['Minerals', 'minerals', 'Fly Ash', 'MT', 450, 3600, 'Dry fly ash ex-silo, suitable for cement/brick units, self-lifting'],
  oil: ['Chemicals', 'chemicals', 'Used Transformer Oil', 'KG', 45, 16000, 'Used transformer oil in sealed drums, PCB-free certificates available'],
  bott: ['Minerals', 'minerals', 'Bottom Ash', 'MT', 310, 3200, 'Bottom ash ex-dyke, self-loading, moisture ≤ 20 %'],
}
const CU = {
  cable: ['Copper', 'scrap', 'Cu Cable Scrap', 'KG', 498, 6200, 'PVC insulated copper cable scrap, recovery 55–65 %, baled'],
  arm: ['Copper', 'scrap', 'Cu Armature', 'KG', 528, 4200, 'Copper armature scrap — motors and stators, iron attachments'],
  shell: ['Brass', 'scrap', 'Brass Shell Scrap', 'KG', 425, 3400, 'Brass shell/pipe scrap, clean, moisture-free as inspected'],
  utens: ['Aluminium', 'scrap', 'Al Utensil Scrap', 'KG', 141, 7200, 'Aluminium utensil scrap (taint/tabor), loose in bags'],
  rad: ['Copper', 'scrap', 'Cu Radiators', 'KG', 462, 2800, 'Copper-brass radiators, drained, no iron attachments'],
}
const ASSETS = {
  lathe: ['Assets', 'assets', 'Lathe Machines', 'PCS', 245000, 5, 'Condemned centre lathes 8–12 ft, motors included, seized condition'],
  eot: ['Assets', 'assets', 'EOT Crane Parts', 'LOT', 720000, 1, 'Dismantled 20 T EOT crane — girders, trolley, hoist as one lot'],
  dg: ['Assets', 'assets', 'DG Sets', 'PCS', 320000, 3, 'Non-working 500 kVA DG sets, engine + alternator, as-is'],
  tank: ['MS', 'assets', 'Storage Tanks', 'MT', 26200, 74, 'Dismantled MS storage tanks, plate 8–12 mm, gas-cut pieces'],
  comp: ['Assets', 'assets', 'Compressors', 'PCS', 132000, 4, 'Reciprocating air compressors, condemned, foundation bolts cut'],
}

/* ------------------------------ yards ------------------------------------ */
const YARD = {
  sail: { name: 'BSP Scrap Yard 3', addr: 'Gate 7, SAIL Bhilai Steel Plant, Bhilai, Chhattisgarh 490001', region: 'Bhilai, CG', contact: { name: 'S. K. Sahu', phone: '+91 94252 10883', role: 'Yard In-charge (Inspection & Lifting)' } },
  tata: { name: 'Burma Mines Yard', addr: 'Burma Mines, Tata Steel Works, Jamshedpur, Jharkhand 831007', region: 'Jamshedpur, JH', contact: { name: 'M. Oraon', phone: '+91 82102 44561', role: 'Dy. Manager, By-products' } },
  jsw: { name: 'VJNR Yard B', addr: 'JSW Steel Vijayanagar Works, Toranagallu, Bellary, Karnataka 583275', region: 'Bellary, KA', contact: { name: 'H. Kulkarni', phone: '+91 90360 71182', role: 'Manager, Commercial (Disposals)' } },
  ntpc: { name: 'RSTPS Ash Yard', addr: 'NTPC Ramagundam, Jyothinagar, Peddapalli, Telangana 505215', region: 'Ramagundam, TS', contact: { name: 'G. Srinivas', phone: '+91 87903 55240', role: 'AGM (Fuel Handling)' } },
  mstc: { name: 'MSTC Paradip Yard', addr: 'MSTC Stockyard, Paradip Port Area, Jagatsinghpur, Odisha 754142', region: 'Paradip, OD', contact: { name: 'T. Ghosh', phone: '+91 90070 18836', role: 'Yard Supervisor' } },
  bhel: { name: 'BHEL Unit II Yard', addr: 'BHEL Tiruchirappalli, Kailasapuram, Tamil Nadu 620014', region: 'Trichy, TN', contact: { name: 'R. Elango', phone: '+91 94430 20951', role: 'Sr. Engineer (Disposals)' } },
  ecor: { name: 'Mancheswar Depot', addr: 'Carriage Repair Workshop, Mancheswar, Bhubaneswar, Odisha 751017', region: 'Bhubaneswar, OD', contact: { name: 'B. Pradhan', phone: '+91 89178 30425', role: 'SSE / Depot Material Superintendent' } },
}

/* ---------------------------- tender plan -------------------------------- */
// start / end in minutes from "now". Offers are opened only once a tender closes.
const TENDERS = [
  // ---- LIVE ----
  { n: 40, code: 'AUC-2501', status: 'live', seller: 'u-seller-1', yard: YARD.sail, start: -20 * HOUR, end: 5 * HOUR + 10, antiSnipe: 3, validity: 14,
    title: 'SAIL Bhilai — Live Sealed Tender: HMS, Plate Cuttings & CI Borings',
    blurb: 'Sealed tender, open now and closing today. One confidential offer per lot at or above the start rate; offers are opened when the tender closes.',
    lots: [MS.hms1, MS.hms2, MS.turn, MS.plate, MS.ciBor, MS.tmt] },
  { n: 41, code: 'AUC-2502', status: 'live', seller: 'u-seller-2', yard: YARD.tata, start: -1 * DAY, end: 30 * HOUR, antiSnipe: 3, validity: 14,
    title: 'Tata Steel Jamshedpur — Live Sealed Tender: SS 304/316 Offcuts & CRC End Cuts',
    blurb: 'Sealed tender for stainless offcuts and prime CRC end cuts. One confidential offer per lot; EMD must already be funded for a lot to offer on it.',
    lots: [SS.s304, SS.s316, SS.s409, SS.t304, SS.crc] },
  { n: 42, code: 'AUC-2503', status: 'live', seller: 'u-seller-4', yard: YARD.jsw, start: -3 * HOUR, end: 2 * DAY, antiSnipe: 5, validity: 10,
    title: 'JSW Vijayanagar — Live Sealed Tender: Aluminium, Copper & Ferro Alloy Fines',
    blurb: 'Non-ferrous and ferro-alloy sealed tender, open for two days. Offers stay confidential until the close.',
    lots: [NF.al1050, NF.alIng, NF.cuWire, NF.brass, NF.zinc, NF.fesimg] },
  // ---- UPCOMING ----
  { n: 43, code: 'AUC-2504', status: 'upcoming', seller: 'u-seller-5', yard: YARD.ntpc, start: 1 * DAY + 2 * HOUR, end: 1 * DAY + 10 * HOUR, antiSnipe: 3, validity: 14,
    title: 'NTPC Ramagundam — Sealed Tender: Washery Rejects, Fly Ash & Used Oil',
    blurb: 'Upcoming sealed tender for coal rejects, ash and used oil. Inspection open now; fund EMD ahead of the opening to be able to offer.',
    lots: [COAL.wash, COAL.unb, COAL.fly, COAL.oil, COAL.bott] },
  { n: 44, code: 'AUC-2505', status: 'upcoming', seller: 'u-seller-6', yard: YARD.mstc, start: 3 * DAY, end: 3 * DAY + 8 * HOUR, antiSnipe: 3, validity: 7,
    title: 'MSTC Eastern Region — Sealed Tender: Copper, Brass & Cable Scrap',
    blurb: 'Upcoming sealed tender for copper, brass and cable scrap on as-is-where-is basis. One confidential offer per lot.',
    lots: [CU.cable, CU.arm, CU.shell, CU.utens, CU.rad] },
  { n: 45, code: 'AUC-2506', status: 'upcoming', seller: 'u-seller-7', yard: YARD.bhel, start: 5 * DAY, end: 5 * DAY + 9 * HOUR, antiSnipe: 3, validity: 14,
    title: 'BHEL Trichy — Sealed Tender: Compressors, DG Sets & EOT Crane Parts',
    blurb: 'Plant and machinery disposal by sealed tender. Physical inspection by appointment; reports attached against each lot.',
    lots: [ASSETS.lathe, ASSETS.eot, ASSETS.dg, ASSETS.tank, ASSETS.comp] },
  // ---- CLOSED ----
  { n: 46, code: 'AUC-2498', status: 'closed', seller: 'u-seller-3', yard: YARD.ecor, start: -2 * DAY - 10 * HOUR, end: -2 * DAY, antiSnipe: 3, validity: 14,
    title: 'East Coast Railway — Sealed Tender: Rails, Wagon Bodies & OHE Copper',
    blurb: 'Tender closed — offers opened and H1 rates below are final; quantity settled on weighment.',
    lots: [MS.rails, MS.wagon, MS.brake, MS.psc, MS.ohe, MS.hms2, MS.turn] },
  { n: 47, code: 'AUC-2497', status: 'closed', seller: 'u-seller-6', yard: YARD.mstc, start: -5 * DAY - 9 * HOUR, end: -5 * DAY, antiSnipe: 3, validity: 7,
    title: 'MSTC Eastern Region — Sealed Tender: Cable, Armature & Brass Scrap',
    blurb: 'Tender closed — offers opened and H1 rates below are final; quantity settled on weighment.',
    lots: [CU.cable, CU.arm, CU.shell, CU.utens, CU.rad, NF.brass] },
  { n: 48, code: 'AUC-2495', status: 'closed', seller: 'u-seller-2', yard: YARD.tata, start: -9 * DAY - 12 * HOUR, end: -9 * DAY, antiSnipe: 3, validity: 14,
    title: 'Tata Steel Jamshedpur — Sealed Tender: SS Offcuts, Turnings & CRC End Cuts',
    blurb: 'Tender closed — offers opened and H1 rates below are final; quantity settled on weighment.',
    lots: [SS.s304, SS.s316, SS.s409, SS.t304, SS.crc] },
]

/* ----------------------------- build rows -------------------------------- */
const catalogues = []
const lots = []
const reports = []
const bids = []
let lotSeq = 399
let bidSeq = 0

for (const t of TENDERS) {
  const catId = `cat-${t.n}`
  const lotIds = []
  const emdDeadline = t.end - HOUR
  const inspTo = t.status === 'closed' ? t.start - 12 * HOUR : Math.min(t.start - 6 * HOUR, -1 * HOUR)
  const inspFrom = inspTo - 3 * DAY

  t.lots.forEach((tpl, i) => {
    lotSeq++
    const [metal, category, grade, uom, baseRate, baseQty, description] = tpl
    const id = `lot-${lotSeq}`
    const repId = `ir-${lotSeq}`
    lotIds.push(id)

    const startRate = roundTo(baseRate * between(0.97, 1.03), uom === 'KG' ? 1 : uom === 'MT' && baseRate < 5000 ? 5 : 100)
    const qty = uom === 'PCS' || uom === 'LOT' ? baseQty : roundTo(baseQty * between(0.9, 1.1), uom === 'MT' ? 1 : 100)
    const increment = uom === 'KG' ? 2 : roundTo(startRate * 0.005, 50) || 50
    const reserveRate = roundTo(startRate * between(1.04, 1.12), uom === 'KG' ? 1 : 50)
    const preBidEmd = Math.min(500000, Math.max(10000, roundTo(startRate * qty * 0.05, 5000)))
    const hazardous = category === 'chemicals'
    const nPhotos = 2 + (i % 3)

    reports.push({
      id: repId, lotId: id, inspectorId: i % 2 ? 'u-field-2' : 'u-field-1',
      date: iso(inspFrom + Math.floor(between(60, Math.max(120, inspTo - inspFrom)))),
      measuredQty: Math.round(qty * between(0.94, 1.04) * 100) / 100, uom,
      condition: ['good', 'good', 'fair', 'mixed'][i % 4],
      notes: [
        'Stack verified against yard register. Quantity indicative — final on weighment.',
        'Material matches description. Minor surface rust observed, within norms.',
        'Segregation acceptable. Access for 20 ft trucks confirmed at yard gate.',
        'Photos captured from all sides. Weighbridge within 2 km of the yard.',
      ][i % 4],
      checklist: [
        { item: 'Material matches declared grade', ok: true },
        { item: 'Quantity verified (visual/weighment)', ok: true },
        { item: 'No hazardous contamination', ok: !hazardous },
        { item: 'Loading access available', ok: true },
        { item: 'Photos captured', ok: true },
      ],
      photoCount: nPhotos, status: 'verified',
    })

    const lot = {
      id, lotNo: `LOT-${String(i + 1).padStart(2, '0')}`, catalogueId: catId, sellerId: t.seller,
      metal, category, grade, indicativeQty: qty, uom, yard: t.yard.name, description,
      startRate, increment, reserveRate, preBidEmd, saleBasis: 'as-is-where-is', hazardous,
      photos: Array.from({ length: nPhotos }, (_, p) => ({ id: `${id}-p${p}`, label: PHOTO_LABELS[p], hue: 20 + i * 4 + p * 8 })),
      inspectionReportId: repId,
      status: t.status === 'live' ? 'live' : t.status === 'closed' ? 'unsold' : 'approved',
      currentRate: null, leadingBidderId: null, bidCount: 0,
      endsAt: iso(t.end), extensions: 0, resultH1Rate: null,
      knownSeller: false, inspectionWaived: false, waivedBy: null, waivedReason: null, waivedAt: null,
    }
    lots.push(lot)
    if (t.status === 'upcoming') return

    /* Sealed offers: one per bidder per lot, never below the start rate. Live
       tenders keep the rates hidden (no leader / current rate on the lot); closed
       tenders open them, so H1 and the sale status are declared. */
    const pool = [...BIDDERS].sort(() => rnd() - 0.5)
    const closed = t.status === 'closed'
    const noOffers = closed && i === t.lots.length - 1 && t.n !== 47 // one lot per tender that drew no interest
    const n = noOffers ? 0 : closed ? 3 + Math.floor(rnd() * 3) : Math.floor(rnd() * 4)
    const offers = []
    for (let k = 0; k < n; k++) {
      const stretch = closed ? between(1.0, 1.16) : between(1.0, 1.1)
      const rate = Math.max(startRate, roundTo(startRate * stretch, uom === 'KG' ? 1 : 50))
      const lastOfferMin = Math.min(t.end, -10) // a live tender's offers are all in the past
      const at = t.start + (lastOfferMin - t.start) * between(0.15, 0.97)
      bidSeq++
      offers.push({
        id: `bid-d${String(bidSeq).padStart(4, '0')}`, lotId: id, catalogueId: catId,
        bidderId: pool[k], rate, at: iso(Math.floor(at)), type: 'tender', status: 'valid',
      })
    }
    bids.push(...offers)
    lot.bidCount = offers.length
    if (!closed || offers.length === 0) return
    const h1 = offers.reduce((best, o) => (o.rate > best.rate ? o : best))
    lot.currentRate = h1.rate
    lot.leadingBidderId = h1.bidderId
    lot.resultH1Rate = h1.rate
    lot.status = h1.rate >= reserveRate ? 'sold' : 'sta'
  })

  catalogues.push({
    id: catId, code: t.code, title: t.title, sellerId: t.seller, type: 'tender', status: t.status,
    assignedFieldExecId: null,
    startsAt: iso(t.start), endsAt: iso(t.end), emdDeadline: iso(emdDeadline),
    inspectionFrom: iso(inspFrom), inspectionTo: iso(inspTo), inspectionHours: '10:00–16:00 IST',
    inspectionContact: t.yard.contact, yardName: t.yard.name, yardAddress: t.yard.addr, region: t.yard.region,
    antiSnipeMinutes: t.antiSnipe, bidValidityDays: t.validity, lotIds,
    documents: [
      { id: `${catId}-doc-1`, name: `${t.code} Catalogue & Annexure.pdf`, type: 'pdf', size: '2.4 MB' },
      { id: `${catId}-doc-2`, name: 'Yard Map & Gate Directions.pdf', type: 'pdf', size: '810 KB' },
      { id: `${catId}-doc-3`, name: 'Payment Schedule & Bank Details.xlsx', type: 'xlsx', size: '96 KB' },
    ],
    termsSetId: 'ts-standard', description: t.blurb,
  })
}

/* ------------- demo buyer: EMD funded on a live tender, watchlist -------- */
const lotsOf = (catId) => lots.filter((l) => l.catalogueId === catId)
const SELECTIONS = [
  { catalogueId: 'cat-41', lotIds: lotsOf('cat-41').map((l) => l.id), fundedCount: 3 },
  { catalogueId: 'cat-40', lotIds: lotsOf('cat-40').slice(0, 4).map((l) => l.id), fundedCount: 2 },
]
const selections = []
const ledger = []
let emdTotal = 0
for (const s of SELECTIONS) {
  const cat = catalogues.find((c) => c.id === s.catalogueId)
  const funded = s.lotIds.slice(0, s.fundedCount)
  funded.forEach((lotId, k) => {
    const lot = lots.find((l) => l.id === lotId)
    emdTotal += lot.preBidEmd
    ledger.push({
      id: `led-dt${ledger.length}`, at: iso(-2 * HOUR + ledger.length * 3),
      type: 'emd_lock', amount: -lot.preBidEmd, ref: `EMD-${cat.code.slice(4)}-${String(k + 1).padStart(2, '0')}`,
      lotId, catalogueId: cat.id, note: `Pre-bid EMD locked — ${lot.lotNo} (${cat.code})`,
    })
  })
  selections.push({ buyerId: DEMO_BUYER, catalogueId: s.catalogueId, lotIds: s.lotIds, emdFundedLotIds: funded })
}
const watchlist = [DEMO_BUYER, 'u-buyer-9'].map((buyerId) => ({ buyerId, catalogueId: 'cat-45' }))
const notifications = [
  { id: 'ntf-dt-1', userId: DEMO_BUYER, kind: 'lifecycle', title: 'Sealed tender AUC-2502 is open',
    body: 'Tata Steel stainless tender is live. EMD is funded on 3 of your 5 shortlisted lots — submit your tender amount before it closes.',
    at: iso(-90), read: false, href: '/buyer/shortlist/cat-41' },
  { id: 'ntf-dt-2', userId: DEMO_BUYER, kind: 'lifecycle', title: 'Sealed tender AUC-2501 closes today',
    body: 'SAIL Bhilai tender closes in about 5 hours. You have EMD funded on 2 shortlisted lots.',
    at: iso(-45), read: false, href: '/buyer/shortlist/cat-40' },
]

/* ------------------------------ merge + write ---------------------------- */
const isDemo = (id) => /^(cat-4[0-8]|lot-4\d\d|ir-4\d\d|bid-d|led-dt|ntf-dt)/.test(id)
const replaceDemo = (file, rows, idOf = (r) => r.id) => {
  const kept = read(file).filter((r) => !isDemo(idOf(r)))
  write(file, [...kept, ...rows])
}

replaceDemo('catalogues.json', catalogues)
replaceDemo('lots.json', lots)
replaceDemo('inspectionReports.json', reports)
replaceDemo('bids.json', bids)
replaceDemo('notifications.json', notifications)
replaceDemo('selections.json', selections, (r) => r.catalogueId)
replaceDemo('watchlist.json', watchlist, (r) => r.catalogueId)

const wallets = read('wallets.json').map((w) => {
  if (w.userId !== DEMO_BUYER) return w
  const prior = w.ledger.filter((e) => isDemo(e.id))
  const priorTotal = prior.reduce((sum, e) => sum - e.amount, 0) // amounts are negative locks
  return {
    ...w,
    balance: w.balance + priorTotal - emdTotal,
    emdLocked: w.emdLocked - priorTotal + emdTotal,
    ledger: [...ledger.slice().reverse(), ...w.ledger.filter((e) => !isDemo(e.id))],
  }
})
write('wallets.json', wallets)

const count = (s) => catalogues.filter((c) => c.status === s).length
console.log(`demo tenders: ${count('live')} live, ${count('upcoming')} upcoming, ${count('closed')} closed`)
console.log(`${lots.length} lots, ${bids.length} sealed offers, ${reports.length} inspection reports, EMD locked for demo buyer: ${emdTotal}`)
