import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  MapPin, Check, ArrowRight, ShieldCheck, Gavel, FileText, Wallet, ChevronDown,
} from 'lucide-react';
import { useCmsPage } from '../../api/hooks/useCmsPage';
import '../styles/Pricing.css';

/* ---------------------------------------------------------------------------
   Fees and access. No price is published on this site: fees are agreed during
   onboarding, and a visitor who wants current terms sends an enquiry from
   /request-access. Everything stated here is something the platform actually
   does — nothing about plans, discounts or subscriptions.
   --------------------------------------------------------------------------- */

const HOW_IT_WORKS = [
  'Bidders are approved by FerroBid staff after KYC before they can bid',
  'Earnest money (EMD) is recorded in a ledger',
  'Buyers pay sellers directly; the platform charges commission',
];

const INCLUDED = [
  { icon: Gavel, title: 'Forward auctions and sealed tenders', body: 'Both formats run on the platform, with lots listed in the catalogue.' },
  { icon: ShieldCheck, title: 'KYC approval before bidding', body: 'FerroBid staff review each bidder\u2019s KYC before bidding access is opened.' },
  { icon: Wallet, title: 'EMD ledger', body: 'Earnest money deposits are recorded in a ledger against the account.' },
  { icon: FileText, title: 'Direct payment, platform commission', body: 'Buyers pay sellers directly. The platform charges commission and does not hold sale proceeds.' },
];

const FAQS = [
  { q: 'What does it cost to join?', a: 'Fees are agreed during onboarding. Send an enquiry and our team will share the current terms.' },
  { q: 'Who pays whom?', a: 'Buyers pay sellers directly. The platform charges commission and does not hold sale proceeds.' },
  { q: 'Why Karnataka only?', a: 'Karnataka is the launch market.' },
  { q: 'Can I bid straight away?', a: 'No. Bidders need KYC approval by FerroBid staff before bidding.' },
];

const rise = {
  hidden: { opacity: 0, y: 24 },
  show: (i = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.5, delay: i * 0.07, ease: [0.2, 0, 0, 1] } }),
};

const Pricing = () => {
  /* The public site is what visitors actually see, so this is where published
     CMS copy has to land — the Sub Admin's editor writes to these exact section
     keys under route '/pricing'. Every accessor takes the string this page
     already hardcoded as its fallback, so nothing changes on screen until
     somebody publishes. See api/hooks/useCmsPage.ts. */
  const cms = useCmsPage('/pricing');
  const [openFaq, setOpenFaq] = useState(0);

  return (
    <div className="pricing-page">

      {/* ── Hero ── */}
      <section className="pr-hero">
        <div className="pr-hero-glow" aria-hidden="true" />
        <div className="pr-hero-glow-2" aria-hidden="true" />

        <div className="container pr-hero-inner">
          <motion.div
            className="pr-hero-copy"
            initial="hidden"
            animate="show"
            variants={{ show: { transition: { staggerChildren: 0.08 } } }}
          >
            <motion.div variants={rise} className="pr-badge">
              <span className="pr-badge-dot" />
              <MapPin size={13} />
              {cms.text('intro', 'badge', 'Launching in Karnataka')}
            </motion.div>

            <motion.h1 variants={rise} className="pr-h1">
              Fees are agreed<br />
              during onboarding.<br />
              <span className="pr-h1-accent">
                {cms.text('intro', 'headline_accent', 'Ask for current terms.')}
              </span>
            </motion.h1>

            <motion.p variants={rise} className="pr-lead">
              {cms.text('intro', 'subcopy',
                'There is no price list and no online payment on this site. Send an enquiry and our team '
                + 'will contact you with the current terms.')}
            </motion.p>

            <motion.ul variants={rise} className="pr-hero-points">
              {HOW_IT_WORKS.map((f) => (
                <li key={f}><Check size={15} strokeWidth={3} />{f}</li>
              ))}
            </motion.ul>
          </motion.div>

          <motion.div
            className="pr-card-stage"
            initial={{ opacity: 0, y: 40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.15, ease: [0.2, 0, 0, 1] }}
          >
            <div className="pr-plan-card">
              <div className="pr-plan-head">
                <h2>Request access</h2>
                <p>Fees are agreed during onboarding — send an enquiry for current terms.</p>
              </div>

              <ul className="pr-plan-features">
                <li><span className="pr-tick"><Check size={12} strokeWidth={4} /></span>Tell us whether you want to buy or sell</li>
                <li><span className="pr-tick"><Check size={12} strokeWidth={4} /></span>Our team contacts you with a reference number</li>
                <li><span className="pr-tick"><Check size={12} strokeWidth={4} /></span>No payment is taken on this site</li>
              </ul>

              <Link to="/request-access" className="pr-cta-main">
                <span>Request access</span>
                <ArrowRight size={17} />
              </Link>

              <div className="pr-plan-foot">
                <ShieldCheck size={13} /> Bidders need KYC approval before bidding
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── How the platform works ── */}
      {cms.on('comparison') && (
      <section className="pr-included">
        <div className="container">
          <motion.div
            className="sec-head is-center"
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, amount: 0.4 }}
            variants={rise}
          >
            <p className="sec-eyebrow">How it works</p>
            <h2 className="sec-title">What the platform does.</h2>
            <p className="sec-lead">The basics, stated plainly.</p>
          </motion.div>

          <div className="pr-inc-grid">
            {INCLUDED.map((item, i) => (
              <motion.div
                key={item.title}
                className="pr-inc-card"
                custom={i}
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, amount: 0.3 }}
                variants={rise}
              >
                <div className="pr-inc-icon"><item.icon size={20} /></div>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* ── Karnataka ── */}
      <section className="pr-state">
        <div className="pr-state-glow" aria-hidden="true" />
        <div className="container pr-state-inner">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.5 }}
          >
            <p className="pr-state-eyebrow"><MapPin size={13} /> Karnataka first</p>
            <h2 className="pr-state-title">Karnataka is the launch market.</h2>
            <p className="pr-state-lead">
              Browse the lots that are listed on the platform today.
            </p>
            <Link to="/marketplace" className="pr-state-link">
              Browse lots <ArrowRight size={15} />
            </Link>
          </motion.div>
        </div>
      </section>

      {/* ── FAQ ── */}
      {cms.on('faq') && (
      <section className="pr-faq">
        <div className="container pr-faq-inner">
          <div className="sec-head is-center">
            <p className="sec-eyebrow">Questions</p>
            <h2 className="sec-title">Before you enquire</h2>
          </div>

          <div className="pr-faq-list">
            {FAQS.map((f, i) => (
              <div key={f.q} className={`pr-faq-item ${openFaq === i ? 'is-open' : ''}`}>
                <button
                  type="button"
                  className="pr-faq-q"
                  onClick={() => setOpenFaq(openFaq === i ? -1 : i)}
                  aria-expanded={openFaq === i}
                >
                  {f.q}
                  <ChevronDown size={17} className="pr-faq-chevron" />
                </button>
                <motion.div
                  className="pr-faq-a-wrap"
                  initial={false}
                  animate={{ height: openFaq === i ? 'auto' : 0, opacity: openFaq === i ? 1 : 0 }}
                  transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
                >
                  <p className="pr-faq-a">{f.a}</p>
                </motion.div>
              </div>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* ── Closing CTA ── */}
      <section className="pr-close">
        <div className="container text-center">
          <p className="cta-kicker">Karnataka</p>
          <h2 className="pr-close-title">
            Want to buy or sell?<br /><span>Send us an enquiry.</span>
          </h2>
          <div className="pr-close-actions">
            <Link to="/request-access" className="btn btn-primary pr-close-btn">
              Request access <ArrowRight size={16} />
            </Link>
            <Link to="/contact" className="btn btn-outline pr-close-btn">
              Contact us
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Pricing;
