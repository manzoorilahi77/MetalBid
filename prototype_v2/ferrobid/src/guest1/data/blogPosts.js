// Editorial content for the FerroBid blog.
// Each post carries full body content so /blog/:slug can render a real article —
// not a placeholder. Body blocks are a tiny structured format the BlogPost
// renderer understands: { type: 'h2' | 'p' | 'ul' | 'quote' | 'stat' }.

import { asset } from '../utils/asset';

export const CATEGORIES = ['All', 'Market Trends', 'Guides', 'Logistics'];

/* No named staff: the articles are published by the FerroBid editorial desk. Each
   key stays so a post's `author` still resolves. */
const EDITORIAL = { name: 'FerroBid editorial', role: 'Editorial team', initials: 'FB' };
export const AUTHORS = {
  rao: EDITORIAL,
  fatima: EDITORIAL,
  mehta: EDITORIAL,
  nair: EDITORIAL,
};

export const POSTS = [
  {
    slug: 'transparent-auctions-reshaping-scrap-economy',
    cat: 'Market Trends',
    title: "Why transparent auctions are reshaping India's scrap economy",
    excerpt:
      'Digital price discovery is closing the gap between honest sellers and fair buyers. We break down the structural shift underway across ferrous and non-ferrous markets.',
    date: 'Jul 18, 2026',
    dateISO: '2026-07-18',
    read: '6 min',
    img: asset('/images/auctions/hms_scrap.png'),
    author: 'rao',
    featured: true,
    tags: ['Price discovery', 'Ferrous', 'Formalisation'],
    body: [
      { type: 'p', text: "For decades, India's scrap trade ran on relationships and rumour. A seller's realisation depended less on the true quality of a lot than on which two or three buyers happened to be in the room. That opacity had a cost — and it was almost always the seller who paid it." },
      { type: 'h2', text: 'The old model leaked value at every step' },
      { type: 'p', text: 'In a closed negotiation, information is the currency. Buyers know the prevailing mill rate; many sellers do not. The result can be a persistent discount to fair value, especially where grade ambiguity is higher.' },
      { type: 'ul', items: [
        'Thin competition: two or three bidders instead of a national pool.',
        'Grade disputes settled by whoever has more leverage, not by inspection.',
        'Payment risk absorbed entirely by the seller.',
      ] },
      { type: 'h2', text: 'What a transparent auction changes' },
      { type: 'p', text: 'When every approved bidder sees the same lot, the same inspection report, and the same live bid, price stops being a negotiation and becomes a discovery. The lot finds its real clearing price because the marginal bidder — not the loudest one — sets it.' },
      { type: 'quote', text: 'Transparency is not a feature. It is the mechanism by which a fragmented market becomes a single market.' },
      { type: 'h2', text: 'The formalisation dividend' },
      { type: 'p', text: 'There is a second-order effect that matters more than any single auction. When every trade is documented, the whole chain becomes easier to finance. Lenders can underwrite receivables they can actually see. That is how an informal trade grows up.' },
      { type: 'h2', text: 'Where this goes next' },
      { type: 'p', text: 'The shift is early but directional. As more mills mandate documented sourcing and more sellers experience a fair clearing price once, the gravity moves one way. The scrap yard of 2030 will look a lot more like an exchange than a negotiation table — and that is good for everyone honest.' },
    ],
  },
  {
    slug: 'hms-80-20-price-outlook-q3',
    cat: 'Market Trends',
    title: 'HMS 80:20 price outlook for Q3',
    excerpt: 'Furnace demand, imported scrap parity and the monsoon slowdown are pulling in different directions. Here is how we read the next quarter.',
    date: 'Jul 14, 2026',
    dateISO: '2026-07-14',
    read: '4 min',
    img: asset('/images/auctions/hms_scrap.png'),
    author: 'rao',
    tags: ['HMS', 'Ferrous', 'Outlook'],
    body: [
      { type: 'p', text: 'Heavy Melting Steel 80:20 is the benchmark grade for induction and arc furnaces, so its price is a clean read on secondary steel demand. Three forces define the quarter ahead.' },
      { type: 'h2', text: '1. Furnace utilisation is holding' },
      { type: 'p', text: 'Secondary steel producers are running at healthy utilisation, keeping a firm floor under melting-grade demand. Absent a construction shock, that floor holds through Q3.' },
      { type: 'h2', text: '2. Import parity is the ceiling' },
      { type: 'p', text: 'Landed cost of imported shredded and HMS sets the effective ceiling on domestic prices. When the rupee softens or freight spikes, domestic scrap gets more attractive and prices firm; the reverse caps them.' },
      { type: 'h2', text: '3. The monsoon collection dip' },
      { type: 'p', text: 'Collection and dismantling slow during heavy monsoon weeks, tightening fresh supply just as furnaces keep pulling. Historically this produces a modest mid-quarter firmness before easing.' },
      { type: 'quote', text: 'Our base case: rangebound with a mild upward bias into September, driven by supply-side tightness rather than a demand surge.' },
      { type: 'p', text: 'For sellers, the read is simple — the monsoon window has historically rewarded well-documented, inspection-ready lots. For buyers, locking volume before the collection dip deepens is the prudent play.' },
    ],
  },
  {
    slug: 'buyers-guide-emd-and-settlement',
    cat: 'Guides',
    title: "A buyer's guide to EMD and settlement",
    excerpt: 'Earnest Money Deposit, winning bid, balance payment, lifting. What each step means and where the money goes.',
    date: 'Jul 10, 2026',
    dateISO: '2026-07-10',
    read: '5 min',
    img: asset('/images/auctions/cr_coil.png'),
    author: 'mehta',
    tags: ['EMD', 'Settlement', 'Payment'],
    body: [
      { type: 'p', text: 'If you are new to auction buying, the money mechanics can feel opaque. They are not. Here is the full lifecycle of a FerroBid purchase, from deposit to lifting.' },
      { type: 'h2', text: 'Step 1 — Earnest Money Deposit (EMD)' },
      { type: 'p', text: 'Before you can bid on a lot, you place an EMD — a refundable good-faith deposit that proves you are a serious bidder. It is a fraction of the expected lot value and it is fully returned if you do not win.' },
      { type: 'h2', text: 'Step 2 — Winning the bid' },
      { type: 'p', text: 'When the timer closes and you hold the highest bid, the lot is provisionally awarded to you. Your EMD is now adjusted against the purchase — it becomes part of your payment, not an extra cost.' },
      { type: 'h2', text: 'Step 3 — Balance payment' },
      { type: 'p', text: 'You pay the balance to the seller directly. FerroBid charges commission and does not hold sale proceeds. Payment terms are set out in the auction’s terms and conditions, so read them before you bid.' },
      { type: 'h2', text: 'Step 4 — Lifting' },
      { type: 'p', text: 'Once payment is made as the sale terms require, you arrange pickup of the material. Weighment at dispatch is documented, closing the loop on the transaction.' },
      { type: 'ul', items: [
        'EMD is refundable if you do not win — it is never a fee.',
        'The balance is paid to the seller directly, on the terms of the auction.',
        'The EMD is recorded in a ledger.',
      ] },
      { type: 'p', text: 'Understand these four steps and you can bid with confidence on any lot, at any value.' },
    ],
  },
  {
    slug: 'copper-cable-scrap-demand-signals',
    cat: 'Market Trends',
    title: 'Copper cable scrap: demand signals to watch',
    excerpt: 'Millberry premiums, refinery cathode spreads and the electrification tailwind. The variables that move bright copper.',
    date: 'Jun 22, 2026',
    dateISO: '2026-06-22',
    read: '5 min',
    img: asset('/images/auctions/copper_wire.png'),
    author: 'rao',
    tags: ['Copper', 'Non-ferrous', 'Demand'],
    body: [
      { type: 'p', text: 'Copper cable scrap sits at the intersection of two powerful stories: a structural electrification tailwind and a tight, quality-sensitive spot market. Here is what actually moves the price.' },
      { type: 'h2', text: 'The Millberry premium' },
      { type: 'p', text: 'Bright, clean, uncoated copper wire — Millberry grade — trades at a premium precisely because it recovers close to cathode purity with minimal processing. The cleaner the lot, the tighter the discount to LME copper.' },
      { type: 'h2', text: 'Refinery spreads set the floor' },
      { type: 'p', text: 'When refinery cathode spreads widen, secondary copper becomes more attractive as feedstock, and bright scrap firms. Watching that spread is the closest thing to a leading indicator for cable scrap.' },
      { type: 'h2', text: 'The electrification tailwind' },
      { type: 'p', text: 'Grid upgrades, EVs and renewables are all copper-intensive. That demand is structural, not cyclical — which is why dips in copper scrap have tended to be shallower and shorter than in ferrous.' },
      { type: 'quote', text: 'In copper, grade discipline is everything. A well-sorted Millberry lot and a mixed-cable lot are simply two different products.' },
      { type: 'p', text: 'For sellers, the lesson is to sort ruthlessly — the premium for clean grade almost always beats the effort saved by mixing.' },
    ],
  },
  {
    slug: 'how-to-prepare-a-lot-for-maximum-bids',
    cat: 'Guides',
    title: 'How to prepare a lot for maximum bids',
    excerpt: 'Photos, grade honesty, weighment and timing. The controllable factors that consistently lift a lot’s final price.',
    date: 'Jun 18, 2026',
    dateISO: '2026-06-18',
    read: '6 min',
    img: asset('/images/auctions/aluminium_scrap.png'),
    author: 'nair',
    tags: ['Sellers', 'Listing', 'Best practice'],
    body: [
      { type: 'p', text: 'Two identical lots can clear at meaningfully different prices. The difference is almost never luck — it is preparation. Here is what consistently moves the final bid up.' },
      { type: 'h2', text: 'Photograph like a buyer inspects' },
      { type: 'p', text: 'Buyers bid on what they can verify. Shoot in daylight, show the full lot and representative close-ups, and include anything that proves grade — a cut face, a magnet test, a clean cross-section. Ambiguity is priced as risk, and risk is a discount.' },
      { type: 'h2', text: 'Be honest about grade' },
      { type: 'p', text: 'Overstating grade does not raise your price — it raises disputes at lifting and damages your seller history. Accurate grading attracts the right buyers who pay the right price without haggling later.' },
      { type: 'ul', items: [
        'State the true grade and any contamination up front.',
        'Provide a documented weighment, not an estimate.',
        'Note lifting access — crane, tippable, loose or baled.',
      ] },
      { type: 'h2', text: 'Time the close' },
      { type: 'p', text: 'Ending an auction when your buyer pool is most active concentrates competition into the final minutes — which is exactly when price discovery does its best work.' },
      { type: 'quote', text: 'A well-prepared lot does not just sell higher once. It builds the seller reputation that makes every future lot sell higher too.' },
      { type: 'p', text: 'None of these levers cost money. They cost attention — and attention is the cheapest premium in the business.' },
    ],
  },
];

export const POPULAR_SLUGS = [
  'buyers-guide-emd-and-settlement',
  'copper-cable-scrap-demand-signals',
  'transparent-auctions-reshaping-scrap-economy',
];

export const getPost = (slug) => POSTS.find((p) => p.slug === slug);
export const getFeatured = () => POSTS.find((p) => p.featured) || POSTS[0];
export const getRelated = (slug, cat, n = 3) =>
  POSTS.filter((p) => p.slug !== slug && p.cat === cat).slice(0, n);
