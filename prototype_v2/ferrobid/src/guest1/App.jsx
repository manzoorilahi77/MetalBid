import React, { useRef, useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { motion, useInView, MotionConfig } from 'framer-motion';
import { 
  Search, ChevronDown, TrendingUp, TrendingDown,
  ArrowRight, ShieldCheck, FileCheck, Activity, Lock,
  Truck, HelpCircle, MapPin, CheckCircle, SearchCode,
  Bell, BarChart2, Mail, LayoutGrid, Zap, Droplet,
  ChevronLeft, ChevronRight, Menu,
  ShoppingBag, Package, ClipboardCheck, Check, X, Calendar, CalendarDays, Moon, Sun
} from 'lucide-react';
import indiaMapData from '@svg-maps/india';
import { Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom';
import { useCmsPage } from '../api/useCmsPage';
import Roles from './pages/Roles';
import Pricing from './pages/Pricing';
import AuctionCalendar from './pages/AuctionCalendar';
import { Marketplace } from './pages/Marketplace';
import { CatalogueDetail } from './pages/CatalogueDetail';
import { HowItWorks } from './pages/HowItWorks';
import { AboutUs } from './pages/AboutUs';
import { HowItWorksSection } from './components/HowItWorksSection';
import { WhyChooseSection } from './components/WhyChooseSection';
import { IndustryInsightsSection } from './components/IndustryInsightsSection';
import { TestimonialsSection } from './components/TestimonialsSection';
import { AnnouncementsSection } from './components/AnnouncementsSection';
import { WhatsAppCommunityModal } from './components/WhatsAppCommunityModal';
import { AppComingSoonModal } from './components/AppComingSoonModal';
import { HeroIllustration } from './components/hero/HeroIllustration';
import { Auth } from './pages/Auth';
import { useGuest1Theme } from './hooks/useGuest1Theme';
import { useStore } from '../store/store';
import { useNow } from '../lib/useTick';
import { countdown, inr } from '../lib/format';
import { forthcomingAuctions, liveActivityFeed } from './lib/marketplaceAdapter';
import { asset } from './utils/asset';
import './styles/auth.css';

/* Master switch for the WhatsApp community modal. Off for now — the modal and
   all its logic stay intact; flip this to `true` to bring it back. */
const SHOW_WHATSAPP_MODAL = false;

// Secondary footer pages are lazy-loaded to keep the main bundle lean.
const ContactUs = lazy(() => import('./pages/ContactUs'));
const FAQs = lazy(() => import('./pages/FAQs'));
const HelpCenter = lazy(() => import('./pages/HelpCenter'));
const Grievance = lazy(() => import('./pages/Grievance'));
const Blog = lazy(() => import('./pages/Blog'));
const BlogPost = lazy(() => import('./pages/BlogPost'));
const KnowledgeCenter = lazy(() => import('./pages/KnowledgeCenter'));
const MarketReports = lazy(() => import('./pages/MarketReports'));
// The two legal documents carry a lot of content and their own stylesheet;
// they are lazy for the same reason the pages above are.
/* The two halves of the subscription funnel — only reached from a Subscribe
   click, so they load on demand like the other secondary pages. */
const Subscribe = lazy(() => import('./pages/Subscribe'));
const Onboarding = lazy(() => import('./pages/Onboarding'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const TermsAndConditions = lazy(() => import('./pages/TermsAndConditions'));

const AnimatedNumber = ({ end, prefix = '', suffix = '', duration = 2000 }) => {
  const [count, setCount] = useState(0);
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-20px" });

  useEffect(() => {
    if (!isInView) return;
    let startTime = null;
    let animationFrame;

    const animate = (currentTime) => {
      if (!startTime) startTime = currentTime;
      const progress = Math.min((currentTime - startTime) / duration, 1);
      const easeProgress = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      setCount(Math.floor(easeProgress * end));
      if (progress < 1) {
        animationFrame = requestAnimationFrame(animate);
      }
    };
    animationFrame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrame);
  }, [end, duration, isInView]);

  return <span ref={ref}>{prefix}{count.toLocaleString('en-IN')}{suffix}</span>;
};

const IndiaMapSvg = () => (
  <svg viewBox={indiaMapData.viewBox} xmlns="http://www.w3.org/2000/svg" style={{ width: '100%', height: '100%' }}>
    <defs>
      <linearGradient id="mapGradient" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#e5e7eb" />
        <stop offset="100%" stopColor="#9c948c" />
      </linearGradient>
    </defs>
    {indiaMapData.locations.map(location => (
      <motion.path
        key={location.id}
        d={location.path}
        fill="url(#mapGradient)"
        stroke="#ffffff"
        strokeWidth={1.5}
        whileHover={{ fill: '#ef7a52', transition: { duration: 0.2 } }}
        style={{ cursor: 'pointer' }}
      />
    ))}
  </svg>
);

const MotionDiv = motion.div;

/* The whole card is the door into the catalogue, the way the marketplace's own
   cards are — the date badge already says when, so a second "View" control
   inside the card would only compete with it. */
const UpcomingAuctionCard = ({ item, i, now, onOpen }) => {
  const onKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen();
    }
  };

  return (
    <MotionDiv
      className="auction-card"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      aria-label={`${item.company} — ${item.code}, opens ${item.date}`}
      style={{ cursor: 'pointer' }}
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.5, delay: Math.min(i, 4) * 0.08, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="auction-img">
        <img src={item.img} alt={item.company} loading="lazy" decoding="async" className="auction-img-element"/>
        <div className="upcoming-badge"><Calendar size={11} /> {item.date}</div>
        <div className="auction-cat">{item.cat}</div>
      </div>
      <div className="auction-info">
        <div className="auction-title">{item.company}</div>
        <div className="auction-loc">
          <MapPin size={12}/> {item.loc} · {item.lots} lot{item.lots === 1 ? '' : 's'}
        </div>
        <div className="auction-stats">
          <div className="stat-col">
            {/* Counts down against the store clock rather than restating the
                badge above it — the date is already there, twice was noise. */}
            <span>Opens in</span>
            <span>{countdown(Date.parse(item.startsAt) - now)}</span>
          </div>
          <div className="stat-col primary" style={{ textAlign: 'right' }}>
            <span>EMD from</span>
            <span>{item.emd}</span>
          </div>
        </div>
      </div>
    </MotionDiv>
  );
};

/* ---------------------------------------------------------------------------
   "Browse as Guest" — the door from the homepage into the real product.

   It used to open this site's own marketing marketplace (#/home/marketplace).
   It now hands the visitor the buyer's actual marketplace (#/buyermarketplace)
   under the `guest_buyer` role: the same catalogue grid, filters, lot annexure
   and inspection details a subscribed bidder sees, read only, with every
   participating action behind the subscription prompt (src/components/GuestGate).

   The destination lives in the manager app's router, not this one — guest1 runs
   an isolated <HashRouter basename="/home"> (see Guest1Gate.tsx), so its own
   `navigate()` would only ever produce "#/home/…". Writing the hash directly is
   what crosses the boundary; Guest1Gate is listening for exactly that.
--------------------------------------------------------------------------- */
export const BrowseAsGuestButton = ({ className, style, onNavigate }) => (
  <button
    type="button"
    className={className}
    style={style}
    onClick={() => {
      onNavigate?.();
      useStore.getState().switchRole('guest_buyer');
      window.location.hash = '/buyermarketplace';
    }}
  >
    Browse as Guest
  </button>
);

export const Navbar = ({ theme, toggleTheme }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatDateTime = (date) => {
    // Render actual IST regardless of the viewer's machine timezone — the
    // label says "IST", so the digits must be IST.
    const ist = new Date(date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const pad = (n) => n.toString().padStart(2, '0');
    const d = pad(ist.getDate());
    const m = pad(ist.getMonth() + 1);
    const y = ist.getFullYear();
    const hr = pad(ist.getHours());
    const min = pad(ist.getMinutes());
    const sec = pad(ist.getSeconds());
    return `${d}/${m}/${y} | ${hr}:${min}:${sec} IST`;
  };

  return (
    <nav className="navbar">
      <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="nav-brand">
          {/* Two files, not a CSS filter: headericon's wordmark is black and
              vanishes on the dark bar, while `invert` would swing the ember
              shield to blue. footericon is the same lock-up, white wordmark. */}
          <Link to="/" aria-label="FerroBid home">
            <img src={asset('/headericon.png')} alt="FerroBid" className="brand-logo brand-logo-light" style={{ height: '42px' }} />
            <img src={asset('/footericon.png')} alt="FerroBid" className="brand-logo brand-logo-dark" style={{ height: '42px' }} />
          </Link>
        </div>
        
        <div className="nav-links">
          <Link to="/marketplace">Marketplace</Link>
          <Link to="/#how-it-works">How it works</Link>
          <Link to="/about-us">About us</Link>
          <a href={asset('/ppt/index.html#/deck/1')} target="_blank" rel="noopener noreferrer">Presentation</a>
        </div>

        <div className="nav-actions" style={{ alignItems: 'center' }}>
          <div className="nav-ip-widget" style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: '1.4', marginRight: '16px', textAlign: 'right', display: 'flex', flexDirection: 'column', justifyContent: 'center', fontVariantNumeric: 'tabular-nums' }}>
            <div>IP: 223.178.83.157</div>
            <div>{formatDateTime(currentTime)}</div>
          </div>
          {/* Calendar icon moved out of the navbar — kept here (not deleted)
              to be relocated into the buyer page nav.
          <Link to="/calendar" className="nav-icon-btn" aria-label="Calendar">
            <CalendarDays size={20} className="text-muted" />
          </Link>
          */}
          <button
            type="button"
            onClick={toggleTheme}
            className="nav-icon-btn"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun size={20} className="text-muted" /> : <Moon size={20} className="text-muted" />}
          </button>
          <Link to="/#announcements" className="nav-icon-btn" aria-label="Announcements">
            <Bell size={20} className="text-muted" />
          </Link>
          <BrowseAsGuestButton className="btn btn-outline nav-guest-btn" />
          <Link to="/auth" className="btn btn-primary nav-login-btn" style={{ textDecoration: 'none' }}>Login / Register</Link>
        </div>

        <button className="mobile-menu-btn" aria-label="Toggle Menu" onClick={() => setIsMenuOpen(!isMenuOpen)}>
          {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {isMenuOpen && (
        <div className="mobile-nav-dropdown">
          <Link to="/marketplace" onClick={() => setIsMenuOpen(false)}>Marketplace</Link>
          <Link to="/#how-it-works" onClick={() => setIsMenuOpen(false)}>How it works</Link>
          <Link to="/#announcements" onClick={() => setIsMenuOpen(false)}>Announcements</Link>
          <Link to="/about-us" onClick={() => setIsMenuOpen(false)}>About us</Link>
          <a href={asset('/ppt/index.html#/deck/1')} target="_blank" rel="noopener noreferrer" onClick={() => setIsMenuOpen(false)}>Presentation</a>
          <div className="mobile-nav-actions">
            <BrowseAsGuestButton className="btn btn-outline" style={{ width: '100%', marginBottom: '10px' }} onNavigate={() => setIsMenuOpen(false)} />
            <Link to="/auth" className="btn btn-primary" style={{width: '100%', textDecoration: 'none'}} onClick={() => setIsMenuOpen(false)}>Login / Register</Link>
          </div>
        </div>
      )}
    </nav>
  );
};

export const Footer = () => {
  const [appModalOpen, setAppModalOpen] = useState(false);

  return (
  <footer className="footer">
    <div className="container">
      <div className="footer-grid">
          <div className="footer-brand-col">
            <div className="footer-logo">
                {/* headericon on the light surface; footericon (white wordmark)
                    only once the footer actually goes dark. */}
                <img src={asset('/headericon.png')} alt="FerroBid" loading="lazy" decoding="async" className="brand-logo brand-logo-light" style={{ height: '40px', marginLeft: '-8px' }} />
                <img src={asset('/footericon.png')} alt="FerroBid" loading="lazy" decoding="async" className="brand-logo brand-logo-dark" style={{ height: '40px', marginLeft: '-8px' }} />
            </div>
            <p className="footer-desc" style={{fontSize: '11px', marginTop: '8px', fontWeight: 600}}>India's Trusted Digital Metal Auction Platform</p>
            {/* Legal pair closes out the brand column rather than taking a row
                of its own below the grid. */}
            <div className="footer-legal-links">
              <Link to="/privacy">Privacy Policy</Link>
              <Link to="/terms">Terms and Conditions</Link>
            </div>
          </div>

          {/* Four columns of three. "All Categories" and "All Locations" both
              resolved to /marketplace, so the same destination was listed three
              times; Auction Calendar and Pricing had no footer link at all and
              take their place. Terms and Privacy live under the brand tagline —
              they were previously listed twice, a few pixels apart. */}
          <div className="footer-col">
            <h4>Marketplace</h4>
            <ul>
                <li><Link to="/marketplace">Browse All Auctions</Link></li>
                <li><Link to="/calendar">Auction Calendar</Link></li>
                <li><Link to="/pricing">Pricing &amp; Plans</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Company</h4>
            <ul>
                <li><Link to="/about-us">About Us</Link></li>
                <li><Link to="/how-it-works">How it works</Link></li>
                <li><Link to="/contact">Contact Us</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Resources</h4>
            <ul>
                <li><Link to="/blog">Blog</Link></li>
                <li><Link to="/knowledge-center">Knowledge Center</Link></li>
                <li><Link to="/market-reports">Market Reports</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Support</h4>
            <ul>
                <li><Link to="/help-center">Help Center</Link></li>
                <li><Link to="/faqs">Help &amp; FAQs</Link></li>
                <li><Link to="/grievance">Grievance Redressal</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Download App</h4>
            <div className="app-buttons">
                <button type="button" className="app-btn-img" onClick={() => setAppModalOpen(true)}>
                  <img src={asset('/badges/google-play.svg')} alt="Get it on Google Play" loading="lazy" decoding="async" />
                </button>
                <button type="button" className="app-btn-img" onClick={() => setAppModalOpen(true)}>
                  <img src={asset('/badges/app-store.svg')} alt="Download on the App Store" loading="lazy" decoding="async" />
                </button>
            </div>
            {/* Contact icons sit under the badges. The old "Connect with us:"
                label went with them: it was set in white-on-white and had never
                actually been visible. */}
            <div className="social-links">
              <a href="mailto:contact@ferrobid.in" aria-label="Email"><Mail size={16} /></a>
              <a href="https://www.linkedin.com/company/ferrobid" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"></path><rect x="2" y="9" width="4" height="12"></rect><circle cx="4" cy="4" r="2"></circle></svg>
              </a>
            </div>
          </div>
      </div>

      {/* The rule carries only the registered-entity line and the statutory
          identifiers; everything else lives up in the grid. */}
      <div className="footer-bottom">
          <span>© 2026 ferroBid Technologies Pvt Ltd.</span>
          <span>GSTIN 27AAICF9021P1ZX · CIN U74999MH2024PTC431180</span>
      </div>
    </div>
    <AppComingSoonModal open={appModalOpen} onClose={() => setAppModalOpen(false)} />
  </footer>
  );
};

/* The homepage's 404. Kept in this file next to the route table rather than in
   pages/, because it is part of the router's shape, not a page anyone links to.
   Styling stays inside guest1's own stylesheets — the manager app's Tailwind is
   disabled while this world is on screen. */
function NotFound() {
  return (
    <section className="g1-notfound">
      <p className="g1-notfound-code">404</p>
      <h1 className="g1-notfound-title">We can't find that page</h1>
      <p className="g1-notfound-body">
        The link may be out of date, or the address may have a typo in it.
      </p>
      <div className="g1-notfound-actions">
        <Link to="/" className="g1-notfound-btn g1-notfound-btn--primary">Back to home</Link>
        <Link to="/marketplace" className="g1-notfound-btn">Browse auctions</Link>
      </div>
    </section>
  );
}

function Home() {
  /* The homepage visitors actually land on. The manager app had a second,
     CMS-wired homepage at `/` (pages/Home.tsx) that Guest1Gate made
     unreachable — so every headline an editor published went nowhere. The
     '/' section registry is seeded with real content blocks; this is where
     they now render. Fallbacks are the strings already on the page, so
     nothing moves until somebody publishes. */
  const cms = useCmsPage('/');
  const navigate = useNavigate();
  const carouselRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  /* Both bands below are the real sale, not a picture of one: the same
     catalogues, lots and standing bids the marketplace and every signed-in
     screen read. `now` advances each second (the engine mounted in
     Guest1App), so a bid landing in a room moves the figure on the homepage,
     and a catalogue reaching its start time leaves the forthcoming rail on
     its own and appears in the live band instead. */
  const now = useNow();
  const catalogues = useStore((s) => s.catalogues);
  const lots = useStore((s) => s.lots);
  const users = useStore((s) => s.users);

  const live = useMemo(() => liveActivityFeed(catalogues, lots, now), [catalogues, lots, now]);
  const upcoming = useMemo(() => forthcomingAuctions(catalogues, lots, users, now), [catalogues, lots, users, now]);

  /* Either band is a door into the catalogue itself — the read-only page a
     visitor gets anywhere else on this site, with the lot annexure, terms,
     inspection window and documents, and nothing that needs an account. */
  const openCatalogue = (catalogueId) => navigate(`/catalogue/${catalogueId}`);

  const checkScroll = () => {
    if (carouselRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = carouselRef.current;
      setCanScrollLeft(scrollLeft > 0);
      setCanScrollRight(Math.ceil(scrollLeft + clientWidth) < scrollWidth - 1);
    }
  };

  // Re-measured when the rail's contents change, not only on resize: the
  // number of forthcoming catalogues is now data, and a rail that no longer
  // overflows must not keep offering a "next" arrow.
  useEffect(() => {
    checkScroll();
    window.addEventListener('resize', checkScroll);
    return () => window.removeEventListener('resize', checkScroll);
  }, [upcoming.length]);

  const scrollCarousel = (direction) => {
    if (carouselRef.current) {
      const scrollAmount = 320;
      if (direction === 'left' && canScrollLeft) {
        carouselRef.current.scrollBy({ left: -scrollAmount, behavior: 'smooth' });
      } else if (direction === 'right' && canScrollRight) {
        carouselRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
      }
    }
  };

  return (
    <>
      {/* Hero Section */}
      <section className="hero-section">
        <div className="container hero-container">
          <MotionDiv
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="hero-content"
          >
            <h1 className="hero-title">
              <span className="hero-lead">{cms.text('hero', 'headline_lead', 'India Trades Smarter.')}</span><br/>
              <span>{cms.text('hero', 'headline_accent', 'Digital. Trusted.')}</span>
            </h1>
            <p className="hero-subtitle">
              {cms.text('hero', 'subcopy',
                'The most advanced digital auction platform for scrap, metals, and industrial materials.')}
            </p>
            <p className="hero-desc">
              <span>Verified sellers</span>
              <span className="hero-desc-sep">•</span>
              <span>Quality-inspected lots</span>
              <span className="hero-desc-sep">•</span>
              <span>Live bidding</span>
              <span className="hero-desc-sep">•</span>
              <span>Secure settlements</span>
            </p>

            <form className="search-bar-wrapper" onSubmit={(e) => { e.preventDefault(); navigate('/marketplace'); }}>
              <div className="search-icon-wrapper"><Search size={18} /></div>
              <input type="text" placeholder={cms.text('hero', 'search_placeholder', 'Search metal, lot no, seller...')} aria-label="Search by metal, lot number, or seller" className="search-input" />
              <button type="submit" className="search-btn">Search Auctions</button>
            </form>

            <div className="hero-filters">
              <Link to="/marketplace" className="filter-pill">All Categories <ChevronDown size={14}/></Link>
              <Link to="/marketplace" className="filter-pill"><div className="filter-pill-icon"></div> Ferrous</Link>
              <Link to="/marketplace" className="filter-pill"><div className="filter-pill-icon"></div> Non-Ferrous</Link>
              <Link to="/marketplace" className="filter-pill">All Locations <ChevronDown size={14}/></Link>
            </div>
          </MotionDiv>

          {/* The floating cards are live React components, not baked pixels —
              see components/hero/HeroIllustration. */}
          <div className="hero-visual">
            <HeroIllustration />
          </div>
        </div>
      </section>

      {/* Stats Ribbon */}
      <div className="container stats-ribbon-wrapper">
        <MotionDiv
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="stats-ribbon"
        >
          <div className="stat-item">
            <div className="stat-icon"><LayoutGrid size={24} /></div>
            <div>
              <div className="stat-val"><AnimatedNumber end={2400} suffix="+" /></div>
              <div className="stat-label">Lots Auctioned</div>
            </div>
          </div>
          <div className="stat-item">
            <div className="stat-icon"><TrendingUp size={24} /></div>
            <div>
              <div className="stat-val"><AnimatedNumber end={96} prefix="₹" suffix=" Cr+" /></div>
              <div className="stat-label">GMV Realised (FY 25-26)</div>
            </div>
          </div>
          <div className="stat-item">
            <div className="stat-icon"><ShieldCheck size={24} /></div>
            <div>
              <div className="stat-val"><AnimatedNumber end={6000} suffix="+" /></div>
              <div className="stat-label">Verified Bidders</div>
            </div>
          </div>
          <div className="stat-item">
            <div className="stat-icon"><Activity size={24} /></div>
            <div>
              <div className="stat-val">99%</div>
              <div className="stat-label">Fulfilment Rate</div>
            </div>
          </div>
        </MotionDiv>
      </div>

      {/* Ticker Section — a self-contained warm band: section header on the
          .container grid, then guest2's live-activity card carrying the feed.
          The card is guest2's markup verbatim (fixed chip + masked marquee of
          lot pills); only the fields differ, because guest1's feed knows the
          lot, where it is, and what it stands at — no seller, no elapsed time. */}
      <section className="ticker-band" aria-labelledby="live-auctions-heading">
        <div className="container ticker-head">
          <div className="ticker-head-text">
            <h2 className="ticker-heading" id="live-auctions-heading">
              Live Auctions
              <span className="ticker-count">{live.auctions} auction{live.auctions === 1 ? '' : 's'}</span>
            </h2>
            <p className="ticker-desc">
              Rooms open across India right now. Every bid lands in real time, so the
              figure beside each lot is the number to beat before the clock closes.
            </p>
          </div>
        </div>

        <div className="container">
          <div className="rounded-2xl bg-surface border border-line p-3 overflow-hidden shadow-sm">
            <div className="flex items-center gap-3.5">
              {/* rounded-lg, not guest2's rounded-xl: guest1 redefines --radius-xl
                  to 16px, which would match the card around it and flatten the
                  nesting. 12px is the value guest2's rounded-xl resolves to. */}
              <div className="shrink-0 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-surface-2 text-[13px] font-bold uppercase tracking-wider text-ember-hover border border-line">
                <Activity size={15} className="animate-pulse" />
                <span>Live Activity</span>
                <span className="text-[10px] text-ink-faint hidden sm:inline">Bidding across India</span>
              </div>

              {live.items.length > 0 ? (
                <div className="overflow-hidden whitespace-nowrap relative flex-1 [mask-image:linear-gradient(to_right,transparent,#000_5%,#000_95%,transparent)]">
                  {/* rendered twice back-to-back → seamless -50% loop */}
                  <div className="animate-ticker flex items-center gap-3.5 text-[13px]">
                    {[...live.items, ...live.items].map((item, i) => {
                      // The second pass is the loop's tail, not content: it is
                      // hidden from assistive tech and taken out of the tab
                      // order so a keyboard user meets each lot exactly once.
                      const echo = i >= live.items.length;
                      return (
                        <button
                          key={`${item.key}-${echo ? 'echo' : 'lead'}`}
                          type="button"
                          tabIndex={echo ? -1 : 0}
                          aria-hidden={echo || undefined}
                          onClick={() => openCatalogue(item.catalogueId)}
                          title={`${item.material} — open this catalogue`}
                          className="flex items-center gap-2.5 shrink-0 cursor-pointer text-left rounded-lg border border-line bg-surface px-3.5 py-2 shadow-[0_2px_8px_-4px_rgba(0,0,0,0.12)] transition-colors hover:border-ember/45"
                        >
                          <span className={`ticker-dot ${item.bead} animate-live-pulse`} />
                          <span className="font-bold text-ink">{item.material}</span>
                          <span className="inline-flex items-center gap-1.5 text-ink-muted">
                            <MapPin size={13} className="text-ember shrink-0" /> {item.city}{item.state && `, ${item.state}`}
                          </span>
                          {/* "Bid" only once somebody has actually bid — until
                              then the figure is the opening rate, and calling
                              it a bid would invent one. */}
                          <span className="inline-flex items-center gap-1 rounded-md bg-steel-soft text-steel-strong px-2 py-0.5 text-[11px] font-bold border border-steel/15">
                            {item.hasBid ? 'Bid' : 'Start'} <span className="num text-[13px] font-extrabold">{inr(item.rate)}</span>/{item.uom}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="flex-1 text-[13px] text-ink-muted m-0">
                  No rooms are open at this moment.
                  {upcoming.length > 0 && ` The next auction opens ${upcoming[0].date}.`}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Announcements */}
      {/* The Sub Admin's Portal-sections switch reaches the public site now.
          Before, these toggles governed a homepage nobody could open. */}
      {cms.on('announcements') && <AnnouncementsSection />}

      {/* Forthcoming Auctions — hidden outright when nothing is scheduled,
          rather than a heading over an empty rail. */}
      {upcoming.length > 0 && (
      <section className="live-auctions" style={{ overflow: 'hidden' }}>
        <div className="container" style={{ position: 'relative', zIndex: 1 }}>
          <div className="section-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '32px' }}>
            <div className="sec-head" style={{ marginBottom: 0 }}>
              <p className="sec-eyebrow">Forthcoming Auctions</p>
              <h2 className="sec-title">Plan Ahead. Bid Smart.</h2>
              <p className="sec-lead">Upcoming lots across India. Register early and be ready to bid.</p>
            </div>
            <Link to="/marketplace" className="view-all" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, color: 'var(--primary)', textDecoration: 'none', background: 'rgba(228,87,46,0.08)', padding: '10px 18px', borderRadius: '24px' }}>
              View all auctions <ArrowRight size={16}/>
            </Link>
          </div>

          <div className="auction-grid-container" style={{position: 'relative'}}>
            <button className={`carousel-nav-btn left ${!canScrollLeft ? 'disabled' : ''}`} aria-label="Previous" onClick={() => canScrollLeft && scrollCarousel('left')}><ChevronLeft size={20} /></button>

            <div className="auction-carousel" ref={carouselRef} onScroll={checkScroll}>
              {upcoming.map((item, i) => (
                <UpcomingAuctionCard
                  key={item.catalogueId}
                  item={item}
                  i={i}
                  now={now}
                  onOpen={() => openCatalogue(item.catalogueId)}
                />
              ))}
            </div>

            <button className={`carousel-nav-btn right ${!canScrollRight ? 'disabled' : ''}`} aria-label="Next" onClick={() => canScrollRight && scrollCarousel('right')}><ChevronRight size={20} /></button>
          </div>
        </div>
      </section>
      )}

      {/* How It Works Section */}
      <HowItWorksSection />

      {/* Pricing Section */}
      <section style={{ backgroundColor: 'var(--bg-orange-alt)', padding: 'var(--space-section) 0', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: '-20%', right: '-10%', width: '50%', height: '140%', background: 'radial-gradient(circle, rgba(228, 87, 46,0.03) 0%, transparent 70%)', pointerEvents: 'none' }}></div>

        <div className="container pricing-preview-container" style={{ gap: '48px', alignItems: 'center', position: 'relative', zIndex: 1 }}>
          <MotionDiv
            initial={{ opacity: 0, x: -40 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-50px" }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="sec-head" style={{ marginBottom: '28px' }}>
              <p className="sec-eyebrow">Platform Access</p>
              <h2 className="sec-title">One Plan. One Year. ₹4,999.</h2>
              <p className="sec-lead">
                No tiers, no per-auction fees, no transaction cut on your subscription. A single yearly membership opens every verified auction in Karnataka — and every person you refer takes ₹500 off your next year.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <Link to="/subscribe" style={{ textDecoration: 'none' }}>
                <MotionDiv whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} style={{ display: 'inline-block' }}>
                  <button className="btn" style={{
                    background: 'linear-gradient(135deg, var(--primary), var(--primary-hover))', color: 'white', border: 'none', borderRadius: '8px',
                    padding: '13px 26px', fontSize: '14px', fontWeight: 700, display: 'inline-flex',
                    alignItems: 'center', gap: '8px', cursor: 'pointer',
                    boxShadow: '0 8px 20px -6px rgba(200, 68, 31, 0.45), inset 0 1px 0 rgba(255,255,255,0.18)'
                  }}>
                    Subscribe for ₹4,999 <ArrowRight size={16} />
                  </button>
                </MotionDiv>
              </Link>
              <Link to="/pricing" style={{ textDecoration: 'none' }}>
                <MotionDiv whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} style={{ display: 'inline-block' }}>
                  <button className="btn btn-outline" style={{
                    borderRadius: '8px', padding: '13px 26px', fontSize: '14px', fontWeight: 700,
                    display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer'
                  }}>
                    See what's included
                  </button>
                </MotionDiv>
              </Link>
            </div>
          </MotionDiv>

          <MotionDiv
            initial={{ opacity: 0, x: 40 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-50px" }}
            transition={{ duration: 0.6, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <MotionDiv
              style={{
                background: 'linear-gradient(145deg, var(--color-surface), var(--color-surface-2))',
                padding: '40px', borderRadius: '16px',
                boxShadow: '0 18px 40px -16px rgba(28,25,23,0.14), 0 4px 12px -4px rgba(28,25,23,0.05)',
                border: '1px solid rgba(228, 87, 46, 0.15)',
                position: 'relative'
              }}
              whileHover={{ y: -4, boxShadow: '0 24px 48px -20px rgba(28,25,23,0.18), 0 6px 16px -6px rgba(28,25,23,0.07)' }}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
            >
              <div style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', width: '60%', height: '4px', background: 'var(--primary)', borderBottomLeftRadius: '4px', borderBottomRightRadius: '4px' }}></div>
              
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 'var(--track-label)', marginBottom: '8px' }}>Annual membership · Karnataka</p>
              <div style={{ display: 'flex', alignItems: 'baseline', marginBottom: '10px' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums', fontSize: '56px', fontWeight: 700, color: 'var(--primary)', lineHeight: 1, letterSpacing: '-1.5px', textShadow: '0 2px 4px rgba(228, 87, 46,0.1)' }}>₹4,999</span>
                <span style={{ color: 'var(--text-muted)', fontSize: '14px', marginLeft: '6px', fontWeight: 600 }}>/year</span>
              </div>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px', marginBottom: '24px' }}>Billed once — that is ≈ ₹417 a month.</p>
              <div style={{ height: '1px', background: 'linear-gradient(90deg, rgba(228, 87, 46,0.2) 0%, transparent 100%)', marginBottom: '24px' }}></div>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {[
                  "Unlimited bidding on every Karnataka auction",
                  "Verified sellers, lot photos & assay reports",
                  "₹500 in coupons for every person you refer"
                ].map((item, i) => (
                  <motion.li
                    key={i}
                    initial={{ opacity: 0, x: -10 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: 0.4 + i * 0.08 }}
                    style={{ display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--dark)', fontSize: '14px', fontWeight: 500 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%', background: 'rgba(228, 87, 46,0.1)', color: 'var(--primary)' }}>
                      <Check size={14} strokeWidth={3} />
                    </div>
                    {item}
                  </motion.li>
                ))}
              </ul>
            </MotionDiv>
          </MotionDiv>
        </div>
      </section>

      {/* Why Choose FerroBid */}
      <WhyChooseSection />

      {/* Trust Section */}
      <section className="trust-section">
        <div className="container">
          <div className="sec-head">
            <p className="sec-eyebrow">Trusted By Thousands</p>
            <h2 className="sec-title">
              Why thousands trust <span style={{ color: 'var(--primary)' }}>FerroBid</span>
            </h2>
          </div>

          <MotionDiv
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-50px" }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="trust-badges-row"
          >
            {[
              { icon: <ShieldCheck size={20} />, title: "100% Verified", desc: "KYC verified buyers & sellers" },
              { icon: <FileCheck size={20} />, title: "Physically Inspected", desc: "Every lot inspected & documented" },
              { icon: <Activity size={20} />, title: "Live & Transparent", desc: "Real-time bidding you can trust" },
              { icon: <Lock size={20} />, title: "Secure Payments", desc: "Escrow, EMD & auto settlement" },
              { icon: <Truck size={20} />, title: "Pan India Logistics", desc: "End-to-end logistics support" }
            ].map((item, idx) => (
              <React.Fragment key={idx}>
                <MotionDiv whileHover={{ y: -2 }} className="trust-item">
                  <div className="trust-icon">
                    {item.icon}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h4 className="trust-title">{item.title}</h4>
                    <p className="trust-desc">{item.desc}</p>
                  </div>
                </MotionDiv>

                {idx < 4 && <div className="trust-item-divider"></div>}
              </React.Fragment>
            ))}
          </MotionDiv>
        </div>
      </section>

      {/* Industry Insights */}
      <IndustryInsightsSection />

      {/* Testimonials */}
      {cms.on('testimonials') && <TestimonialsSection />}

      {/* CTA Footer Banner */}
      <div className="container">
         <div className="cta-banner">
            <div className="cta-content">
              <h2>Ready to strike <span className="cta-hot">while it's hot?</span></h2>
              <p>Join India's most trusted metal auction platform today.</p>
            </div>
            <div className="cta-actions">
               <MotionDiv whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.95 }}>
                  <Link to="/auth?tab=register" className="btn cta-btn-white" style={{ textDecoration: 'none' }}>Register Now <ArrowRight size={14} className="ml-2"/></Link>
               </MotionDiv>
               <MotionDiv whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.95 }}>
                 <BrowseAsGuestButton className="btn cta-btn-outline" />
               </MotionDiv>
            </div>
         </div>
      </div>

      {/* WhatsApp community opt-in — appears ~2.5s after the homepage settles */}
      {SHOW_WHATSAPP_MODAL && <WhatsAppCommunityModal />}
    </>
  );
}

const App = () => {
  const location = useLocation();
  const isAuthPage = location.pathname === '/auth';
  // Called here (not just inside Navbar) so the data-theme attribute is set
  // on mount even on pages that hide the shared Navbar, like /auth below —
  // otherwise a visitor landing there directly never gets dark mode applied.
  const themeState = useGuest1Theme();

  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace('#', '');
      setTimeout(() => {
        const element = document.getElementById(id);
        if (element) {
          element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    } else {
      window.scrollTo(0, 0);
    }
  }, [location.pathname, location.hash]);

  return (
    <MotionConfig reducedMotion="user">
    <div className="app-wrapper">
      {!isAuthPage && <Navbar theme={themeState.theme} toggleTheme={themeState.toggleTheme} />}
      <main>
      <Suspense fallback={<div className="route-loader" aria-busy="true"><span className="route-loader-spinner" /></div>}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/marketplace" element={<Marketplace />} />
        <Route path="/catalogue/:id" element={<CatalogueDetail />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/about-us" element={<AboutUs />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsAndConditions />} />
        <Route path="/roles" element={<Roles />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/subscribe" element={<Subscribe />} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/calendar" element={<AuctionCalendar />} />
        <Route path="/auth" element={<Auth />} />
        <Route path="/contact" element={<ContactUs />} />
        <Route path="/faqs" element={<FAQs />} />
        <Route path="/help-center" element={<HelpCenter />} />
        <Route path="/grievance" element={<Grievance />} />
        <Route path="/blog" element={<Blog />} />
        <Route path="/blog/:slug" element={<BlogPost />} />
        <Route path="/knowledge-center" element={<KnowledgeCenter />} />
        <Route path="/market-reports" element={<MarketReports />} />
        {/* Without this, an unknown /home/* path rendered the navbar and footer
            around an empty <main> — a blank page that looks broken rather than
            a page that says it isn't there. The manager app has had its own
            catch-all all along. */}
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
      </main>
      {!isAuthPage && <Footer />}
    </div>
    </MotionConfig>
  );
}

export default App;