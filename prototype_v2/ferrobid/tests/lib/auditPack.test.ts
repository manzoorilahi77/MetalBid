/* FB-059 — the Finance audit pack must not crash on audit rows with null fields
   (rows written by the server can have a null target or detail), and the file
   must contain exactly the figures the page shows. */
import { describe, expect, it } from 'vitest'
import { buildAuditPackRows, AUDIT_PACK_EVENT_LIMIT, type AuditPackInput } from '../../src/lib/auditPack'
import { csvCell, toCsv } from '../../src/lib/csv'

const input = (over: Partial<AuditPackInput> = {}): AuditPackInput => ({
  periodLabel: 'This month',
  generatedAt: '06 Dec, 06:00 pm',
  books: {
    commissionEarned: 120000, buyerPremium: 30000, listingFees: 5000, income: 155000,
    costLines: [{ label: 'Hosting, support', amount: 20000 }],
    costs: 20000, netProfit: 135000, emdHeld: 900000, walletBalances: 250000,
    outstandingBuyerPayments: 410000, commissionOwed: 75000, inTransit: 12000, refundsDue: 3000,
    gstCollected: 27900, tcsCollected: 1550,
  },
  gstPct: 18, tcsPct: 1,
  flow: { deposits: 700000, buyerPayments: 300000, withdrawals: 50000, refunds: 8000, forfeited: 4000 },
  documentsIssued: 6,
  controls: { unmatchedLines: 5, openBreaks: 1, sameUserWithdrawals: 2, depositsCredited: 11, depositsRejected: 3 },
  events: [],
  actorName: (id) => (id === 'u1' ? 'Asha, Finance' : undefined),
  ...over,
})

const valueOf = (rows: ReturnType<typeof buildAuditPackRows>, label: string) =>
  rows.find((r) => r[0] === label)?.[1]

describe('buildAuditPackRows', () => {
  it('does not throw when audit events carry null target, detail, action or actor', () => {
    const events = [
      { at: '2026-12-01T10:00:00Z', actorId: null, action: null, target: null, detail: null, severity: null },
      { at: null, actorId: 'ghost', action: 'x', target: 'y', detail: 'z', severity: 'info' },
    ]
    const rows = buildAuditPackRows(input({ events }))
    expect(rows.at(-1)).toEqual(['', 'ghost', 'x', 'y', 'info', 'z'])
  })

  it('writes the same figures the page shows', () => {
    const rows = buildAuditPackRows(input())
    expect(valueOf(rows, 'Total income')).toBe(155000)
    expect(valueOf(rows, 'Total costs')).toBe(20000)
    expect(valueOf(rows, 'Net profit')).toBe(135000)
    expect(valueOf(rows, 'EMD held (customer money)')).toBe(900000)
    expect(valueOf(rows, 'GST collected @ 18%')).toBe(27900)
    expect(valueOf(rows, 'TCS collected @ 1%')).toBe(1550)
    expect(valueOf(rows, 'Deposits credited')).toBe(700000) // FLOW section, first occurrence
    expect(valueOf(rows, 'Documents issued')).toBe(6)
  })

  it('keeps income minus costs equal to net profit in the file', () => {
    const rows = buildAuditPackRows(input())
    expect((valueOf(rows, 'Total income') as number) - (valueOf(rows, 'Total costs') as number))
      .toBe(valueOf(rows, 'Net profit'))
  })

  it('resolves actor names and caps the audit trail', () => {
    const many = Array.from({ length: AUDIT_PACK_EVENT_LIMIT + 25 }, (_, i) => ({
      at: '2026-12-01T10:00:00Z', actorId: 'u1', action: `a${i}`, target: 't', detail: 'd', severity: 'info',
    }))
    const rows = buildAuditPackRows(input({ events: many }))
    const header = rows.findIndex((r) => r[0] === 'At')
    expect(rows.length - header - 1).toBe(AUDIT_PACK_EVENT_LIMIT)
    expect(rows[header + 1][1]).toBe('Asha, Finance')
  })
})

describe('csv writer', () => {
  it('quotes cells with commas, quotes and line breaks, and blanks null', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('l1\nl2')).toBe('"l1\nl2"')
    expect(csvCell(null)).toBe('')
    expect(csvCell(undefined)).toBe('')
    expect(csvCell(0)).toBe('0')
  })

  it('neutralises text a spreadsheet would run as a formula, but leaves numbers alone', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`)
    expect(csvCell('+91 98450 00000')).toBe("'+91 98450 00000")
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvCell('-5 MT')).toBe("'-5 MT")
    expect(csvCell(-5)).toBe('-5')
    expect(csvCell('Normal firm')).toBe('Normal firm')
  })

  it('keeps one logical row per line even when a label contains a comma', () => {
    const csv = toCsv([['Hosting, support', 20000]])
    expect(csv).toBe('"Hosting, support",20000')
  })
})
