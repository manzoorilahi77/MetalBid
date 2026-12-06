import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, CheckCircle2, Loader2, MapPin, ShieldCheck, Send, AlertCircle,
} from 'lucide-react';
import { submitEnquiry } from '../../api/publicApi';
import { check } from '../checkout/validators';
import { Field, Textarea, Segments, useFormState } from '../checkout/ui';
import '../styles/checkout.css';

/* ---------------------------------------------------------------------------
   Request access.

   FerroBid does not sell a plan from this site. A visitor who wants to buy or
   sell sends an enquiry; it is stored on the server as a membership enquiry,
   gets a reference, and the team follows up. Nothing here takes payment or
   creates an account — registering is /auth?tab=register.
   --------------------------------------------------------------------------- */

const INTERESTS = [
  { value: 'buyer', label: 'Buyer' },
  { value: 'seller', label: 'Seller' },
  { value: 'other', label: 'Other' },
];

const RequestAccess = () => {
  const f = useFormState({ name: '', email: '', phone: '', company: '', message: '' });
  const [interest, setInterest] = useState('buyer');
  /* A honeypot: people never see it, so only a script fills it in. The server
     treats a non-empty value as spam. */
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

  const validators = useMemo(() => ({
    name: check.required('Full name'),
    email: check.email,
    phone: check.optionalPhone,
    message: check.required('A short message'),
  }), []);

  const submit = async (e) => {
    e.preventDefault();
    if (!f.validateAll(validators)) return;
    setSending(true);
    setError('');
    const res = await submitEnquiry({
      kind: 'membership',
      name: f.values.name.trim(),
      email: f.values.email.trim(),
      phone: f.values.phone.trim() || undefined,
      company: f.values.company.trim() || undefined,
      interest,
      message: f.values.message.trim(),
      website,
    });
    setSending(false);
    if (!res.ok) { setError(res.error ?? 'Could not send your enquiry'); return; }
    setReference(res.data?.reference ?? '');
  };

  if (reference) {
    return (
      <div className="ck-page">
        <div className="container ck-shell ck-shell-narrow">
          <motion.div className="ck-done" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <div className="ck-done-mark"><CheckCircle2 size={30} /></div>
            <h1>Thank you, we have your enquiry.</h1>
            <p className="ck-done-lead">
              Your reference is <strong>{reference}</strong>; our team will contact you. Please quote it if you write to us again.
            </p>
            <Link to="/" className="ck-done-link">Back to the public site</Link>
          </motion.div>
        </div>
      </div>
    );
  }

  return (
    <div className="ck-page">
      <div className="container ck-shell">
        <Link to="/pricing" className="ck-back"><ArrowLeft size={15} /> Back to fees &amp; access</Link>

        <div className="ck-head">
          <h1>Request access to FerroBid</h1>
          <p>Tell us a little about you and what you want to do. Our team will get back to you.</p>
        </div>

        <div className="ck-grid">
          <div className="ck-main">
            <form className="ck-card" onSubmit={submit} noValidate>
              <div className="ck-fields">
                <Segments label="I am a" options={INTERESTS} value={interest} onChange={setInterest} />
                <Field id="name" label="Full name" value={f.values.name} onChange={f.set('name')}
                  onBlur={f.blur('name', validators.name)} error={f.errors.name} touched={f.touched.name}
                  autoComplete="name" />
                <Field id="email" label="Email" type="email" value={f.values.email} onChange={f.set('email')}
                  onBlur={f.blur('email', check.email)} error={f.errors.email} touched={f.touched.email}
                  autoComplete="email" />
                <Field id="phone" label="Mobile number" value={f.values.phone} onChange={f.set('phone')}
                  onBlur={f.blur('phone', check.optionalPhone)} error={f.errors.phone} touched={f.touched.phone}
                  inputMode="tel" autoComplete="tel" />
                <Field id="company" label="Company / firm" value={f.values.company} onChange={f.set('company')}
                  autoComplete="organization" />
                <Textarea id="message" label="Message" value={f.values.message} onChange={f.set('message')}
                  onBlur={f.blur('message', validators.message)} error={f.errors.message} touched={f.touched.message}
                  placeholder="What you want to buy or sell, and anything you would like us to know." rows={4} />
              </div>

              {/* Honeypot: off-screen, out of the tab order, hidden from assistive tech. */}
              <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
                <label htmlFor="website">Leave this field empty</label>
                <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off"
                  value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>

              <AnimatePresence>
                {error && (
                  <motion.p role="alert" className="ck-err ck-err-block"
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    <AlertCircle size={12} /> {error}
                  </motion.p>
                )}
              </AnimatePresence>

              <button type="submit" className="ck-primary" disabled={sending}>
                {sending
                  ? (<><Loader2 size={16} className="ck-spin" /> Sending…</>)
                  : (<><Send size={16} /> Send enquiry <ArrowRight size={16} /></>)}
              </button>
            </form>
          </div>

          <aside className="ck-side">
            <div className="ck-summary">
              <div className="ck-summary-head">
                <span className="ck-summary-eyebrow">What happens next</span>
                <h3>Enquiry, then onboarding</h3>
                <p>No payment is taken on this site.</p>
              </div>

              <ul className="ck-summary-perks">
                <li><ShieldCheck size={13} /> Bidders are approved by FerroBid staff after KYC before they can bid</li>
                <li><ShieldCheck size={13} /> Fees are agreed during onboarding</li>
                <li><MapPin size={13} /> Launch market: Karnataka</li>
              </ul>

              <div className="ck-summary-foot">
                Ready to register your firm now? <Link to="/auth?tab=register">Create an account</Link>.
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default RequestAccess;
