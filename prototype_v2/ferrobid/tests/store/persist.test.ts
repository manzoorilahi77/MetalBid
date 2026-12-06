import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  backoffDelay, classifyError, diffSlice, isReadOnlyFor, rollbackSlices, type QueuedOp,
} from '../../src/api/persistCore'
import { ApiError } from '../../src/api/client'

/** FB-036 / FB-054 — the persistence queue's rules, then the queue itself. */

describe('classifyError', () => {
  it('retries what could succeed later', () => {
    for (const status of [0, 408, 429, 500, 502, 503, 401]) {
      expect(classifyError(new ApiError('x', status))).toBe('transient')
    }
    expect(classifyError(new TypeError('network'))).toBe('transient')
  })
  it('never retries what the server refused', () => {
    for (const status of [400, 403, 404, 409, 413, 422]) {
      expect(classifyError(new ApiError('x', status))).toBe('permanent')
    }
  })
})

describe('backoffDelay', () => {
  it('grows, is jittered and is capped at 30 s', () => {
    const mid = () => 0.5
    expect(backoffDelay(0, mid)).toBe(750)
    expect(backoffDelay(1, mid)).toBe(1500)
    expect(backoffDelay(3, mid)).toBe(6000)
    expect(backoffDelay(20, () => 1)).toBe(30_000)
    expect(backoffDelay(20, () => 0)).toBe(15_000)
  })
})

describe('diffSlice', () => {
  const a = { id: 'a', v: 1 }
  it('reports changed, new and removed rows', () => {
    const ops = diffSlice('lots', 'lots', [a, { id: 'b' }], [{ ...a, v: 2 }, { id: 'c' }])
    expect(ops.map((o) => [o.op, o.row.id])).toEqual([['upsert', 'a'], ['upsert', 'c'], ['delete', 'b']])
    expect(ops[0].prev).toBe(a)
    expect(ops[1].prev).toBeUndefined()
  })
  it('never sends a NEW bid (the server places bids) but does send a void of an existing one', () => {
    const existing = { id: 'b1', status: 'valid' }
    const ops = diffSlice('bids', 'bids', [existing], [existing, { id: 'b2' }])
    expect(ops).toEqual([])
    const voided = diffSlice('bids', 'bids', [existing], [{ ...existing, status: 'void' }])
    expect(voided.map((o) => o.row.id)).toEqual(['b1'])
  })
  it('uses composite keys for rows without an id', () => {
    const w = { buyerId: 'u', catalogueId: 'c' }
    expect(diffSlice('watchlist', 'watchlist', [w], [])[0].op).toBe('delete')
    expect(diffSlice('watchlist', 'watchlist', [], [w])[0].op).toBe('upsert')
  })
})

describe('isReadOnlyFor', () => {
  it('keeps buyers off lots and wallets, sellers off wallets, guests off everything', () => {
    expect(isReadOnlyFor('lots', 'buyer')).toBe(true)
    expect(isReadOnlyFor('wallets', 'buyer')).toBe(true)
    expect(isReadOnlyFor('lots', 'seller')).toBe(false)
    expect(isReadOnlyFor('wallets', 'seller')).toBe(true)
    expect(isReadOnlyFor('wallets', 'finance_admin')).toBe(false)
    expect(isReadOnlyFor('disputes', 'guest')).toBe(true)
    expect(isReadOnlyFor('lots', 'auction_manager')).toBe(false)
  })
})

describe('rollbackSlices', () => {
  const op = (o: Partial<QueuedOp> & Pick<QueuedOp, 'op' | 'row'>): QueuedOp => ({ entity: 'depositClaims', slice: 'depositClaims', ...o })
  it('removes a row that was inserted, restores one that was edited, re-adds one that was deleted', () => {
    const edited = { id: 'e', n: 1 }
    const state = { depositClaims: [{ id: 'new' }, { id: 'e', n: 2 }] }
    const out = rollbackSlices(state, [
      op({ op: 'upsert', row: { id: 'new' } }),
      op({ op: 'upsert', row: { id: 'e', n: 2 }, prev: edited }),
      op({ op: 'delete', row: { id: 'gone' }, prev: { id: 'gone' } }),
    ])
    expect(out.depositClaims.map((r) => r.id).sort()).toEqual(['e', 'gone'])
    expect(out.depositClaims.find((r) => r.id === 'e')).toBe(edited)
  })
  it('two edits to one row land back on the original', () => {
    const original = { id: 'x', n: 0 }
    const out = rollbackSlices({ depositClaims: [{ id: 'x', n: 2 }] }, [
      op({ op: 'upsert', row: { id: 'x', n: 1 }, prev: original }),
      op({ op: 'upsert', row: { id: 'x', n: 2 }, prev: { id: 'x', n: 1 } }),
    ])
    expect(out.depositClaims[0]).toBe(original)
  })
})

/* -------------------------- the queue, end to end -------------------------- */

describe('persistence queue', () => {
  const calls: Array<{ path: string; body: unknown }> = []
  type ApiErrorCtor = typeof import('../../src/api/client').ApiError
  let respond: (path: string, E: ApiErrorCtor) => unknown = () => ({ ok: true })

  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    calls.length = 0
    vi.doMock('../../src/api/client', async (importOriginal) => {
      const real = await importOriginal<typeof import('../../src/api/client')>()
      return {
        ...real,
        apiPost: vi.fn(async (path: string, body: unknown) => {
          calls.push({ path, body })
          const r = respond(path, real.ApiError)
          if (r instanceof Error) throw r
          return r
        }),
      }
    })
  })
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.doUnmock('../../src/api/client') })

  async function boot() {
    const { useStore } = await import('../../src/store/store')
    const { startPersistence } = await import('../../src/api/persist')
    const stop = startPersistence()
    useStore.setState({ role: 'finance_admin' } as never)
    return { useStore, stop }
  }
  const announce = (title: string) => ({
    id: `an-${title}`, scope: 'all', title, body: 'b', at: new Date().toISOString(), severity: 'info',
  })

  it('FB-054 — a refusal (403) is undone on screen, reported, and sent exactly once', async () => {
    respond = (_p, E) => new E('Your role cannot change announcements', 403, 'forbidden')
    const { useStore, stop } = await boot()
    const before = useStore.getState().announcements.length
    useStore.setState({ announcements: [announce('x'), ...useStore.getState().announcements] } as never)
    await vi.advanceTimersByTimeAsync(200)
    expect(calls.filter((c) => c.path === '/api/mutate')).toHaveLength(1)
    /* the toast is on screen right after the refusal (it dismisses itself later) */
    expect(useStore.getState().toasts.some((t) => t.title === 'Your change was not saved')).toBe(true)
    expect(useStore.getState().announcements).toHaveLength(before)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(calls.filter((c) => c.path === '/api/mutate')).toHaveLength(1)
    stop()
  })

  it('FB-036 — a server error (500) is retried with back-off, never faster than 1 s apart', async () => {
    respond = (_p, E) => new E('boom', 500)
    vi.spyOn(Math, 'random').mockReturnValue(1) // jitter at its maximum: waits of 1 s, 2 s, 4 s
    const { useStore, stop } = await boot()
    useStore.setState({ announcements: [announce('y'), ...useStore.getState().announcements] } as never)
    await vi.advanceTimersByTimeAsync(130)
    expect(calls).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(400)
    expect(calls).toHaveLength(1) // not hammering
    await vi.advanceTimersByTimeAsync(1_200)
    expect(calls).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(900)
    expect(calls).toHaveLength(2) // the second wait (>= 1 s) has not elapsed yet
    // success drains the queue and stops
    respond = () => ({ ok: true })
    await vi.advanceTimersByTimeAsync(5_000)
    expect(calls.length).toBeGreaterThanOrEqual(3)
    const settled = calls.length
    await vi.advanceTimersByTimeAsync(60_000)
    expect(calls).toHaveLength(settled)
    expect(useStore.getState().announcements.some((a) => a.id === 'an-y')).toBe(true)
    stop()
  })

  it('FB-054 — a buyer\'s own bid produces no write at all (the server places bids)', async () => {
    respond = () => ({ ok: true })
    const { useStore, stop } = await boot()
    useStore.setState({ role: 'buyer' } as never)
    const s = useStore.getState()
    const lot = s.lots[0]
    useStore.setState({
      bids: [...s.bids, { id: 'bid-local', lotId: lot.id, catalogueId: lot.catalogueId, bidderId: 'u-buyer-9', rate: 1, at: new Date().toISOString(), type: 'manual', status: 'valid' }],
      lots: s.lots.map((l) => (l.id === lot.id ? { ...l, currentRate: 1, bidCount: l.bidCount + 1 } : l)),
    } as never)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(calls.filter((c) => c.path === '/api/mutate')).toHaveLength(0)
    stop()
  })

  const invoice = (id: string, extra: Record<string, unknown> = {}) => ({
    id, number: 'FB/INV/26/9999', kind: 'buyer_invoice', partyId: 'u-buyer-1', catalogueId: 'cat-1', lotId: 'lot-1', doId: 'do-1',
    issuedAt: new Date().toISOString(), issuedBy: 'u-fin-1', taxable: 1, gst: 1, tcs: 99_999_999, total: 100_000_001, status: 'issued', ...extra,
  })

  it('FB-053 — a new invoice is sent to the invoice service (never /api/mutate) and replaced by the server\'s version', async () => {
    respond = (path) => (path === '/api/invoices'
      ? { id: 'inv-new', number: 'FB/INV/26/1001', taxable: 300000, gst: 54000, tcs: 3000, total: 357000, status: 'issued' }
      : { ok: true })
    const { useStore, stop } = await boot()
    useStore.setState({ invoices: [invoice('inv-new'), ...useStore.getState().invoices] } as never)
    await vi.advanceTimersByTimeAsync(300)
    expect(calls.filter((c) => c.path === '/api/mutate')).toHaveLength(0)
    const sent = calls.find((c) => c.path === '/api/invoices')!
    expect((sent.body as Record<string, unknown>).id).toBe('inv-new')
    expect((sent.body as Record<string, unknown>).doId).toBe('do-1')
    expect(Object.keys(sent.body as object)).not.toContain('gst')       // amounts are the server's to decide
    expect(Object.keys(sent.body as object)).not.toContain('tcs')
    const row = useStore.getState().invoices.find((i) => i.id === 'inv-new')!
    expect(row.number).toBe('FB/INV/26/1001')
    expect(row.total).toBe(357000)
    stop()
  })

  it('FB-053 — an invoice the server refuses is taken back off the screen, with a message', async () => {
    respond = (_p, E) => new E('A live invoice already exists for this order', 409, 'invoice_exists')
    const { useStore, stop } = await boot()
    const before = useStore.getState().invoices.length
    useStore.setState({ invoices: [invoice('inv-dup'), ...useStore.getState().invoices] } as never)
    await vi.advanceTimersByTimeAsync(300)
    expect(useStore.getState().invoices).toHaveLength(before)
    expect(useStore.getState().toasts.some((t) => t.title === 'Your change was not saved')).toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(calls.filter((c) => c.path === '/api/invoices')).toHaveLength(1)
    stop()
  })

  it('FB-053 — cancelling and reissuing use their own endpoints', async () => {
    respond = () => ({ id: 'x', status: 'issued', number: 'n', total: 1 })
    const { useStore, stop } = await boot()
    const existing = invoice('inv-old')
    useStore.setState({ invoices: [existing, ...useStore.getState().invoices] } as never)
    await vi.advanceTimersByTimeAsync(300)
    calls.length = 0
    useStore.setState({ invoices: useStore.getState().invoices.map((i) => (i.id === 'inv-old' ? { ...i, status: 'cancelled', note: 'wrong party' } : i)) } as never)
    await vi.advanceTimersByTimeAsync(300)
    expect(calls.map((c) => c.path)).toEqual(['/api/invoices/inv-old/cancel'])
    calls.length = 0
    useStore.setState({
      invoices: [invoice('inv-re', { supersedesId: 'inv-old', note: 'fix GSTIN' }),
        ...useStore.getState().invoices.map((i) => (i.id === 'inv-old' ? { ...i, status: 'superseded' } : i))],
    } as never)
    await vi.advanceTimersByTimeAsync(300)
    expect(calls.map((c) => c.path)).toEqual(['/api/invoices/inv-old/reissue'])
    stop()
  })
})
