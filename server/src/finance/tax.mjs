/* ---------------------------------------------------------------------------
   Tax, calculated on the server (FB-017, FB-053).

   Everything is whole paise: money is converted once, summed and rounded as
   integers, and converted back, so a total can never differ from the sum of its
   parts by a floating-point crumb.

   WHAT THIS DOES NOT DECIDE. The rates, the HSN codes, who collects TCS and
   whether reverse charge applies are decision D3, for a Chartered Accountant.
   They live in the `tax_rules` table, which starts empty. With no matching rule
   the flat `gstPct` / `tcsPct` from financeConfig apply, which is today's
   behaviour, and the invoice says so (`tax_basis = 'flat_default'`).

   Two assumptions are inherited from the current behaviour and are flagged for
   the CA, not settled here:
     · TCS is charged on the taxable value, not on the GST-inclusive value.
     · A commission receipt carries no GST or TCS.
--------------------------------------------------------------------------- */
import { pool } from '../db/pool.mjs'

const paise = (rupees) => Math.round(Number(rupees) * 100)
const rupees = (p) => p / 100
const percentOf = (p, pct) => Math.round((p * Number(pct)) / 100)

/** First two characters of a GSTIN are the state code; anything else is unknown. */
export const stateOfGstin = (gstin) => (/^\d{2}/.test(String(gstin ?? '')) ? String(gstin).slice(0, 2) : null)

/**
 * @param {{taxable:number, gstRate:number, tcsRate:number,
 *          sellerState?:string|null, buyerState?:string|null, reverseCharge?:boolean}} input
 * Same state: CGST and SGST (half each, the odd paisa goes to SGST). Different
 * states: IGST. A state that is not known: the GST is shown as one line.
 */
export function computeTax({ taxable, gstRate, tcsRate, sellerState = null, buyerState = null, reverseCharge = false }) {
  const base = paise(taxable)
  const gstP = percentOf(base, gstRate)
  const tcsP = percentOf(base, tcsRate)
  let cgst = 0, sgst = 0, igst = 0
  let split = 'none'
  if (sellerState && buyerState) {
    if (sellerState === buyerState) {
      cgst = Math.floor(gstP / 2)
      sgst = gstP - cgst
      split = 'intra'
    } else {
      igst = gstP
      split = 'inter'
    }
  }
  /* Reverse charge: the buyer accounts for the GST, so it is not added to what
     they are invoiced. The amount is still reported. */
  const charged = reverseCharge ? 0 : gstP
  return {
    taxable: rupees(base),
    gst: rupees(charged),
    gstDueByBuyer: reverseCharge ? rupees(gstP) : 0,
    cgst: reverseCharge ? 0 : rupees(cgst),
    sgst: reverseCharge ? 0 : rupees(sgst),
    igst: reverseCharge ? 0 : rupees(igst),
    tcs: rupees(tcsP),
    total: rupees(base + charged + tcsP),
    split,
  }
}

/** The rule in force today for a lot category, or null. A rule naming the
 *  category beats one that names none; the newest effective date wins a tie. */
export async function findTaxRule(category, on = new Date(), conn = pool) {
  const day = on.toISOString().slice(0, 10)
  const [rows] = await conn.query(
    `SELECT id, category, hsn, gst_rate, tcs_rate, reverse_charge, effective_from, effective_to
       FROM tax_rules
      WHERE (category = ? OR category IS NULL)
        AND effective_from <= ? AND (effective_to IS NULL OR effective_to >= ?)
      ORDER BY (category IS NULL), effective_from DESC LIMIT 1`,
    [category ?? '', day, day])
  const r = rows[0]
  return r ? {
    id: r.id, hsn: r.hsn ?? null, gstRate: Number(r.gst_rate), tcsRate: Number(r.tcs_rate),
    reverseCharge: !!r.reverse_charge,
  } : null
}

/** Rates for one lot: the matching rule, else the flat configured rates. */
export async function resolveRates({ category, config, on, conn = pool }) {
  const rule = await findTaxRule(category, on, conn)
  if (rule) return { ...rule, basis: 'rule' }
  return { id: null, hsn: null, gstRate: config.gstPct, tcsRate: config.tcsPct, reverseCharge: false, basis: 'flat_default' }
}

/** Indian financial-year label for a date: the start year, two digits ('26' = Apr 2026 to Mar 2027). */
export function financialYear(date = new Date()) {
  const ist = new Date(date.getTime() + 330 * 60_000)
  const year = ist.getUTCFullYear()
  const start = ist.getUTCMonth() >= 3 ? year : year - 1
  return String(start % 100).padStart(2, '0')
}
