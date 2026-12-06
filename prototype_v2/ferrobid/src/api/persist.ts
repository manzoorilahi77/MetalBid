/* ---------------------------------------------------------------------------
   Store persistence.

   The store holds 127 mutating actions and all of the business logic behind
   them. Rather than rewrite each one to call an endpoint — 127 call sites to
   add, and two copies of every rule to keep in step — this subscribes to the
   store once, works out which rows each action changed, and sends them.

   How the diff works: every action updates immutably (`lots.map(l => l.id === id
   ? {...l, status} : l)`), so a changed row is a NEW object and every untouched
   row keeps its identity. Comparing by reference therefore finds exactly the
   rows an action touched, in one pass, without deep-comparing 1290 lots.

   Writes are batched on a microtask-plus-debounce so one user action produces
   one request even when it touches five slices, and failures surface through
   `usePersistStatus` rather than silently dropping — a write that did not land
   must not look like one that did.

   Two paths are NOT persisted here, because the server owns them and computes
   its own answer: placing a bid and funding EMD. They are called directly (see
   placeBidRemote / fundEmdRemote below) and their results flow back into the
   store, which the diff then sees as already-saved. `SERVER_OWNED` marks the
   fields the diff must not fight the server over.
--------------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { useStore } from '../store/store'
import { ApiError, apiPost } from './client'
import {
  backoffDelay, classifyError, diffSlice, isReadOnlyFor, rollbackSlices,
  type QueuedOp, type Row,
} from './persistCore'

/* Store slice -> the entity name the server registry knows it by. Slices absent
   here are never persisted: `toasts`, `paused`, `now`, `theme` and the rest are
   session state, not records. */
const ENTITY_OF_SLICE: Record<string, string> = {
  lots: 'lots',
  catalogues: 'catalogues',
  bids: 'bids',
  users: 'users',
  deliveryOrders: 'deliveryOrders',
  inspectionReports: 'inspectionReports',
  notifications: 'notifications',
  disputes: 'disputes',
  bankAccounts: 'bankAccounts',
  companyBankAccounts: 'companyBankAccounts',
  depositClaims: 'depositClaims',
  withdrawalRequests: 'withdrawalRequests',
  refundRequests: 'refundRequests',
  emdForfeitures: 'emdForfeitures',
  invoices: 'invoices',
  bankStatementLines: 'bankStatementLines',
  commissionSettlements: 'commissionSettlements',
  ceoApprovals: 'ceoApprovals',
  cancellationRequests: 'cancellationRequests',
  bidVoidRequests: 'bidVoidRequests',
  resultConfirmations: 'resultConfirmations',
  staReferrals: 'staReferrals',
  emdExemptionRequests: 'emdExemptionRequests',
  announcements: 'announcements',
  auditEvents: 'auditEvents',
  inspectionSlots: 'inspectionSlots',
  demandDrafts: 'demandDrafts',
  termsSets: 'termsSets',
  autoBids: 'autoBids',
  watchlist: 'watchlist',
  actionReviews: 'actionReviews',
  handoverNotes: 'handoverNotes',
  contentDrafts: 'contentDrafts',
  passwordResets: 'passwordResets',
  roleRegistry: 'roleRegistry',
  pageRegistry: 'pageRegistry',
  structuralChanges: 'structuralChanges',
  masterCategories: 'masterCategories',
  masterUoms: 'masterUoms',
  masterYards: 'masterYards',
  testimonials: 'testimonials',
}

/** Settings that are single documents rather than rows. */
const SETTING_SLICES = ['financeConfig', 'withdrawalWindow', 'ceoDelegation'] as const

type Op = { entity: string; op: 'upsert' | 'delete'; row: Row }

/* --------------------------- queue and flush ------------------------------ */

type Queued<T> = { value: T; prev: T | undefined }

let queue: QueuedOp[] = []
let walletQueue = new Map<string, Row>()
let selectionQueue = new Map<string, Queued<Row>>()
let settingQueue = new Map<string, Queued<unknown>>()
let timer: ReturnType<typeof setTimeout> | null = null
let inFlight = false
let attempt = 0

type Status = {
  pending: number
  /** Why the last attempt could not reach the server; the change is kept and retried. */
  failed: string | null
  /** The last change the server refused. It was undone and will not be retried. */
  rejected: string | null
  savedAt: string | null
}
let status: Status = { pending: 0, failed: null, rejected: null, savedAt: null }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

const setStatus = (next: Partial<Status>) => {
  status = { ...status, ...next }
  emit()
}

const pendingCount = () => queue.length + walletQueue.size + selectionQueue.size + settingQueue.size

/* Through apiPost, not a bare fetch: every write needs the Authorization
   header, and a write that arrives without one is now a 401 rather than an
   anonymous mutation the server used to accept. apiPost also handles the
   single-flight refresh, so a batch that lands exactly as the access token
   expires is retried rather than lost. */
async function post(path: string, body: unknown): Promise<void> {
  await apiPost<unknown>(path, body)
}

const wire = (ops: QueuedOp[]): Op[] => ops.map(({ entity, op, row }) => ({ entity, op, row }))

/** Undo a refused change on screen so the page matches what the server holds,
 *  and say so. The change is not retried: the server will say no again. */
function reject(message: string, undo: () => void) {
  undo()
  setStatus({ rejected: message, pending: pendingCount() })
  const toast = (useStore.getState() as unknown as {
    pushToast?: (t: { kind: string; title: string; body?: string }) => void
  }).pushToast
  toast?.({ kind: 'danger', title: 'Your change was not saved', body: message })
}

/* Invoices are issued by the server (FB-053): the number, the tax and the totals
   are its to decide, so an invoice change never goes through /api/mutate. The
   store's optimistic row is replaced by the server's version once it answers. */
type InvoiceDto = Row & { id: string }

async function sendInvoiceOp(o: QueuedOp): Promise<InvoiceDto | null> {
  const r = o.row as Row & { id: string; status?: string; supersedesId?: string; note?: string }
  if (o.op === 'delete') return null
  if (!o.prev) {
    if (r.supersedesId) {
      return apiPost<InvoiceDto>(`/api/invoices/${encodeURIComponent(r.supersedesId)}/reissue`, { id: r.id, note: r.note })
    }
    return apiPost<InvoiceDto>('/api/invoices', {
      id: r.id, kind: r.kind, doId: r.doId, catalogueId: r.catalogueId, partyId: r.partyId, note: r.note,
    })
  }
  const was = (o.prev as Row & { status?: string }).status
  if (r.status === 'cancelled' && was === 'issued') {
    return apiPost<InvoiceDto>(`/api/invoices/${encodeURIComponent(r.id)}/cancel`, { note: r.note })
  }
  return null   // 'superseded' is the server's own doing when it processes the reissue
}

function applyInvoiceDto(dto: InvoiceDto) {
  hydrateStore((st) => ({
    invoices: (st.invoices as unknown as InvoiceDto[]).map((i) => (i.id === dto.id ? { ...i, ...dto } : i)),
  }) as never)
}

async function flushInvoices(list: QueuedOp[]): Promise<string | null> {
  for (let i = 0; i < list.length; i += 1) {
    try {
      const dto = await sendInvoiceOp(list[i])
      if (dto) applyInvoiceDto(dto)
    } catch (err) {
      if (classifyError(err) === 'transient') {
        queue = [...list.slice(i), ...queue]
        return err instanceof ApiError ? err.message : 'Could not save changes'
      }
      const bad = list[i]
      reject(err instanceof ApiError ? err.message : 'The server refused the change', () =>
        hydrateStore(() => rollbackSlices(useStore.getState() as unknown as Record<string, unknown>, [bad]) as never))
    }
  }
  return null
}

async function flush(): Promise<void> {
  if (inFlight) return
  const all = queue
  const invoiceOps = all.filter((o) => o.entity === 'invoices')
  const ops = all.filter((o) => o.entity !== 'invoices')
  const wallets = [...walletQueue.values()]
  const selections = [...selectionQueue.values()]
  const settings = [...settingQueue.entries()]
  if (!all.length && !wallets.length && !selections.length && !settings.length) return

  queue = []
  walletQueue = new Map()
  selectionQueue = new Map()
  settingQueue = new Map()
  inFlight = true
  setStatus({ pending: all.length + wallets.length + selections.length + settings.length })

  /* Each group is settled on its own: a refusal in one must not discard or
     re-send the others. */
  let transient: string | null = null
  const hold = (err: unknown) => {
    transient = err instanceof ApiError ? err.message : 'Could not save changes'
  }

  try {
    if (ops.length) {
      try {
        await post('/api/mutate', { ops: wire(ops) })
      } catch (err) {
        if (classifyError(err) === 'transient') { queue = [...ops, ...queue]; hold(err) }
        else {
          reject(err instanceof ApiError ? err.message : 'The server refused the change', () =>
            hydrateStore(() => rollbackSlices(useStore.getState() as unknown as Record<string, unknown>, ops) as never))
        }
      }
    }
    /* After the batch, so a settlement confirmed in the same moment is on the
       server before its receipt is asked for. */
    if (invoiceOps.length) {
      const held = await flushInvoices(invoiceOps)
      if (held) transient = held
    }
    for (const wallet of wallets) {
      try { await post('/api/wallets', wallet) } catch (err) {
        if (classifyError(err) === 'transient') { walletQueue.set(String(wallet.userId), wallet); hold(err) }
        else reject(err instanceof ApiError ? err.message : 'The server refused the change', () => {})
      }
    }
    for (const sel of selections) {
      try { await post('/api/selections', sel.value) } catch (err) {
        if (classifyError(err) === 'transient') { selectionQueue.set(`${sel.value.buyerId}|${sel.value.catalogueId}`, sel); hold(err) }
        else {
          reject(err instanceof ApiError ? err.message : 'The server refused the change', () =>
            hydrateStore((st) => ({
              selections: (st.selections as unknown as Row[]).flatMap((r) =>
                r.buyerId === sel.value.buyerId && r.catalogueId === sel.value.catalogueId
                  ? (sel.prev ? [sel.prev] : []) : [r]),
            }) as never))
        }
      }
    }
    for (const [key, item] of settings) {
      try { await post(`/api/settings/${key}`, { value: item.value }) } catch (err) {
        if (classifyError(err) === 'transient') { settingQueue.set(key, item); hold(err) }
        else {
          reject(err instanceof ApiError ? err.message : 'The server refused the change', () =>
            hydrateStore(() => ({ [key]: item.prev }) as never))
        }
      }
    }
  } finally {
    inFlight = false
    if (transient) {
      /* Wait, with back-off, instead of hammering a server that is down or
         rate-limiting: the next attempt is later, never sooner (FB-054). */
      setStatus({ pending: pendingCount(), failed: transient })
      attempt += 1
      scheduleRetry()
    } else {
      attempt = 0
      setStatus({ pending: pendingCount(), failed: null, savedAt: new Date().toISOString() })
      if (pendingCount() && !timer) schedule()
    }
  }
}

function schedule() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => { timer = null; void flush() }, 120)
}

function scheduleRetry() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => { timer = null; void flush() }, backoffDelay(attempt - 1))
}

/* ------------------------------ the wiring -------------------------------- */

let started = false

/** Begin persisting store changes. Called once, from main.tsx. */
export function startPersistence(): () => void {
  if (started) return () => {}
  started = true

  let previous = useStore.getState() as unknown as Record<string, unknown>

  const unsubscribe = useStore.subscribe((next) => {
    const state = next as unknown as Record<string, unknown>
    /* A hydration fetch replaces whole slices with the server's own rows. Diffing
       those would send every row straight back. `hydrating` is set around those
       updates by the api hooks. */
    if (!hydrating) {
      const role = String(state.role ?? 'guest')
      for (const slice of Object.keys(ENTITY_OF_SLICE)) {
        if (isReadOnlyFor(slice, role)) continue
        const ops = diffSlice(slice, ENTITY_OF_SLICE[slice], previous[slice] as Row[], state[slice] as Row[])
        if (ops.length) queue.push(...ops)
      }
      /* Wallets and selections have shapes the row diff cannot express. The
         server owns every wallet except the Finance desk's own bookings. */
      if (!isReadOnlyFor('wallets', role)) {
        const beforeWallets = (previous.wallets ?? []) as Row[]
        for (const w of (state.wallets ?? []) as Row[]) {
          if (!beforeWallets.includes(w)) walletQueue.set(String(w.userId), w)
        }
      }
      if (role !== 'guest' && role !== 'guest1' && role !== 'guest_buyer') {
        const beforeSelections = (previous.selections ?? []) as Row[]
        for (const sel of (state.selections ?? []) as Row[]) {
          if (!beforeSelections.includes(sel)) {
            const key = `${sel.buyerId}|${sel.catalogueId}`
            const prev = selectionQueue.get(key)?.prev
              ?? beforeSelections.find((b) => b.buyerId === sel.buyerId && b.catalogueId === sel.catalogueId)
            selectionQueue.set(key, { value: sel, prev })
          }
        }
        for (const key of SETTING_SLICES) {
          if (previous[key] !== state[key] && state[key] !== undefined) {
            settingQueue.set(key, { value: state[key], prev: settingQueue.get(key)?.prev ?? previous[key] })
          }
        }
      }
      if (pendingCount()) schedule()
    }
    previous = state
  })

  return () => { unsubscribe(); started = false }
}

/** Set while a hydration fetch is writing server rows into the store, so the
 *  diff does not echo them straight back. */
let hydrating = false
export function withoutPersisting<T>(apply: () => T): T {
  hydrating = true
  try { return apply() } finally { hydrating = false }
}

/** Apply a hydration fetch's rows to the store without the diff echoing them
 *  straight back to the server. Every use<Role>Data hook writes through this. */
type StoreState = ReturnType<typeof useStore.getState>
type StoreUpdate = Partial<StoreState> | ((state: StoreState) => Partial<StoreState>)

export function hydrateStore(updater: StoreUpdate): void {
  hydrating = true
  /* zustand's setState takes a partial; its exported type resolves to the full
     State here, so the cast is at the boundary rather than at every call site. */
  try {
    (useStore.setState as (u: unknown) => void)(updater)
    /* `currentUser` is a snapshot of a row in `users`, taken at sign-in. A
       hydration that merges a fresher copy of that row (the buyer endpoint
       returns the signed-in user's full profile; the home endpoint only their
       public columns) would otherwise leave the session reading the stale
       snapshot forever. Re-point it after every hydration. */
    const s = useStore.getState()
    if (s.currentUser) {
      const fresh = s.users.find((u) => u.id === s.currentUser?.id)
      if (fresh && fresh !== s.currentUser) {
        (useStore.setState as (u: unknown) => void)({ currentUser: fresh })
      }
    }
  } finally { hydrating = false }
}

/** Force a flush — used before the page unloads. */
export const flushNow = (): Promise<void> => flush()

/** Subscribe to save state, for the indicator in the header. */
export function usePersistStatus(): Status {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
    () => status,
    () => status,
  )
}

/* -------------------------- server-owned writes ---------------------------

   placeBid and fundEmd keep their synchronous contract — callers do
   `const res = placeBid(...)` and branch on `res.ok`, and the UI should not
   stall on a round trip before telling someone their bid landed.

   So the store's own logic still runs first and answers immediately, and the
   server is then asked to confirm against locked rows. Because both sides apply
   the same rules, a rejection means a genuine race — someone else's bid landed
   between the read and the write — and the optimistic change is rolled back with
   the server's reason shown. The server's answer always wins.
--------------------------------------------------------------------------- */

/* `any` on the payload is deliberate and matches what `res.json()` gave before:
   the three callers each spread a different server-shaped object into the store,
   and typing them properly means duplicating the server's DTOs here. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function postJson(
  path: string, body: unknown, headers?: Record<string, string>,
): Promise<{ ok: boolean; data: any }> {
  try {
    return { ok: true, data: await apiPost<unknown>(path, body, undefined, headers) }
  } catch (err) {
    /* A rejection here is usually the server disagreeing on the merits — a bid
       that lost a race, EMD over the balance — and the caller rolls the
       optimistic change back and shows this message. */
    return {
      ok: false,
      data: { message: err instanceof ApiError ? err.message : 'The server could not be reached' },
    }
  }
}

/** Replace the store's placeBid and fundEmd with versions that confirm against
 *  the server. Called once at startup, after the store module has initialised. */
export function installServerActions(): void {
  const store = useStore.getState() as unknown as Record<string, unknown>
  const localPlaceBid = store.placeBid as (
    lotId: string, rate: number, bidderId?: string, type?: string, confirmed?: boolean,
  ) => { ok: boolean; error?: string }
  const localFundEmd = store.fundEmd as (
    catalogueId: string, lotIds: string[], method: string,
  ) => boolean
  const pushToast = store.pushToast as (t: { kind: string; title: string; body?: string }) => void
  const refuse = (title: string, body?: string) => pushToast?.({ kind: 'danger', title, body })

  const placeBid = (lotId: string, rate: number, bidderId?: string, type = 'manual', confirmed = false) => {
    const before = useStore.getState()
    const priorLot = before.lots.find((l) => l.id === lotId)
    const priorBidIds = new Set(before.bids.map((b) => b.id))

    const local = localPlaceBid(lotId, rate, bidderId, type, confirmed)
    if (!local.ok) return local // the client's own rules already refused it

    const me = bidderId ?? useStore.getState().currentUser?.id
    void postJson('/api/bids', { lotId, bidderId: me, rate, type, confirmed }).then(({ ok, data }) => {
      if (ok) {
        /* Adopt the server's bid id and lot state in place of the optimistic
           ones, so both sides agree on what happened. */
        hydrateStore((s) => ({
          bids: s.bids.map((b) => (priorBidIds.has(b.id) ? b : { ...b, ...data.bid })),
          lots: s.lots.map((l) => (l.id === lotId ? { ...l, ...data.lot } : l)),
        }))
        return
      }
      /* Rejected: undo the optimistic bid and put the lot back as it was. */
      hydrateStore((s) => ({
        bids: s.bids.filter((b) => priorBidIds.has(b.id)),
        lots: s.lots.map((l) => (l.id === lotId && priorLot ? priorLot : l)),
      }))
      refuse('Your bid was not accepted', data.message)
    })

    return local
  }

  const fundEmd = (catalogueId: string, lotIds: string[], method: string) => {
    const before = useStore.getState()
    const me = before.currentUser?.id
    const priorWallet = before.wallets.find((w) => w.userId === me)
    const priorSelection = before.selections.find(
      (s) => s.buyerId === me && s.catalogueId === catalogueId)

    const ok = localFundEmd(catalogueId, lotIds, method)
    if (!ok || !me) return ok

    /* One key per user action: a retry of this request cannot lock the money twice. */
    const key = `emd-${crypto.randomUUID()}`
    void postJson('/api/emd/fund', { buyerId: me, catalogueId, lotIds, method }, { 'Idempotency-Key': key })
      .then(({ ok: accepted, data }) => {
        if (accepted) {
          const held = new Set<string>([...(data.funded ?? []), ...(data.skipped ?? [])])
          hydrateStore((s) => ({
            wallets: s.wallets.map((w) =>
              w.userId === me ? { ...w, balance: data.wallet.balance, emdLocked: data.wallet.emdLocked } : w),
            /* The server decides which lots are funded; mirror exactly that. */
            selections: s.selections.map((sel) =>
              sel.buyerId === me && sel.catalogueId === catalogueId
                ? { ...sel, emdFundedLotIds: [...new Set([...sel.emdFundedLotIds.filter((id) => !lotIds.includes(id)), ...[...held].filter((id) => lotIds.includes(id))])] }
                : sel),
          }))
          return
        }
        hydrateStore((s) => ({
          wallets: s.wallets.map((w) => (w.userId === me && priorWallet ? priorWallet : w)),
          selections: s.selections.map((sel) =>
            sel.buyerId === me && sel.catalogueId === catalogueId && priorSelection
              ? priorSelection : sel),
        }))
        refuse('EMD could not be funded', data.message)
      })

    return ok
  }

  /* `tick` drives the prototype's auction simulation: it advances the clock,
     runs competing-bidder bots and closes lots. That was the right device for a
     demo with no backend. With one, it is actively wrong — every open browser
     tab would write invented bot bids into the database and race the others to
     close the same lots. So the clock keeps running for the UI (countdowns,
     anti-snipe pressure) but nothing it changes is persisted.

     Auction lifecycle — closing a lot when its time expires — belongs to a
     server-side scheduler, not to whichever tab happens to be open. See the
     README. */
  const localTick = store.tick as () => void
  useStore.setState({ tick: () => withoutPersisting(localTick) } as never)

  useStore.setState({ placeBid, fundEmd } as never)
}
