/* ---------------------------------------------------------------------------
   Offline demo only (`npm run dev:demo`).

   The demo role accounts (ROLE_DEMO_USER) are deliberately clean — a fresh
   wallet and nothing else — which is right for QA but leaves a client demo with
   empty Buyer, Seller and Field Executive screens. The mock JSON already holds
   a fully worked history for the accounts those roles used before the clean
   environment: shortlists, bids, delivery orders, listed lots, inspections.

   This hands that history to the demo accounts by rewriting the old id to the
   new one across every seed collection. The JSON on disk is untouched, so
   `db:seed` and the Node scripts still see the clean environment; this runs
   only when the browser bundle is built with VITE_LOCAL_SEED=1.
--------------------------------------------------------------------------- */
import type { SeedData } from './seed'

/** Worked-history account -> the demo account that takes it over. */
export const DEMO_HISTORY_HANDOVER: Record<string, string> = {
  'u-buyer-1': 'u-buyer-9',
  'u-seller-2': 'u-seller-8',
  'u-field-1': 'u-field-3',
}

const rewrite = <T>(value: T, from: string, to: string): T => {
  if (value === from) return to as unknown as T
  if (Array.isArray(value)) return value.map((v) => rewrite(v, from, to)) as unknown as T
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = rewrite(v, from, to)
    return out as T
  }
  return value
}

export function applyDemoHistory(seed: SeedData): SeedData {
  let next = seed
  for (const [from, to] of Object.entries(DEMO_HISTORY_HANDOVER)) {
    const ids = new Set(next.users.map((u) => u.id))
    if (!ids.has(from) || !ids.has(to)) continue
    const { users, ...collections } = next
    /* The clean opening wallet gives way to the one carrying the history. */
    if (collections.wallets.some((w) => w.userId === from)) {
      collections.wallets = collections.wallets.filter((w) => w.userId !== to)
    }
    next = {
      users,
      ...(Object.fromEntries(
        Object.entries(collections).map(([key, rows]) => [key, rewrite(rows, from, to)]),
      ) as Omit<SeedData, 'users'>),
    }
  }
  return next
}
