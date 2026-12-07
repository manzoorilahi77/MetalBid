/* ---------------------------------------------------------------------------
   Grievance Redressal

   Somebody opens this page because a trade went wrong and they want to know
   two things: how long until someone looks at it, and what happens if the
   answer is unsatisfactory. The previous version had the four-step process and
   an escalation table but nothing a complainant could act on — no statement of
   what to attach, no way to check a ticket, and no mention of the statutory
   backstop that exists behind our own SLA.

   This version states the rights that sit behind the process, tells the reader
   exactly what evidence makes a complaint resolvable, stores each complaint on
   the server with a reference, and lets the complainant look it up. The officer
   details come from the platform's published settings and are shown only once an
   administrator has filled them in.
--------------------------------------------------------------------------- */
import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Scale, Clock, UserCheck, CheckCircle2, Mail, Send, Check, Phone,
  ChevronRight, Search, Info, ShieldCheck, AlertCircle,
  FileSearch, Gavel, Landmark
} from 'lucide-react';
import { Accordion } from '../components/PageShell';
import { useCmsPage } from '../../api/hooks/useCmsPage';
import { submitGrievance, trackGrievance } from '../../api/publicApi';
import { usePublicContact } from '../hooks/usePublicContact';
import '../styles/enterprise.css';
import '../styles/support.css';

const STEPS = [
  {
    n: '01', when: 'Step 1', title: 'Raise it',
    desc: 'Submit the form below with your lot or transaction ID and any supporting evidence.'
  },
  {
    n: '02', when: 'Step 2', title: 'Reference',
    desc: 'You are given a reference number on screen. Keep it: it is how you track the complaint and how you refer to it later.'
  },
  {
    n: '03', when: 'Step 3', title: 'Review',
    desc: 'We look at the records held for the transaction — inspection report, bid log, weighbridge slip and payment records — against your account.'
  },
  {
    n: '04', when: 'Step 4', title: 'Outcome',
    desc: 'You are told the outcome and, if corrective action is due, what happens next. Status updates appear in the tracker below.'
  }
];

/* A complaint stalls for one reason more than any other: it arrives without
   the record needed to check it. Say so up front. */
const EVIDENCE = [
  { k: 'Lot or transaction ID', v: 'The FA-number on your sale confirmation letter. Without it we are searching by guesswork.' },
  { k: 'What you expected vs what you got', v: 'Stated plainly. "Grade below listing" is actionable; "poor quality" is not.' },
  { k: 'Dated photographs', v: 'Taken at the gate or on arrival, showing the material and, where possible, the vehicle.' },
  { k: 'Weighbridge slip', v: 'Essential for any quantity or short-weight claim. Raise weight disputes at the gate, before the vehicle leaves.' },
  { k: 'Payment reference', v: 'UTR or UPI reference for any payment or refund issue, with the date and amount.' },
  { k: 'What outcome you want', v: 'Refund, adjustment, re-inspection or replacement. It shapes which team picks the case up.' }
];

/* The rights are real and worth stating: an e-commerce platform in India owes
   these regardless of what its own policy says. */
const RIGHTS = [
  {
    icon: Clock, title: 'A response within fixed time',
    text: 'A grievance officer must acknowledge your complaint within 48 hours and redress it within one month of receipt. That is the floor you are entitled to.'
  },
  {
    icon: UserCheck, title: 'A named officer',
    text: 'You are entitled to the name and contact details of the grievance officer handling your case — not a shared inbox with nobody accountable behind it.'
  },
  {
    icon: FileSearch, title: 'Reasons, in writing',
    text: 'If a complaint is rejected, you get the reasoning and the records it was based on — not a one-line decline.'
  },
  {
    icon: ShieldCheck, title: 'No penalty for complaining',
    text: 'Raising a grievance never affects your account standing, your bidding access, or your position on any open lot.'
  },
  {
    icon: Gavel, title: 'Escalation beyond us',
    text: 'If our process fails you, the National Consumer Helpline and the consumer commissions remain open to you. Using our process first does not waive that.'
  },
  {
    icon: Landmark, title: 'Your records, on request',
    text: 'You can ask for the inspection report, bid log and settlement working for your own transaction at any time, complaint or not.'
  }
];

/* The server files a complaint under one of six categories. */
const CATEGORIES = [
  { value: 'bidding', label: 'Bidding & auction conduct' },
  { value: 'payment', label: 'Payment / refund' },
  { value: 'account', label: 'Account / KYC' },
  { value: 'privacy', label: 'Privacy & personal data' },
  { value: 'content', label: 'Lot description / material' },
  { value: 'other', label: 'Other' }
];

const STATUS_LABEL = {
  open: 'Open',
  in_review: 'In review',
  resolved: 'Resolved',
  closed: 'Closed'
};

const EMPTY_FORM = {
  name: '', email: '', phone: '', category: '', subject: '', relatedRef: '', outcome: '', incidentDate: '', message: ''
};

/* The server has no outcome or incident-date fields, so they ride at the head
   of the description where whoever reads the complaint sees them first. */
const composeMessage = form => {
  const head = [
    form.outcome && `Outcome sought: ${form.outcome}`,
    form.incidentDate && `Date of incident: ${form.incidentDate}`
  ].filter(Boolean);
  return head.length ? `${head.join('\n')}\n\n${form.message.trim()}` : form.message.trim();
};

const formatWhen = iso => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
};

const FAQ = [
  { q: 'What can I raise a grievance about?', a: 'Material discrepancies, payment or refund issues, auction conduct concerns, KYC delays, or any conduct that violates our platform policies.' },
  { q: 'How do I track my complaint?', a: 'Use the reference shown when you submitted the complaint, together with the email address you used. Enter both in the tracker on this page, and quote the reference in any follow-up.' },
  { q: 'What if my grievance is not resolved?', a: 'Write to us again quoting the same reference rather than filing a new complaint. The remedies listed under "Your rights" above remain open to you.' },
  { q: 'Can I raise a grievance about a lot I have already lifted?', a: 'Yes, but it is much harder to substantiate. Quantity and condition disputes should be raised at the gate before the vehicle leaves, and material you intend to dispute should not be lifted or processed.' },
  { q: 'Is there a time limit for raising a complaint?', a: 'Check the terms that applied to your sale. Whatever the deadline, a complaint is easier to settle the sooner it is raised, because evidence weakens as records age.' },
  { q: 'Will raising a complaint affect my bidding access?', a: 'No. A grievance is not a mark against your account. Access is only ever restricted for non-payment, invalid KYC or conduct breaches — never for complaining.' }
];

export const Grievance = () => {
  /* The public site is what visitors actually see, so this is where published
     CMS copy has to land — the Sub Admin's editor writes to these exact section
     keys under route '/grievance'. Every accessor takes the string this page
     already hardcoded as its fallback, so nothing changes on screen until
     somebody publishes. The form and the officer block are locked on — a
     complainant must always be able to reach them — so there are no cms.on()
     gates on this page. See api/hooks/useCmsPage.ts. */
  const cms = useCmsPage('/grievance');
  const reduceMotion = useReducedMotion();
  const contact = usePublicContact();
  const officer = contact?.grievanceOfficer ?? null;

  const [form, setForm] = useState(EMPTY_FORM);
  /* A honeypot: a person never sees this field, so only a script fills it in. */
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [reference, setReference] = useState('');

  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [status, setStatus] = useState(null);

  const field = key => e => setForm(prev => ({ ...prev, [key]: e.target.value }));

  const submit = async e => {
    e.preventDefault();
    setSending(true);
    setSendError('');
    const res = await submitGrievance({
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || undefined,
      category: form.category,
      subject: form.subject.trim(),
      message: composeMessage(form),
      relatedRef: form.relatedRef.trim() || undefined,
      website
    });
    setSending(false);
    if (!res.ok) { setSendError(res.error ?? 'Could not record your grievance'); return; }
    setReference(res.data?.reference ?? '');
  };

  const track = async e => {
    e.preventDefault();
    setTracking(true);
    setTrackError('');
    setStatus(null);
    const res = await trackGrievance(trackRef, trackEmail);
    setTracking(false);
    if (!res.ok) { setTrackError(res.error ?? 'Could not look that up'); return; }
    setStatus(res.data ?? null);
  };

  /* Transform-only reveals: if a viewport callback never fires, a section is
     still fully readable — just a few pixels low. */
  const reveal = reduceMotion ? {} : {
    initial: { y: 18 },
    whileInView: { y: 0 },
    viewport: { once: true, amount: 0.12 },
    transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] }
  };

  const stagger = i => (reduceMotion ? {} : {
    initial: { y: 20 },
    whileInView: { y: 0 },
    viewport: { once: true, amount: 0.2 },
    transition: { duration: 0.5, delay: Math.min(i, 4) * 0.07, ease: [0.16, 1, 0.3, 1] }
  });

  return (
    <div className="ent-page doc-page">
      {/* ─── Hero ─── */}
      <header className="gr-hero">
        <div className="container">
          <nav className="ent-breadcrumb" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <ChevronRight size={13} aria-hidden="true" />
            <span>Support</span>
            <ChevronRight size={13} aria-hidden="true" />
            <span className="crumb-current" aria-current="page">Grievance Redressal</span>
          </nav>

          <div className="gr-hero-inner">
            <p className="ent-hero-eyebrow"><Scale size={13} aria-hidden="true" /> Grievance Redressal</p>
            <h1 className="doc-hero-title">Something went wrong. Here is how to raise it.</h1>
            <p className="doc-hero-lead">
              Every complaint is stored with a reference number. Use that reference, with your
              email address, to check on it below.
            </p>
          </div>

        </div>
      </header>

      {/* ─── Process ─── */}
      <section className="ent-section">
        <div className="container">
          <motion.div className="sec-head" {...reveal}>
            <p className="sec-eyebrow">How it works</p>
            <h2 className="sec-title">Four stages from complaint to outcome.</h2>
            <p className="sec-lead">
              What happens between raising a complaint and hearing back, in order.
            </p>
          </motion.div>

          <ol className="gr-steps">
            {STEPS.map((step, i) => (
              <motion.li className="gr-step" key={step.n} {...stagger(i)}>
                <div className="gr-step-top">
                  <span className="gr-step-n">{step.n}</span>
                  <span className="gr-step-when">{step.when}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      {/* ─── Your rights (dark band) ─── */}
      <section className="gr-rights">
        <div className="container">
          <motion.div className="sec-head" {...reveal}>
            <p className="sec-eyebrow">Your rights</p>
            <h2 className="sec-title">What you are owed, regardless of our policy.</h2>
            <p className="sec-lead">
              An e-commerce platform operating in India carries statutory redressal duties. The
              points below are yours by right, not by our goodwill.
            </p>
          </motion.div>

          <div className="gr-rights-grid">
            {RIGHTS.map((right, i) => {
              const Icon = right.icon;
              return (
                <motion.article className="gr-right" key={right.title} {...stagger(i)}>
                  <span className="gr-right-icon"><Icon size={17} strokeWidth={1.9} /></span>
                  <h3>{right.title}</h3>
                  <p>{right.text}</p>
                </motion.article>
              );
            })}
          </div>

          <p className="gr-rights-note">
            Timelines above reflect the Consumer Protection (E-Commerce) Rules, 2020. Nothing on
            this page limits any remedy otherwise available to you under law.
          </p>
        </div>
      </section>

      {/* ─── What to include ─── */}
      <section className="ent-section">
        <div className="container">
          <motion.div className="sec-head" {...reveal}>
            <p className="sec-eyebrow">Before you submit</p>
            <h2 className="sec-title">Six things that make a complaint resolvable.</h2>
            <p className="sec-lead">
              Complaints stall for one reason more than any other: they arrive without the record
              needed to check them. Attach these and the case moves on day one.
            </p>
          </motion.div>

          <ul className="gr-check">
            {EVIDENCE.map((item, i) => (
              <motion.li key={item.k} {...stagger(i)}>
                <span className="gr-check-mark"><Check size={13} strokeWidth={3} /></span>
                <span><strong>{item.k}</strong>{item.v}</span>
              </motion.li>
            ))}
          </ul>
        </div>
      </section>

      {/* ─── Form + officer ─── */}
      <section className="ent-section alt">
        <div className="container">
          <motion.div className="sec-head" {...reveal}>
            <p className="sec-eyebrow">{cms.text('form', 'eyebrow', 'Submit a complaint')}</p>
            <h2 className="sec-title">{cms.text('form', 'heading', 'Raise it here.')}</h2>
            <p className="sec-lead">
              {cms.text('form', 'lead',
                'Your complaint is stored on the server and you are given a reference number on screen.')}
            </p>
          </motion.div>

          <div className="ent-split">
            <div className="ent-card" style={{ padding: '28px' }}>
              {reference ? (
                <div className="ent-form-success" role="status">
                  <CheckCircle2 size={18} />{' '}
                  {cms.text('form', 'success_message', 'Complaint received.')} Your reference is {reference}. Keep it to track the complaint.
                </div>
              ) : (
                <form className="ent-form" onSubmit={submit}>
                  <div className="ent-form-row">
                    <div className="ent-field">
                      <label htmlFor="g-name">Full name <span className="req">*</span></label>
                      <input id="g-name" className="ent-input" required value={form.name} onChange={field('name')} autoComplete="name" />
                    </div>
                    <div className="ent-field">
                      <label htmlFor="g-id">Lot / Transaction ID</label>
                      <input id="g-id" className="ent-input" placeholder="If it relates to a specific lot" value={form.relatedRef} onChange={field('relatedRef')} />
                    </div>
                  </div>
                  <div className="ent-form-row">
                    <div className="ent-field">
                      <label htmlFor="g-email">Email <span className="req">*</span></label>
                      <input id="g-email" type="email" className="ent-input" required value={form.email} onChange={field('email')} autoComplete="email" />
                    </div>
                    <div className="ent-field">
                      <label htmlFor="g-phone">Mobile</label>
                      <input id="g-phone" type="tel" className="ent-input" placeholder="+91" value={form.phone} onChange={field('phone')} autoComplete="tel" />
                    </div>
                  </div>
                  <div className="ent-form-row">
                    <div className="ent-field">
                      <label htmlFor="g-type">Category <span className="req">*</span></label>
                      <select id="g-type" required value={form.category} onChange={field('category')}>
                        <option value="" disabled>Select…</option>
                        {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                      </select>
                    </div>
                    <div className="ent-field">
                      <label htmlFor="g-subject">Subject <span className="req">*</span></label>
                      <input id="g-subject" className="ent-input" required value={form.subject} onChange={field('subject')} />
                    </div>
                  </div>
                  <div className="ent-form-row">
                    <div className="ent-field">
                      <label htmlFor="g-outcome">Outcome you are seeking</label>
                      <select id="g-outcome" value={form.outcome} onChange={field('outcome')}>
                        <option value="">Select…</option>
                        <option>Refund</option>
                        <option>Price adjustment</option>
                        <option>Re-inspection</option>
                        <option>Replacement lot</option>
                        <option>Explanation only</option>
                      </select>
                    </div>
                    <div className="ent-field">
                      <label htmlFor="g-date">Date of incident</label>
                      <input id="g-date" type="date" className="ent-input" value={form.incidentDate} onChange={field('incidentDate')} />
                    </div>
                  </div>
                  <div className="ent-field">
                    <label htmlFor="g-desc">Describe your grievance <span className="req">*</span></label>
                    <textarea
                      id="g-desc"
                      className="ent-textarea"
                      required
                      value={form.message}
                      onChange={field('message')}
                      placeholder={cms.text('form', 'description_placeholder',
                        'What you expected, what you received, and any dates, weights and amounts involved.')}
                    />
                  </div>

                  {/* Honeypot: off-screen, out of the tab order, hidden from assistive tech. */}
                  <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                    <label htmlFor="g-website">Leave this field empty</label>
                    <input id="g-website" name="website" type="text" tabIndex={-1} autoComplete="off"
                      value={website} onChange={e => setWebsite(e.target.value)} />
                  </div>

                  {sendError && (
                    <p role="alert" style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0, color: 'var(--color-danger, #c73030)', fontSize: '13.5px', fontWeight: 600 }}>
                      <AlertCircle size={15} /> {sendError}
                    </p>
                  )}

                  <button type="submit" className="btn btn-primary" style={{ justifySelf: 'start' }} disabled={sending}>
                    <Send size={16} style={{ marginRight: '8px' }} />{' '}
                    {sending ? 'Submitting…' : cms.text('form', 'submit_label', 'Submit complaint')}
                  </button>
                </form>
              )}
            </div>

            <aside className="ent-aside-sticky" style={{ display: 'grid', gap: '14px' }}>
              <div className="ent-contact-card">
                <div className="ci"><UserCheck size={20} /></div>
                <div>
                  <h4>Grievance Officer</h4>
                  {officer ? (
                    <p>
                      {officer.name}
                      {officer.address && (<><br />{officer.address}</>)}
                    </p>
                  ) : (
                    <p>The grievance officer&rsquo;s details will be published here.</p>
                  )}
                </div>
              </div>
              {officer?.email && (
                <div className="ent-contact-card">
                  <div className="ci"><Mail size={20} /></div>
                  <div>
                    <h4>Email</h4>
                    <a href={`mailto:${officer.email}`}>{officer.email}</a>
                  </div>
                </div>
              )}
              {officer?.phone && (
                <div className="ent-contact-card">
                  <div className="ci"><Phone size={20} /></div>
                  <div>
                    <h4>Phone</h4>
                    <a href={`tel:${officer.phone.replace(/\s/g, '')}`}>{officer.phone}</a>
                  </div>
                </div>
              )}
            </aside>
          </div>
        </div>
      </section>

      {/* ─── Track a grievance ─── */}
      <section className="ent-section">
        <div className="container">
          <motion.div className="sec-head" {...reveal}>
            <p className="sec-eyebrow">Track a grievance</p>
            <h2 className="sec-title">Check where your complaint has reached.</h2>
            <p className="sec-lead">
              Enter the reference you were given when you submitted it, with the email address you
              used, to see its current status and any updates.
            </p>
          </motion.div>

          <motion.div {...reveal}>
            <div className="ent-card" style={{ padding: '28px', maxWidth: '640px' }}>
              <form className="ent-form" onSubmit={track}>
                <div className="ent-form-row">
                  <div className="ent-field">
                    <label htmlFor="t-ref">Reference <span className="req">*</span></label>
                    <input id="t-ref" className="ent-input" required value={trackRef}
                      onChange={e => setTrackRef(e.target.value)} placeholder="The reference you were given" />
                  </div>
                  <div className="ent-field">
                    <label htmlFor="t-email">Email <span className="req">*</span></label>
                    <input id="t-email" type="email" className="ent-input" required value={trackEmail}
                      onChange={e => setTrackEmail(e.target.value)} autoComplete="email" />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary" style={{ justifySelf: 'start' }} disabled={tracking}>
                  <Search size={14} strokeWidth={2.5} style={{ marginRight: '6px' }} />
                  {tracking ? 'Looking up…' : 'Track'}
                </button>
              </form>
            </div>

            {trackError && (
              <div className="gr-track-result" role="alert">
                <AlertCircle size={15} strokeWidth={2} aria-hidden="true" />
                <span>{trackError}</span>
              </div>
            )}

            {status && (
              <div className="gr-track-result" role="status">
                <Info size={15} strokeWidth={2} aria-hidden="true" />
                <div>
                  <strong>{status.reference}</strong> — {STATUS_LABEL[status.status] ?? status.status}<br />
                  {status.subject} · {status.category} · raised {formatWhen(status.createdAt)}
                  {status.updates.length > 0 && (
                    <ul style={{ margin: '8px 0 0', paddingLeft: '18px' }}>
                      {status.updates.map(u => (
                        <li key={`${u.at}-${u.text}`}>{formatWhen(u.at)} — {u.text}</li>
                      ))}
                    </ul>
                  )}
                  {status.updates.length === 0 && <><br />No updates yet.</>}
                </div>
              </div>
            )}
          </motion.div>
        </div>
      </section>

      {/* ─── FAQ ─── */}
      <section className="ent-section">
        <div className="container">
          <motion.div className="sec-head" {...reveal}>
            <p className="sec-eyebrow">Common questions</p>
            <h2 className="sec-title">Before you raise one.</h2>
          </motion.div>
          <div style={{ maxWidth: '840px' }}>
            <Accordion items={FAQ} defaultOpen={0} />
          </div>
        </div>
      </section>

      {/* ─── Close ─── */}
      <section className="ent-section alt">
        <div className="container">
          <div className="faq-help-grid">
            <Link to="/contact" className="faq-help-card">
              <span className="faq-help-icon"><Mail size={17} strokeWidth={1.9} /></span>
              <h4>Talk to support first</h4>
              <p>A question about a refund or a missing invoice may be quicker to settle by writing to support.</p>
              <span className="faq-help-value">Contact the desk <ChevronRight size={13} strokeWidth={2.5} /></span>
            </Link>
            <Link to="/faqs" className="faq-help-card">
              <span className="faq-help-icon"><Scale size={17} strokeWidth={1.9} /></span>
              <h4>Check the FAQs</h4>
              <p>Weighment, lifting windows and payment deadlines are covered in detail.</p>
              <span className="faq-help-value">Read the answers <ChevronRight size={13} strokeWidth={2.5} /></span>
            </Link>
            <Link to="/terms" className="faq-help-card">
              <span className="faq-help-icon"><Gavel size={17} strokeWidth={1.9} /></span>
              <h4>Read the terms</h4>
              <p>Dispute resolution, governing law and the obligations on each side of a trade.</p>
              <span className="faq-help-value">Terms &amp; Conditions <ChevronRight size={13} strokeWidth={2.5} /></span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Grievance;
