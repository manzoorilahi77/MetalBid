/* ---------------------------------------------------------------------------
   Contact Us

   A visitor tells us what they need; the message is stored on the server as an
   enquiry and answered with a reference number. Contact details shown on this
   page come from the platform's published settings and appear only once an
   administrator has filled them in — nothing here is a placeholder number or
   address.
--------------------------------------------------------------------------- */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Headset, Mail, Phone, MapPin, LifeBuoy, ShieldCheck, Send, CheckCircle2,
  ChevronRight, Wallet, Factory, Scale, ClipboardList, HelpCircle, Users, AlertCircle
} from 'lucide-react';
import { useCmsPage } from '../../api/hooks/useCmsPage';
import { submitEnquiry } from '../../api/publicApi';
import { usePublicContact } from '../hooks/usePublicContact';
import '../styles/enterprise.css';
import '../styles/resources.css';

/* What a message can be about. These are topics, not desks: no promise is made
   here about who answers or how fast. */
const TOPICS = [
  {
    icon: LifeBuoy, title: 'Buyer & seller support',
    handles: 'Bidding, KYC, account access, lifting and anything you cannot find in the FAQ.'
  },
  {
    icon: Wallet, title: 'EMD & payments',
    handles: 'EMD, refunds, invoices and payment references.'
  },
  {
    icon: Factory, title: 'Onboarding & partnerships',
    handles: 'Seller onboarding, bulk buyer setup, logistics and inspection partnerships.'
  },
  {
    icon: Scale, title: 'Complaints',
    handles: 'Formal complaints, disputed outcomes and escalations. These have their own form.',
    to: '/grievance'
  }
];

/* Saying this before the form is what makes the first reply useful. */
const INCLUDE = [
  { k: 'Lot or transaction ID', v: 'The number from your sale confirmation. It is the fastest route to your records.' },
  { k: 'Your registered email', v: 'We can only discuss an account with the address it is registered to.' },
  { k: 'What you expected vs what happened', v: 'Stated plainly, with dates and amounts where money is involved.' },
  { k: 'What outcome you want', v: 'Refund, correction, explanation or escalation.' }
];

const TOPIC_OPTIONS = [
  'Buyer registration & KYC',
  'Bidding & auctions',
  'EMD, payments & refunds',
  'Lifting & logistics',
  'Seller onboarding',
  'Partnership or enterprise',
  'Something else'
];

const EMPTY_FORM = { name: '', company: '', email: '', phone: '', topic: '', lot: '', message: '' };

/* The enquiry has no topic or lot columns, so they ride at the head of the
   message where the person reading it sees them first. */
const composeMessage = (form) => {
  const head = [
    form.topic && `Topic: ${form.topic}`,
    form.lot.trim() && `Lot / transaction ID: ${form.lot.trim()}`
  ].filter(Boolean);
  return head.length ? `${head.join('\n')}\n\n${form.message.trim()}` : form.message.trim();
};

export const ContactUs = () => {
  /* The public site is what visitors actually see, so this is where published
     CMS copy has to land — the Sub Admin's editor writes to these exact section
     keys under route '/contact'. Every accessor takes the string this page
     already hardcoded as its fallback, so nothing changes on screen until
     somebody publishes. See api/hooks/useCmsPage.ts. */
  const cms = useCmsPage('/contact');
  const reduceMotion = useReducedMotion();
  const contact = usePublicContact();
  const [form, setForm] = useState(EMPTY_FORM);
  /* A honeypot: a person never sees this field, so only a script fills it in. */
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

  const field = key => e => setForm(prev => ({ ...prev, [key]: e.target.value }));

  const submit = async e => {
    e.preventDefault();
    setSending(true);
    setError('');
    const res = await submitEnquiry({
      kind: 'contact',
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || undefined,
      company: form.company.trim() || undefined,
      message: composeMessage(form),
      website
    });
    setSending(false);
    if (!res.ok) { setError(res.error ?? 'Could not send your message'); return; }
    setReference(res.data?.reference ?? '');
  };

  const reveal = reduceMotion ? {} : {
    initial: { y: 18 },
    whileInView: { y: 0 },
    viewport: { once: true, amount: 0.12 },
    transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] }
  };

  const stagger = i => (reduceMotion ? {} : {
    initial: { y: 20 },
    whileInView: { y: 0 },
    viewport: { once: true, amount: 0.15 },
    transition: { duration: 0.5, delay: Math.min(i, 4) * 0.07, ease: [0.16, 1, 0.3, 1] }
  });

  return (
    <div className="ent-page res-page">
      {/* ─── Hero ─── */}
      <header className="res-hero">
        <div className="container">
          <nav className="ent-breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <ChevronRight size={13} aria-hidden="true" />
            <span>Company</span>
            <ChevronRight size={13} aria-hidden="true" />
            <span className="crumb-current" aria-current="page">Contact Us</span>
          </nav>

          <div className="res-hero-inner">
            <p className="ent-hero-eyebrow"><Headset size={13} aria-hidden="true" /> Contact FerroBid</p>
            <h1 className="res-hero-title">Tell us what you need.</h1>
            <p className="res-hero-lead">
              Send a message below and you will get a reference number. Include the details listed
              further down and whoever reads it can act on your message straight away.
            </p>

            {contact && (contact.supportEmail || contact.supportPhone) && (
              <ul className="res-facts">
                {contact.supportEmail && (
                  <li>
                    <p className="res-fact-label"><Mail size={12} aria-hidden="true" />Email</p>
                    <p className="res-fact-value"><a href={`mailto:${contact.supportEmail}`}>{contact.supportEmail}</a></p>
                  </li>
                )}
                {contact.supportPhone && (
                  <li>
                    <p className="res-fact-label"><Phone size={12} aria-hidden="true" />Phone</p>
                    <p className="res-fact-value"><a href={`tel:${contact.supportPhone.replace(/\s/g, '')}`}>{contact.supportPhone}</a></p>
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>
      </header>

      {/* ─── Topics ─── */}
      {cms.on('routing') && (
      <section className="ent-section">
        <div className="container">
          <motion.div className="sec-head" {...reveal}>
            <p className="sec-eyebrow">{cms.text('routing', 'eyebrow', 'What we can help with')}</p>
            <h2 className="sec-title">{cms.text('routing', 'heading', 'Pick the topic that fits.')}</h2>
            <p className="sec-lead">
              {cms.text('routing', 'body',
                'Choosing a topic in the form below helps the right person pick your message up.')}
            </p>
          </motion.div>

          <div className="res-grid cols-4">
            {TOPICS.map((topic, i) => {
              const Icon = topic.icon;
              return (
                <motion.div className="res-card" key={topic.title} {...stagger(i)}>
                  <span className="res-card-icon"><Icon size={17} strokeWidth={1.9} /></span>
                  <h3>{topic.title}</h3>
                  <p>{topic.handles}</p>
                  {topic.to && (
                    <Link to={topic.to} className="res-card-foot" style={{ textDecoration: 'none' }}>
                      Open the process <ChevronRight size={13} strokeWidth={2.5} />
                    </Link>
                  )}
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>
      )}

      {/* ─── Form + what to include ─── */}
      {cms.on('form') && (
      <section className="ent-section alt">
        <div className="container">
          <motion.div className="sec-head" {...reveal}>
            <p className="sec-eyebrow">{cms.text('form', 'eyebrow', 'Send a message')}</p>
            <h2 className="sec-title">{cms.text('form', 'heading', 'Write to us here.')}</h2>
            <p className="sec-lead">
              {cms.text('form', 'body',
                'Your message is stored with a reference number so it can be followed up.')}
            </p>
          </motion.div>

          <div className="ent-split">
            <div className="ent-card" style={{ padding: '28px' }}>
              {reference ? (
                <div className="ent-form-success" role="status">
                  <CheckCircle2 size={18} /> {cms.text('form', 'success',
                    'Message received.')} Your reference is {reference}; our team will contact you.
                </div>
              ) : (
                <form className="ent-form" onSubmit={submit}>
                  <div className="ent-form-row">
                    <div className="ent-field">
                      <label htmlFor="c-name">Full name <span className="req">*</span></label>
                      <input id="c-name" className="ent-input" required placeholder="Your name"
                        value={form.name} onChange={field('name')} autoComplete="name" />
                    </div>
                    <div className="ent-field">
                      <label htmlFor="c-company">Company</label>
                      <input id="c-company" className="ent-input" placeholder="Registered entity name"
                        value={form.company} onChange={field('company')} autoComplete="organization" />
                    </div>
                  </div>

                  <div className="ent-form-row">
                    <div className="ent-field">
                      <label htmlFor="c-email">Work email <span className="req">*</span></label>
                      <input id="c-email" type="email" className="ent-input" required placeholder="you@company.com"
                        value={form.email} onChange={field('email')} autoComplete="email" />
                    </div>
                    <div className="ent-field">
                      <label htmlFor="c-phone">Mobile</label>
                      <input id="c-phone" type="tel" className="ent-input" placeholder="+91"
                        value={form.phone} onChange={field('phone')} autoComplete="tel" />
                    </div>
                  </div>

                  <div className="ent-field">
                    <label htmlFor="c-topic">Topic <span className="req">*</span></label>
                    <select id="c-topic" required value={form.topic} onChange={field('topic')}>
                      <option value="" disabled>Select…</option>
                      {TOPIC_OPTIONS.map(t => <option key={t}>{t}</option>)}
                    </select>
                  </div>

                  <div className="ent-field">
                    <label htmlFor="c-lot">Lot / Transaction ID</label>
                    <input id="c-lot" className="ent-input" placeholder="If your question is about a specific lot"
                      value={form.lot} onChange={field('lot')} />
                  </div>

                  <div className="ent-field">
                    <label htmlFor="c-msg">Message <span className="req">*</span></label>
                    <textarea id="c-msg" className="ent-textarea" required
                      placeholder="What you expected, what happened, and any dates or amounts involved."
                      value={form.message} onChange={field('message')} />
                  </div>

                  {/* Honeypot: off-screen, out of the tab order, hidden from assistive tech. */}
                  <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                    <label htmlFor="c-website">Leave this field empty</label>
                    <input id="c-website" name="website" type="text" tabIndex={-1} autoComplete="off"
                      value={website} onChange={e => setWebsite(e.target.value)} />
                  </div>

                  {error && (
                    <p role="alert" style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, color: 'var(--color-danger, #c73030)', fontSize: '13.5px', fontWeight: 600 }}>
                      <AlertCircle size={15} /> {error}
                    </p>
                  )}

                  <button type="submit" className="btn btn-primary" style={{ justifySelf: 'start' }} disabled={sending}>
                    <Send size={16} style={{ marginRight: '8px' }} />
                    {sending ? 'Sending…' : cms.text('form', 'submit_label', 'Send message')}
                  </button>
                </form>
              )}
            </div>

            <aside className="ent-aside-sticky" style={{ display: 'grid', gap: '14px' }}>
              <div className="ent-contact-card">
                <div className="ci"><ShieldCheck size={20} /></div>
                <div>
                  <h4>Not satisfied with a reply?</h4>
                  <Link to="/grievance">Escalate through Grievance Redressal →</Link>
                </div>
              </div>
              <div className="ent-contact-card">
                <div className="ci"><HelpCircle size={20} /></div>
                <div>
                  <h4>Faster than writing</h4>
                  <Link to="/faqs">Answers to common questions →</Link>
                </div>
              </div>
              <div className="ent-contact-card">
                <div className="ci"><Users size={20} /></div>
                <div>
                  <h4>Want to join?</h4>
                  <Link to="/request-access">Request access →</Link>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </section>
      )}

      {/* ─── What to include ─── */}
      <section className="res-band">
        <div className="container">
          <motion.div className="sec-head" {...reveal}>
            <p className="sec-eyebrow">Help us help you</p>
            <h2 className="sec-title">Four details that make a message easy to act on.</h2>
            <p className="sec-lead">
              A first reply that has to ask for information costs a full cycle. Include these and
              your message can be acted on instead of answered with a question.
            </p>
          </motion.div>

          <div className="res-grid cols-4">
            {INCLUDE.map((item, i) => (
              <motion.article className="res-band-card" key={item.k} {...stagger(i)}>
                <span className="res-band-icon"><ClipboardList size={17} strokeWidth={1.9} /></span>
                <h3>{item.k}</h3>
                <p>{item.v}</p>
              </motion.article>
            ))}
          </div>

          <p className="res-band-note">
            We can only discuss an account with the email address it is registered to. If you are
            writing on behalf of a colleague, ask them to copy you in rather than writing as them.
          </p>
        </div>
      </section>

      {/* ─── Registered address — only once an administrator has published it ─── */}
      {contact?.registeredAddress && (
      <section className="ent-section">
        <div className="container">
          <motion.div className="sec-head" {...reveal}>
            <p className="sec-eyebrow">{cms.text('offices', 'eyebrow', 'Registered address')}</p>
          </motion.div>
          <div className="res-grid cols-3">
            <motion.article className="res-card" {...stagger(0)}>
              <p style={{ display: 'flex', gap: '8px', marginBottom: '0' }}>
                <MapPin size={13} strokeWidth={2} style={{ flexShrink: 0, marginTop: '3px', color: 'var(--primary)' }} aria-hidden="true" />
                {contact.registeredAddress}
              </p>
            </motion.article>
          </div>
        </div>
      </section>
      )}

      {/* ─── Where next ─── */}
      <section className="ent-section alt">
        <div className="container">
          <div className="res-grid cols-3">
            <Link to="/help-center" className="res-card">
              <span className="res-card-icon"><LifeBuoy size={17} strokeWidth={1.9} /></span>
              <h3>Help Center</h3>
              <p>Common situations with the actual next step — many need no contact at all.</p>
              <span className="res-card-foot">Find your situation <ChevronRight size={13} strokeWidth={2.5} /></span>
            </Link>
            <Link to="/knowledge-center" className="res-card">
              <span className="res-card-icon"><Users size={17} strokeWidth={1.9} /></span>
              <h3>Knowledge Center</h3>
              <p>Grade reference, document checklists and the trade glossary.</p>
              <span className="res-card-foot">Open the reference <ChevronRight size={13} strokeWidth={2.5} /></span>
            </Link>
            <Link to="/grievance" className="res-card">
              <span className="res-card-icon"><Scale size={17} strokeWidth={1.9} /></span>
              <h3>Grievance Redressal</h3>
              <p>Formal complaints, with a reference number you can use to track them.</p>
              <span className="res-card-foot">Raise a complaint <ChevronRight size={13} strokeWidth={2.5} /></span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ContactUs;
