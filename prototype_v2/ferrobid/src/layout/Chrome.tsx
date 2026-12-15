/* ---------------------------------------------------------------------------
   Marketplace chrome — the SAME sticky top-nav shell wraps every page
   (home, buyer, seller and all admin tiers). No left sidebars anywhere.
--------------------------------------------------------------------------- */
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell, ChevronDown, Gavel, Lock, LogOut, Mail, Menu, Moon, Search, Sun, User as UserIcon,
  Wallet as WalletIcon, X, LifeBuoy, FileText, SlidersHorizontal,
} from 'lucide-react'
import { ROLE_HOME, ROLE_LABEL, pageMatches, topNavFrom, useStore } from '../store/store'
import type { TopNavLink } from '../store/store'
import { useNavPages } from '../lib/useAccess'
import type { Role } from '../types'
import { inrCompact, relTime } from '../lib/format'
import { AppComingSoonModal, Avatar, Chip, cx } from '../components/ui'
import { TimeTravelButton } from '../components/TimeTravelModal'
import { useBidroomGate } from '../components/BidroomGate'
import { GuestPreviewBanner, GuestWalletChip, useGuestGate } from '../components/GuestGate'
import { ImpersonationBanner } from '../components/ImpersonationBanner'

/* The shipped menu now lives in ./nav, and the store seeds its page registry
   from it. Chrome renders the registry — which the Super Admin's Page manager
   edits — rather than the defaults, so the two can't drift. Re-exported here
   because every existing caller imports NAV_BY_ROLE from this file. */
export { NAV_BY_ROLE } from './nav'
export type { NavItem } from './nav'

/* The same lock-up the public homepage nav and footer use, so the brand does
   not change shape when a visitor signs in. Two files rather than one plus a
   CSS filter: the wordmark flips black -> white for dark mode but the ember
   shield must stay ember, and `invert` would take the orange to blue.
   public/ assets need BASE_URL or they 404 when served from a sub-path. */
function Logo({ imgClass = 'h-9' }: { imgClass?: string }) {
  const role = useStore((s) => s.role)
  return (
    <Link to={ROLE_HOME[role]} className="flex items-center shrink-0" aria-label="ferroBid home">
      <img
        src={`${import.meta.env.BASE_URL}headericon.png`}
        alt=""
        className={`${imgClass} w-auto object-contain dark:hidden`}
      />
      <img
        src={`${import.meta.env.BASE_URL}footericon.png`}
        alt=""
        className={`${imgClass} w-auto object-contain hidden dark:block`}
      />
    </Link>
  )
}

/* ------------------------- dropdown helper ------------------------------ */
function useClickAway(onAway: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const fn = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onAway()
    }
    document.addEventListener('mousedown', fn)
    return () => document.removeEventListener('mousedown', fn)
  }, [onAway])
  return ref
}

function NotificationBell() {
  const me = useStore((s) => s.currentUser)
  const notifications = useStore((s) => s.notifications)
  const markRead = useStore((s) => s.markNotificationsRead)
  const [open, setOpen] = useState(false)
  const ref = useClickAway(() => setOpen(false))
  const nav = useNavigate()
  const mine = notifications.filter((n) => n.userId === null || n.userId === me?.id).slice(0, 12)
  const unread = mine.filter((n) => !n.read).length
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`}
        className="relative size-9 rounded-xl grid place-items-center text-ink-muted hover:bg-surface-2 hover:text-ink">
        <Bell size={18} />
        {unread > 0 && <span className="num absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-ember text-white text-[10px] font-bold grid place-items-center">{unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-11 card shadow-xl w-[min(92vw,380px)] z-50 animate-toast-in overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-line">
            <span className="font-bold text-sm">Notifications</span>
            {unread > 0 && <button onClick={markRead} className="text-xs font-semibold text-steel hover:underline">Mark all read</button>}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {mine.length === 0 && <div className="p-6 text-center text-sm text-ink-faint">Nothing yet.</div>}
            {mine.map((n) => (
              <button key={n.id}
                onClick={() => { if (n.href) nav(n.href); setOpen(false) }}
                className={cx('w-full text-left px-4 py-3 border-b border-line last:border-0 hover:bg-surface-2 flex gap-2.5',
                  !n.read && 'bg-ember-soft/30')}>
                <span className={cx('mt-1.5 size-1.5 rounded-full shrink-0', !n.read ? 'bg-ember' : 'bg-transparent')} />
                <span>
                  <span className="block text-sm font-semibold leading-snug">{n.title}</span>
                  <span className="block text-xs text-ink-muted leading-snug mt-0.5">{n.body}</span>
                  <span className="block text-[11px] text-ink-faint mt-1">{relTime(n.at, Date.now())}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ProfileMenu() {
  const me = useStore((s) => s.currentUser)
  const role = useStore((s) => s.role)
  const logout = useStore((s) => s.logout)
  const impersonatedBy = useStore((s) => s.impersonatedBy)
  const endImpersonation = useStore((s) => s.endImpersonation)
  const [open, setOpen] = useState(false)
  const ref = useClickAway(() => setOpen(false))
  const nav = useNavigate()
  if (!me) {
    return <Link to="/login" className="h-9 px-4 rounded-xl bg-ember text-white text-sm font-semibold inline-flex items-center hover:bg-ember-strong">Sign in</Link>
  }
  const items = [
    { icon: <UserIcon size={15} />, label: 'Profile & settings', to: '/profile' },
    { icon: <SlidersHorizontal size={15} />, label: 'Notification preferences', to: '/settings/notifications' },
    { icon: <LifeBuoy size={15} />, label: 'Help & disputes', to: '/help' },
    { icon: <FileText size={15} />, label: 'Terms & privacy', to: '/legal' },
  ]
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 rounded-xl p-1 pr-2 hover:bg-surface-2" aria-label="Profile menu">
        <Avatar name={me.name} hue={me.avatarHue} size={30} />
        <ChevronDown size={14} className="text-ink-faint" />
      </button>
      {open && (
        <div className="absolute right-0 top-11 card shadow-xl w-64 z-50 animate-toast-in overflow-hidden">
          <div className="px-4 py-3 border-b border-line">
            <div className="font-bold text-sm">{me.name}</div>
            <div className="text-xs text-ink-muted">{me.firm}</div>
            <Chip tone="steel" className="mt-1.5">{ROLE_LABEL[role]}</Chip>
          </div>
          <div className="p-1.5">
            {items.map((it) => (
              <button key={it.to} onClick={() => { nav(it.to); setOpen(false) }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium text-ink hover:bg-surface-2">
                {it.icon} {it.label}
              </button>
            ))}
            {/* `/home/auth` — the public site's own sign-in page — not `/`.
                Signing out at `/` lands on the marketing homepage (Guest1Gate
                normalizes a bare root to `#/home`), which is a step away from
                the one thing someone who just signed out is most likely to want
                next. The manager router has no `/home/*` route: pushing it is
                what hands the screen to the isolated Guest1 app, which then
                matches `/auth` under its own `basename="/home"`.

                While viewing as someone else, "Sign out" means ending that —
                not signing the admin out of their own desk — so it hands them
                back to the account they were working from (see
                ImpersonationBanner's "Back to my account") and returns them to
                the roster they launched "Log in as" from, rather than dumping
                them at the public sign-in page. */}
            <button onClick={() => {
              setOpen(false)
              if (impersonatedBy) { void endImpersonation(); nav('/admin/users') }
              else { logout(); nav('/home/auth') }
            }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium text-danger hover:bg-danger-soft">
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  )
}


/** One link on the sticky top bar.
 *
 *  A standalone page keeps NavLink's own matching, including the `end` rules a
 *  few routes have always needed. A category is a link to its first page that
 *  stays lit for every page inside it — click it and the strip below fills with
 *  that category's screens, which is the whole two-level menu in one gesture. */
function TopNavLinkView({ link, role, pathname }: { link: TopNavLink; role: Role; pathname: string }) {
  const { isGuest, open } = useGuestGate()
  const cls = (active: boolean) =>
    cx('h-9 px-3 rounded-lg text-sm font-semibold inline-flex items-center whitespace-nowrap transition-colors',
      active ? 'text-ember-strong bg-ember-soft/70' : 'text-ink-muted hover:text-ink hover:bg-surface-2')
  /* On the guest tour a locked entry is a subscription prompt, not a link —
     following it would only land them on an empty signed-in screen. */
  if (isGuest && link.pages.some((p) => p.locked)) {
    return (
      <button onClick={() => open('page')} className={cx(cls(false), 'gap-1.5')}>
        {link.label} <Lock size={12} className="text-ink-faint" />
      </button>
    )
  }
  if (link.standalone) {
    return (
      <NavLink to={link.to} end={link.to === ROLE_HOME[role] || link.to === '/browse' || link.to === '/buyermarketplace'}
        className={({ isActive }) => cls(isActive)}>
        {link.label}
      </NavLink>
    )
  }
  return (
    <NavLink to={link.to} className={() => cls(link.pages.some((p) => pageMatches(p, pathname)))}>
      {link.label}
    </NavLink>
  )
}

function TopNav() {
  const role = useStore((s) => s.role)
  const pages = useNavPages()
  const me = useStore((s) => s.currentUser)
  const wallets = useStore((s) => s.wallets)
  const theme = useStore((s) => s.theme)
  const toggleTheme = useStore((s) => s.toggleTheme)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [q, setQ] = useState('')
  const nav = useNavigate()
  const location = useLocation()
  useEffect(() => setMobileOpen(false), [location.pathname])

  const { openBidNow } = useBidroomGate()
  const { isGuest, open: openSubscribe } = useGuestGate()

  /* The registry, not the shipped defaults — a tab renamed or hidden in Page
     manager changes this bar immediately. */
  const links = topNavFrom(pages, role)
  const wallet = wallets.find((w) => w.userId === me?.id)
  const showWallet = role === 'buyer' || role === 'seller'
  /* The shortcut straight into a live auction — buyers only, wherever they are.
     A guest gets the same slot, pointed at the subscription instead: the fastest
     way to explain what the tour is missing is to leave the button where it is. */
  const showBidNow = role === 'buyer' && !!me

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (!q.trim()) return
    const dest = role === 'buyer' ? '/buyermarketplace' : '/browse'
    nav(`${dest}?q=${encodeURIComponent(q.trim())}`)
  }

  return (
    <header className="sticky top-0 z-40 bg-canvas/90 backdrop-blur border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-3">
        <button className="lg:hidden p-2 -ml-2 text-ink-muted" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Menu">
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <Logo />
        <nav className="hidden lg:flex items-center gap-0.5 ml-4">
          {links.map((l) => (
            <TopNavLinkView key={l.key} link={l} role={role} pathname={location.pathname} />
          ))}
        </nav>
        <form onSubmit={submitSearch} className="ml-auto hidden md:flex items-center relative">
          <Search size={15} className="absolute left-3 text-ink-faint pointer-events-none" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search catalogues…"
            className="h-9 w-40 xl:w-52 pl-9 pr-3 rounded-xl bg-surface-2 border border-line text-sm placeholder:text-ink-faint focus:outline-2 focus:outline-ember/50 focus:bg-surface" />
        </form>
        {showBidNow && (
          <button onClick={openBidNow} title="Pick a live auction and go straight to its bidding room"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-ember text-white text-[13px] font-bold hover:bg-ember-strong whitespace-nowrap shrink-0">
            <Gavel size={15} /> Bid Now
          </button>
        )}
        {isGuest && (
          <button onClick={() => openSubscribe('bid')} title="Subscribe to take part in a sale"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-ember text-white text-[13px] font-bold hover:bg-ember-strong whitespace-nowrap shrink-0">
            <Gavel size={15} /> Subscribe to bid
          </button>
        )}
        {/* A guest has no account, so the wallet reads as struck-out rather than
            zeroed — zeroes would claim a balance they do not have. */}
        {isGuest && <GuestWalletChip className="hidden sm:inline-flex" />}
        {showWallet && wallet && (
          <Link to="/buyer/wallet" className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-surface-2 border border-line hover:border-line-strong whitespace-nowrap shrink-0" title="Wallet & EMD">
            <WalletIcon size={14} className="text-ember" />
            <span className="num text-[13px] font-bold">{inrCompact(wallet.balance)}</span>
            <span className="num text-[11px] text-ink-faint hidden xl:inline">·&nbsp;EMD {inrCompact(wallet.emdLocked)}</span>
          </Link>
        )}
        <button onClick={toggleTheme} className="size-9 rounded-xl grid place-items-center text-ink-muted hover:bg-surface-2 hover:text-ink" aria-label="Toggle theme">
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <TimeTravelButton />
        {me && <NotificationBell />}
        <ProfileMenu />
      </div>
      {mobileOpen && (
        <nav className="lg:hidden border-t border-line bg-surface px-4 py-3 space-y-1 animate-fade-up">
          <form onSubmit={submitSearch} className="relative mb-2">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search catalogues, lots…"
              className="h-10 w-full pl-9 pr-3 rounded-xl bg-surface-2 border border-line text-sm" />
          </form>
          {/* Mobile has no room for two rows of nav, so a category lists the
              pages inside it rather than standing in for them. */}
          {links.map((l) => (l.standalone ? (
            isGuest && l.pages.some((p) => p.locked) ? (
              <button key={l.key} onClick={() => openSubscribe('page')}
                className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-ink-muted flex items-center gap-1.5">
                {l.label} <Lock size={12} className="text-ink-faint" />
              </button>
            ) : (
              <NavLink key={l.key} to={l.to}
                className={({ isActive }) => cx('block px-3 py-2.5 rounded-lg text-sm font-semibold',
                  isActive ? 'text-ember-strong bg-ember-soft/70' : 'text-ink-muted')}>
                {l.label}
              </NavLink>
            )
          ) : (
            <div key={l.key} className="pt-2">
              <div className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-faint">{l.label}</div>
              {l.pages.map((p) => (isGuest && p.locked ? (
                <button key={p.to} onClick={() => openSubscribe('page')}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm font-semibold text-ink-muted flex items-center gap-1.5">
                  {p.subLabel ?? p.label} <Lock size={12} className="text-ink-faint" />
                </button>
              ) : (
                <NavLink key={p.to} to={p.to} end={p.end}
                  className={() => cx('block px-3 py-2 rounded-lg text-sm font-semibold',
                    pageMatches(p, location.pathname) ? 'text-ember-strong bg-ember-soft/70' : 'text-ink-muted')}>
                  {p.subLabel ?? p.label}
                </NavLink>
              )))}
            </div>
          )))}
          {isGuest && <div className="pt-2"><GuestWalletChip className="w-full justify-start" /></div>}
        </nav>
      )}
    </header>
  )
}

/* --------------------------------- Footer ---------------------------------- */
/** The public homepage's (guest1, #/home) footer. guest1 ships its own isolated
 *  CSS that is disabled outside guest1 (see Guest1Gate), so its markup cannot be
 *  reused verbatim here; this restates its measurements — column widths, 12px
 *  headings, 11px links, the legal row under the tagline, the black store
 *  badges — in Chrome's Tailwind tokens so the two footers read as one.
 *  Guest1-only destinations (calendar, pricing, about-us, …) link out via native
 *  <a href="#/home/…"> rather than <Link>, since those routes live in guest1's
 *  own HashRouter, not this app's. */
const FOOTER_HEADING = 'text-xs font-semibold leading-[1.2] text-ink mb-4'
const FOOTER_LIST = 'flex flex-col gap-2.5'
const FOOTER_LINK = 'inline-block text-[11px] text-ink-muted hover:text-ink transition-colors'

function FooterColumn({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div>
      <h4 className={FOOTER_HEADING}>{title}</h4>
      <ul className={FOOTER_LIST}>
        {links.map((l) => (
          <li key={l.href}><a href={l.href} className={FOOTER_LINK}>{l.label}</a></li>
        ))}
      </ul>
    </div>
  )
}

const STORE_BADGE = 'flex-none flex items-center bg-black border border-[#333] rounded-md px-2 py-1 cursor-pointer hover:border-white/40 transition-colors'

function HomeFooter() {
  const [appModalOpen, setAppModalOpen] = useState(false)
  const year = new Date().getFullYear()
  const base = import.meta.env.BASE_URL
  return (
    <footer className="border-t border-line mt-16 bg-surface pt-8 pb-6 leading-normal">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[1.9fr_repeat(4,minmax(0,1fr))_1.4fr] items-start gap-x-6 gap-y-8 mb-8">
          <div className="col-span-2 sm:col-span-3 lg:col-span-1">
            <div className="-ml-2"><Logo imgClass="h-10" /></div>
            <p className="text-[11px] font-semibold text-ink-muted mt-2">India's Trusted Digital Metal Auction Platform</p>
            <div className="flex flex-wrap gap-4 mt-3 text-[11px]">
              <a href="#/home/privacy" className="text-ink-muted hover:text-ink transition-colors">Privacy Policy</a>
              <a href="#/home/terms" className="text-ink-muted hover:text-ink transition-colors">Terms and Conditions</a>
            </div>
          </div>
          <FooterColumn title="Marketplace" links={[
            { href: '#/home/marketplace', label: 'Browse All Auctions' },
            { href: '#/home/calendar', label: 'Auction Calendar' },
            { href: '#/home/pricing', label: 'Pricing & Plans' },
          ]} />
          <FooterColumn title="Company" links={[
            { href: '#/home/about-us', label: 'About Us' },
            { href: '#/home/how-it-works', label: 'How it works' },
            { href: '#/home/contact', label: 'Contact Us' },
          ]} />
          <FooterColumn title="Resources" links={[
            { href: '#/home/blog', label: 'Blog' },
            { href: '#/home/knowledge-center', label: 'Knowledge Center' },
            { href: '#/home/market-reports', label: 'Market Reports' },
          ]} />
          <FooterColumn title="Support" links={[
            { href: '#/home/help-center', label: 'Help Center' },
            { href: '#/home/faqs', label: 'Help & FAQs' },
            { href: '#/home/grievance', label: 'Grievance Redressal' },
          ]} />
          <div>
            <h4 className={FOOTER_HEADING}>Download App</h4>
            <div className="flex flex-wrap gap-2">
              {/* Vite doesn't rewrite string-literal src paths, so public/ assets
                  need BASE_URL or they 404 when served from a sub-path (GitHub Pages). */}
              <button type="button" onClick={() => setAppModalOpen(true)} aria-label="Get it on Google Play" className={STORE_BADGE}>
                <img src={`${base}badges/google-play.svg`} alt="" className="h-6 w-auto" />
              </button>
              <button type="button" onClick={() => setAppModalOpen(true)} aria-label="Download on the App Store" className={STORE_BADGE}>
                <img src={`${base}badges/app-store.svg`} alt="" className="h-6 w-auto" />
              </button>
            </div>
            <div className="flex items-center gap-4 mt-3 text-ink-muted">
              <a href="mailto:contact@ferrobid.in" aria-label="Email" className="hover:text-ember transition-colors"><Mail size={16} /></a>
              <a href="https://www.linkedin.com/company/ferrobid" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className="hover:text-ember transition-colors">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
                  <rect x="2" y="9" width="4" height="12" />
                  <circle cx="4" cy="4" r="2" />
                </svg>
              </a>
            </div>
          </div>
        </div>
        <div className="border-t border-line pt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span>© {year} ferroBid Technologies Pvt Ltd<a href={`${base}ppt/index.html#/deck/1`} target="_blank" rel="noopener noreferrer" aria-label="Presentation" title="Presentation" className="inline-block px-[9px] py-2 -mx-[9px] -my-2 text-[1.5em] font-extrabold leading-[0.5] text-inherit no-underline cursor-pointer">.</a></span>
          <span>GSTIN 27AAICF9021P1ZX · CIN U74999MH2024PTC431180</span>
        </div>
      </div>
      <AppComingSoonModal open={appModalOpen} onClose={() => setAppModalOpen(false)} />
    </footer>
  )
}

/** Every page inside the app shows the public homepage's footer, so the footer
 *  never changes as a user moves between the homepage and their own pages. */
function Footer() {
  return <HomeFooter />
}

/* ------------------------- contextual sub-nav ------------------------------ */
/** Secondary nav under the header for multi-section areas — never a sidebar.
 *
 *  For the five staff desks the top bar names the category and this strip holds
 *  the pages inside it, so a Sub Admin's eighteen screens arrive six at a time
 *  in the order the work happens. Every other role passes its whole menu here
 *  and gets the single flat strip it always had. */
export function SubNav({ items }: { items: { to: string; label: string; end?: boolean; locked?: boolean; activeMatch?: string[] }[] }) {
  const { pathname } = useLocation()
  const { isGuest, open: openSubscribe } = useGuestGate()
  /* A shared page (Browse, a catalogue) sits in no category, so there is no
     strip to show — the categories on the top bar are the way back. */
  if (items.length === 0) return null
  const base = 'h-11 px-3.5 text-[13px] inline-flex items-center gap-1.5 whitespace-nowrap border-b-[3px] -mb-px transition-colors'
  const idle = 'border-transparent font-semibold text-ink-muted hover:text-ink hover:bg-surface-2'
  return (
    <div className="border-b border-line bg-surface/60 sticky top-16 z-30 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto overflow-y-hidden">
        {items.map((it) => {
          const extraActive = it.activeMatch?.some((p) => pathname === p || pathname.startsWith(`${p}/`))
          /* `locked` means two different things by role. For a signed-in role it
             is read-only-once-you-are-there (Finance opening the Super Admin's
             fee config), so the tab still navigates. On the guest tour there is
             nothing behind it to read, so it becomes the subscription prompt. */
          if (isGuest && it.locked) {
            return (
              <button key={it.to} onClick={() => openSubscribe('page')} className={cx(base, idle, 'opacity-80')}
                title="Subscribe to unlock this page">
                {it.label}
                <Lock size={12} className="text-ink-faint" />
              </button>
            )
          }
          return (
            <NavLink key={it.to} to={it.to} end={it.end}
              className={({ isActive }) => cx(base,
                (isActive || extraActive) ? 'border-ember text-ember-strong font-bold bg-ember-soft/40' : idle)}>
              {it.label}
              {it.locked && <span className="text-ink-faint" title="Restricted for this role">🔒</span>}
            </NavLink>
          )
        })}
      </div>
    </div>
  )
}

/* --------------------------------- Shell ----------------------------------- */
export default function Chrome() {
  return (
    <div className="min-h-screen flex flex-col">
      <TopNav />
      {/* Renders nothing outside the "Browse as Guest" tour. */}
      <GuestPreviewBanner />
      {/* Renders nothing unless a Sub/Super Admin is signed in as this account. */}
      <ImpersonationBanner />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}

/** Standard full-width content container. */
export function Page({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cx('max-w-7xl mx-auto px-4 sm:px-6 py-8', className)}>{children}</div>
}
