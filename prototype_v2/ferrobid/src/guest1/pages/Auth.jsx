import React, { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Eye, EyeOff, Mail, Lock, User, Phone, Building2,
  ArrowLeft, ShieldCheck, CheckCircle, AlertCircle,
  Loader2, ArrowRight, Globe, Gavel, TrendingUp,
  Award, Users, Zap, ShoppingBag, Package, ClipboardCheck, BarChart3, IndianRupee
} from 'lucide-react';
import { useStore, ROLE_HOME, ROLE_LABEL, DEMO_LOGINS, DEMO_PASSWORD } from '../../store/store';
import {
  registerRemote, verifyOtpRemote, resendOtpRemote, forgotPasswordRemote, recoverPasswordRemote,
} from '../../api/identity';
import { changePassword as changePasswordRemote } from '../../api/auth';
import { passwordProblem, normalizePhone, gstinProblem } from '../../lib/validators';
import { asset } from '../utils/asset';

/* Quick demo sign-in — one click fills + submits the matching demo account so
   every role's portal is reachable straight from this page without anyone
   needing to know the credentials in store.ts. */
/* Laid out 3-per-row: the two market-side roles plus their manager, then the
   three operating roles, then the two admin tiers.

   `tier` is what the card is coloured by. Eight identically-styled pills made
   the grid read as one undifferentiated block; colouring by which side of the
   business a role sits on lets you find the one you want without reading all
   eight labels. Market-side is ember (the brand), operations steel, Finance the
   money green used everywhere else for rupee figures, and the admin tiers
   maroon. The accents themselves are defined in auth.css under [data-tier].

   Super Admin is deliberately not here, and not anywhere else a visitor can
   see: it is the developers' break-glass account, reached only by typing its
   credentials into the form above. See store.ts. */
const QUICK_LOGIN_ROLES = [
  { role: 'buyer', icon: ShoppingBag, tier: 'market' },
  { role: 'seller', icon: Package, tier: 'market' },
  { role: 'exec_manager', icon: BarChart3, tier: 'ops' },
  { role: 'field_exec', icon: ClipboardCheck, tier: 'ops' },
  { role: 'auction_manager', icon: Gavel, tier: 'ops' },
  { role: 'finance_admin', icon: IndianRupee, tier: 'money' },
  { role: 'ceo', icon: TrendingUp, tier: 'admin' },
  { role: 'sub_admin', icon: ShieldCheck, tier: 'admin' },
];
/* Only a demo build has the one-click panel at all (FB-006): DEMO_ENABLED is a
   build-time constant, so a production bundle carries neither the accounts nor
   the shared password. */
const SHOW_DEMO = import.meta.env.VITE_DEMO === '1';
const DEMO_EMAIL_BY_ROLE = SHOW_DEMO
  ? Object.fromEntries(Object.entries(DEMO_LOGINS).map(([email, role]) => [role, email]))
  : {};

/* ─── helpers ─── */
const validate = {
  email: (v) => {
    if (!v) return 'Email is required';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter a valid email address';
    return '';
  },
  /* Signing in only needs a password to have been typed; the strength rule
     belongs to choosing one (below), and the server owns it. */
  password: (v) => (v ? '' : 'Password is required'),
  newPassword: (v, who) => passwordProblem(v, who) ?? '',
  gstin: (v) => (v ? gstinProblem(v) ?? '' : ''),
  name: (v) => {
    if (!v) return 'Full name is required';
    if (v.trim().split(' ').length < 2) return 'Enter your full name (first & last)';
    return '';
  },
  phone: (v) => {
    if (!v) return 'Phone number is required';
    if (!normalizePhone(v)) return 'Enter a valid 10-digit Indian mobile number';
    return '';
  },
  company: (v) => {
    if (!v) return 'Company / Organisation name is required';
    return '';
  },
  confirmPassword: (v, pw) => {
    if (!v) return 'Please confirm your password';
    if (v !== pw) return 'Passwords do not match';
    return '';
  },
};

const passwordStrength = (pw) => {
  let score = 0;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (passwordProblem(pw)) score = Math.min(score, 1);
  if (score <= 1) return { label: 'Weak', color: '#c73030', pct: 20 };
  if (score <= 2) return { label: 'Fair', color: '#b45309', pct: 40 };
  if (score <= 3) return { label: 'Good', color: '#eab308', pct: 60 };
  if (score <= 4) return { label: 'Strong', color: '#1e7f4f', pct: 80 };
  return { label: 'Excellent', color: '#1e7f4f', pct: 100 };
};

/* ─── floating input ─── */
const FloatingInput = ({
  id, label, type = 'text', icon: Icon, value, onChange, error, touched,
  onBlur, autoComplete, maxLength, inputMode
}) => {
  const [showPw, setShowPw] = useState(false);
  const isPw = type === 'password';
  const actualType = isPw ? (showPw ? 'text' : 'password') : type;

  return (
    <div className={`auth-field ${touched && error ? 'auth-field--error' : ''} ${touched && !error && value ? 'auth-field--valid' : ''}`}>
      <div className="auth-field-icon"><Icon size={16} /></div>
      <div className="auth-field-input-wrap">
        <input
          id={id}
          type={actualType}
          className={`auth-field-input ${value ? 'has-value' : ''}`}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          autoComplete={autoComplete}
          maxLength={maxLength}
          inputMode={inputMode}
          required
        />
        <label htmlFor={id} className="auth-field-label">{label}</label>
      </div>
      {isPw && (
        <button type="button" className="auth-pw-toggle" onClick={() => setShowPw(!showPw)} tabIndex={-1} aria-label="Toggle password visibility">
          {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      )}
      {touched && !error && value && (
        <div className="auth-field-check"><CheckCircle size={14} /></div>
      )}
      <AnimatePresence>
        {touched && error && (
          <motion.div
            className="auth-field-error"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
          >
            <AlertCircle size={10} /> {error}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

/* ─── password strength bar ─── */
const PasswordStrengthBar = ({ password }) => {
  if (!password) return null;
  const s = passwordStrength(password);
  return (
    <div className="auth-pw-strength">
      <div className="auth-pw-strength-track">
        <motion.div
          className="auth-pw-strength-fill"
          animate={{ width: `${s.pct}%`, backgroundColor: s.color }}
          transition={{ duration: 0.4 }}
        />
      </div>
      <span style={{ color: s.color, fontSize: '11px', fontWeight: 600 }}>{s.label}</span>
    </div>
  );
};

/* ─── main component ─── */
export const Auth = () => {
  const [searchParams] = useSearchParams();
  /* ?verify=<email> sends a visitor straight to the code entry for an account
     they have just registered (the paid funnel hands off here). */
  const verifyParam = searchParams.get('verify') ?? '';
  const initialTab = searchParams.get('tab') === 'register' || verifyParam ? 'register' : 'login';
  const signInRemote = useStore((s) => s.signInRemote);
  const adoptServerSession = useStore((s) => s.adoptServerSession);

  const [tab, setTab] = useState(initialTab);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  // Google/Facebook sign-in is not wired in this preview. The buttons stay —
  // they are part of the shipped design — but they say so instead of doing
  // nothing at all when a visitor presses them.
  const [socialNotice, setSocialNotice] = useState('');
  const [quickRole, setQuickRole] = useState(null);

  /* login form */
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [loginTouched, setLoginTouched] = useState({ email: false, password: false });
  const [loginErrors, setLoginErrors] = useState({ email: '', password: '' });

  /* register form — which permanent ID this account gets (Bidder ID vs Seller ID)
     is decided by this choice, made once, at signup. */
  const [regRole, setRegRole] = useState('buyer');
  const [regForm, setRegForm] = useState({ name: '', email: verifyParam, phone: '', company: '', gstin: '', password: '', confirmPassword: '' });
  const [regTouched, setRegTouched] = useState({ name: false, email: false, phone: false, company: false, gstin: false, password: false, confirmPassword: false });
  const [regErrors, setRegErrors] = useState({ name: '', email: '', phone: '', company: '', gstin: '', password: '', confirmPassword: '' });
  const [regError, setRegError] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);

  /* forgot password */
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotTouched, setForgotTouched] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotCode, setForgotCode] = useState('');
  const [forgotPw, setForgotPw] = useState('');

  /* A session whose password must be changed before anything else (FB-023). */
  const [force, setForce] = useState(null);
  const [forcePw, setForcePw] = useState({ current: '', next: '', confirm: '' });
  const [forceError, setForceError] = useState('');
  /* Arriving with ?force=1 (a reload while flagged): no password was just typed,
     so the form asks for the temporary one too. */
  useEffect(() => {
    if (searchParams.get('force') === '1') {
      setForcePw({ current: '', next: '', confirm: '' });
      setForce({ role: null });
    }
  }, [searchParams]);

  /* OTP Verification */
  const [otpStep, setOtpStep] = useState(Boolean(verifyParam));
  const [otpError, setOtpError] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [otpTimer, setOtpTimer] = useState(30);
  const otpRefs = useRef([]);

  useEffect(() => {
    if (otpStep && otpTimer > 0) {
      const t = setTimeout(() => setOtpTimer(otpTimer - 1), 1000);
      return () => clearTimeout(t);
    }
  }, [otpStep, otpTimer]);

  /* handlers */
  const handleLoginChange = (field) => (e) => {
    const val = e.target.value;
    setLoginForm((p) => ({ ...p, [field]: val }));
    if (loginTouched[field]) setLoginErrors((p) => ({ ...p, [field]: validate[field](val) }));
  };
  const handleLoginBlur = (field) => () => {
    setLoginTouched((p) => ({ ...p, [field]: true }));
    setLoginErrors((p) => ({ ...p, [field]: validate[field](loginForm[field]) }));
  };

  const handleRegChange = (field) => (e) => {
    const val = e.target.value;
    setRegForm((p) => ({ ...p, [field]: val }));
    if (regTouched[field]) {
      if (field === 'confirmPassword') {
        setRegErrors((p) => ({ ...p, [field]: validate.confirmPassword(val, regForm.password) }));
      } else {
        setRegErrors((p) => ({ ...p, [field]: validate[field](val) }));
      }
    }
  };
  const handleRegBlur = (field) => () => {
    setRegTouched((p) => ({ ...p, [field]: true }));
    if (field === 'confirmPassword') {
      setRegErrors((p) => ({ ...p, [field]: validate.confirmPassword(regForm[field], regForm.password) }));
    } else {
      setRegErrors((p) => ({ ...p, [field]: validate[field](regForm[field]) }));
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    const errors = { email: validate.email(loginForm.email), password: validate.password(loginForm.password) };
    setLoginErrors(errors);
    setLoginTouched({ email: true, password: true });
    if (errors.email || errors.password) return;
    setLoading(true);
    // The server is the only authority on who this is — see signInRemote in
    // store.ts. It hashes with scrypt, throttles by account and by address,
    // and hands back a real, working session; the offline `signIn` this used
    // to call never talked to it at all, so nothing after it ever had a
    // token to send.
    const res = await signInRemote(loginForm.email, loginForm.password);
    setLoading(false);
    if (!res.ok || !res.role) {
      /* One message for every way a sign-in can fail — see auth.ts. There is
         no "wrong email" vs "wrong password" to distinguish any more. */
      setLoginErrors((p) => ({ ...p, password: res.error ?? 'Invalid credentials' }));
      setLoginTouched((p) => ({ ...p, password: true }));
      return;
    }
    if (res.mustChangePassword) {
      // Support issued this password: it has to be replaced before anything else.
      setForcePw({ current: loginForm.password, next: '', confirm: '' });
      setForceError('');
      setForce({ role: res.role });
      return;
    }
    setSuccess('Login successful! Redirecting to your portal...');
    // Leave the /home router and open the manager portal for this role.
    setTimeout(() => { window.location.hash = ROLE_HOME[res.role]; }, 600);
  };

  /* One-click demo sign-in for a given role: fills the login form with that
     role's demo account, submits it for real, then hands off to the portal. */
  const quickLogin = async (role) => {
    const email = DEMO_EMAIL_BY_ROLE[role];
    if (!email) return;
    setTab('login');
    setLoginForm({ email, password: DEMO_PASSWORD });
    setLoginErrors({ email: '', password: '' });
    setLoginTouched({ email: true, password: true });
    setQuickRole(role);
    const res = await signInRemote(email, DEMO_PASSWORD);
    setQuickRole(null);
    if (!res.ok || !res.role) {
      setLoginErrors((p) => ({ ...p, password: res.error ?? 'Could not sign in to the demo account' }));
      setLoginTouched((p) => ({ ...p, password: true }));
      return;
    }
    setSuccess(`Signed in as ${ROLE_LABEL[res.role]}! Redirecting to your portal...`);
    setTimeout(() => { window.location.hash = ROLE_HOME[res.role]; }, 600);
  };

  const handleRegSubmit = async (e) => {
    e.preventDefault();
    const who = { email: regForm.email, name: regForm.name };
    const errors = {
      name: validate.name(regForm.name),
      email: validate.email(regForm.email),
      phone: validate.phone(regForm.phone),
      company: validate.company(regForm.company),
      gstin: regRole === 'seller' ? validate.gstin(regForm.gstin) : '',
      password: validate.newPassword(regForm.password, who),
      confirmPassword: validate.confirmPassword(regForm.confirmPassword, regForm.password),
    };
    setRegErrors(errors);
    setRegTouched({ name: true, email: true, phone: true, company: true, gstin: true, password: true, confirmPassword: true });
    if (Object.values(errors).some(Boolean) || !acceptTerms) return;
    setLoading(true);
    setRegError('');
    // A real account row is created on the server and a one-time code is
    // e-mailed. Nothing is signed in until that code is entered (FB-007).
    const res = await registerRemote({
      role: regRole,
      name: regForm.name.trim(),
      firm: regForm.company.trim(),
      email: regForm.email.trim().toLowerCase(),
      phone: regForm.phone,
      password: regForm.password,
      gstin: regRole === 'seller' && regForm.gstin ? regForm.gstin : undefined,
      acceptTerms: true,
    });
    setLoading(false);
    if (!res.ok) { setRegError(res.error ?? 'Could not create the account'); return; }
    setOtpError('');
    setOtp(['', '', '', '', '', '']);
    setOtpStep(true);
    setOtpTimer(res.resendAfterSeconds ?? 30);
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setForgotTouched(true);
    const err = validate.email(forgotEmail);
    setForgotError(err);
    if (err) return;
    setLoading(true);
    const res = await forgotPasswordRemote(forgotEmail.trim().toLowerCase());
    setLoading(false);
    // The server answers the same whether or not the address has an account.
    if (!res.ok) { setForgotError(res.error ?? 'Could not start the reset'); return; }
    setForgotSent(true);
  };

  const handleRecoverSubmit = async (e) => {
    e.preventDefault();
    const pwErr = validate.newPassword(forgotPw, { email: forgotEmail });
    if (!/^\d{6}$/.test(forgotCode.trim())) { setForgotError('Enter the 6-digit code from the email'); return; }
    if (pwErr) { setForgotError(pwErr); return; }
    setLoading(true);
    const res = await recoverPasswordRemote(forgotEmail.trim().toLowerCase(), forgotCode.trim(), forgotPw);
    setLoading(false);
    if (!res.ok) { setForgotError(res.error ?? 'Could not reset the password'); return; }
    closeForgot();
    setLoginForm({ email: forgotEmail.trim().toLowerCase(), password: '' });
    setSuccess('Password changed. Sign in with your new password.');
    setTimeout(() => setSuccess(''), 6000);
  };

  const closeForgot = () => {
    setForgotOpen(false); setForgotSent(false); setForgotEmail(''); setForgotTouched(false);
    setForgotCode(''); setForgotPw(''); setForgotError('');
  };

  const handleForceChangeSubmit = async (e) => {
    e.preventDefault();
    const problem = validate.newPassword(forcePw.next, { email: loginForm.email });
    if (problem) { setForceError(problem); return; }
    if (forcePw.next !== forcePw.confirm) { setForceError('Passwords do not match'); return; }
    setLoading(true);
    const res = await changePasswordRemote(forcePw.current, forcePw.next);
    setLoading(false);
    if (!res.ok) { setForceError(res.error ?? 'Could not change the password'); return; }
    const me = await adoptServerSession();
    if (!me.ok || !me.role) { setForceError(me.error ?? 'Could not load your account'); return; }
    setForce(null);
    setSuccess('Password changed. Redirecting to your portal...');
    setTimeout(() => { window.location.hash = ROLE_HOME[me.role]; }, 600);
  };

  const handleOtpChange = (idx, val) => {
    if (val.length > 1) val = val.slice(-1);
    if (val && !/\d/.test(val)) return;
    const next = [...otp];
    next[idx] = val;
    setOtp(next);
    if (val && idx < 5) otpRefs.current[idx + 1]?.focus();
  };
  const handleOtpKeyDown = (idx, e) => {
    if (e.key === 'Backspace' && !otp[idx] && idx > 0) otpRefs.current[idx - 1]?.focus();
  };
  const handleOtpSubmit = async (e) => {
    e.preventDefault();
    if (otp.join('').length < 6) return;
    setLoading(true);
    setOtpError('');
    const res = await verifyOtpRemote(regForm.email.trim().toLowerCase(), otp.join(''));
    if (!res.ok) {
      setLoading(false);
      setOtpError(res.error ?? 'That code is not right');
      setOtp(['', '', '', '', '', '']);
      otpRefs.current[0]?.focus();
      return;
    }
    const me = await adoptServerSession();
    setLoading(false);
    if (!me.ok || !me.role) { setOtpError(me.error ?? 'Verified, but your account could not be loaded'); return; }
    setOtpStep(false);
    setSuccess('Email verified. Your account is open; bidding and listing unlock once our team approves your KYC.');
    setTimeout(() => { window.location.hash = ROLE_HOME[me.role]; }, 1400);
  };

  const resendOtp = async () => {
    setOtpError('');
    const res = await resendOtpRemote(regForm.email.trim().toLowerCase());
    if (!res.ok) { setOtpError(res.error ?? 'Could not send a new code'); return; }
    setOtpTimer(res.resendAfterSeconds ?? 30);
    setOtp(['', '', '', '', '', '']);
  };

  /* animated stats */
  const stats = [
    { icon: <Globe size={16} />, val: 'Karnataka', label: 'Launch Market' },
    { icon: <ShieldCheck size={16} />, val: 'KYC', label: 'Before Bidding' },
    { icon: <Gavel size={16} />, val: 'Auctions', label: 'Forward & Sealed' },
    { icon: <TrendingUp size={16} />, val: 'EMD', label: 'Ledger-recorded' },
  ];

  const benefits = [
    { icon: <ShieldCheck size={15} />, text: 'Bidding opens after KYC approval by FerroBid staff' },
    { icon: <Zap size={15} />, text: 'Live bidding on forward auctions' },
    { icon: <Award size={15} />, text: 'EMD recorded in a ledger' },
    { icon: <Globe size={15} />, text: 'Buyers pay sellers directly; the platform charges commission' },
  ];

  return (
    <div className="auth-page">
      {/* Left Visual Panel */}
      <div className="auth-left">
        <div className="auth-left-bg">
          <div className="auth-left-gradient"></div>
          <div className="auth-left-pattern"></div>
        </div>

        <div className="auth-left-content">
          <Link to="/" className="auth-home-link">
            <ArrowLeft size={14} />
            <span>Back to Home</span>
          </Link>

          <div className="auth-left-hero">
            <div className="auth-left-badge">
              <div className="auth-badge-dot"></div>
              Digital metal auctions
            </div>
            <h1 className="auth-left-title">
              Trade Metals<br />
              <span>Online, from Karnataka</span>
            </h1>
            <p className="auth-left-desc">
              Register to buy or sell scrap and metals in forward auctions and sealed tenders. Bidding opens once FerroBid staff approve your KYC.
            </p>
          </div>

          <div className="auth-stats-grid">
            {stats.map((s, i) => (
              <motion.div
                key={i}
                className="auth-stat-card"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 + i * 0.1 }}
              >
                <div className="auth-stat-icon">{s.icon}</div>
                <div className="auth-stat-val">{s.val}</div>
                <div className="auth-stat-label">{s.label}</div>
              </motion.div>
            ))}
          </div>

          <div className="auth-benefits">
            {benefits.map((b, i) => (
              <motion.div
                key={i}
                className="auth-benefit"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.6 + i * 0.1 }}
              >
                <div className="auth-benefit-icon">{b.icon}</div>
                <span>{b.text}</span>
              </motion.div>
            ))}
          </div>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="auth-right">
        <div className="auth-right-inner">
          {/* Logo */}
          <Link to="/" className="auth-logo-link" aria-label="FerroBid home">
            <img src={asset('/headericon.png')} alt="FerroBid" className="auth-logo-img brand-logo brand-logo-light" />
            <img src={asset('/footericon.png')} alt="FerroBid" className="auth-logo-img brand-logo brand-logo-dark" />
          </Link>

          {/* Success Message */}
          <AnimatePresence>
            {success && (
              <motion.div
                className="auth-success-banner"
                initial={{ opacity: 0, y: -20, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -20, scale: 0.95 }}
              >
                <CheckCircle size={20} />
                <span>{success}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* OTP Verification */}
          {force ? (
            /* FB-023: a password support issued has to be replaced first. */
            <motion.div initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} className="auth-forgot-section">
              <div className="auth-otp-icon-wrap"><Lock size={24} /></div>
              <h2 className="auth-form-title">Choose a new password</h2>
              <p className="auth-form-subtitle">
                You signed in with a password support issued. Set your own before you continue.
              </p>
              <form onSubmit={handleForceChangeSubmit} noValidate>
                <FloatingInput
                  id="force-current-password"
                  label="Temporary password"
                  type="password"
                  icon={Lock}
                  value={forcePw.current}
                  onChange={(e) => { setForcePw((p) => ({ ...p, current: e.target.value })); setForceError(''); }}
                  error=""
                  touched={false}
                  autoComplete="current-password"
                />
                <FloatingInput
                  id="force-new-password"
                  label="New password"
                  type="password"
                  icon={Lock}
                  value={forcePw.next}
                  onChange={(e) => { setForcePw((p) => ({ ...p, next: e.target.value })); setForceError(''); }}
                  error=""
                  touched={false}
                  autoComplete="new-password"
                />
                <PasswordStrengthBar password={forcePw.next} />
                <FloatingInput
                  id="force-confirm-password"
                  label="Confirm new password"
                  type="password"
                  icon={Lock}
                  value={forcePw.confirm}
                  onChange={(e) => { setForcePw((p) => ({ ...p, confirm: e.target.value })); setForceError(''); }}
                  error={forceError}
                  touched={Boolean(forceError)}
                  autoComplete="new-password"
                />
                <button type="submit" className="auth-submit-btn" disabled={loading}>
                  {loading ? <Loader2 size={18} className="auth-spin" /> : <>Save and continue <ArrowRight size={16} /></>}
                </button>
              </form>
            </motion.div>
          ) : otpStep ? (
            <motion.div
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              className="auth-otp-section"
            >
              <div className="auth-otp-icon-wrap">
                <Mail size={24} />
              </div>
              <h2 className="auth-form-title">Verify Your Email</h2>
              <p className="auth-form-subtitle">
                We've sent a 6-digit code to <strong>{regForm.email}</strong>. It works for 10 minutes.
              </p>
              {otpError && (
                <div className="auth-field-error" role="alert" style={{ position: 'static', marginBottom: 12 }}>
                  <AlertCircle size={10} /> {otpError}
                </div>
              )}
              <form onSubmit={handleOtpSubmit}>
                <div className="auth-otp-inputs">
                  {otp.map((d, i) => (
                    <input
                      key={i}
                      ref={(el) => (otpRefs.current[i] = el)}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      className={`auth-otp-box ${d ? 'filled' : ''}`}
                      value={d}
                      onChange={(e) => handleOtpChange(i, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(i, e)}
                      autoFocus={i === 0}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="auth-submit-btn"
                  disabled={loading || otp.join('').length < 6}
                >
                  {loading ? <Loader2 size={18} className="auth-spin" /> : 'Verify & Create Account'}
                </button>
              </form>
              <div className="auth-otp-footer">
                {otpTimer > 0 ? (
                  <span className="auth-otp-timer">Resend OTP in <strong>{otpTimer}s</strong></span>
                ) : (
                  <button type="button" className="auth-link-btn" onClick={resendOtp}>Send a new code</button>
                )}
              </div>
              <button className="auth-link-btn" style={{ marginTop: '12px' }} onClick={() => { setOtpStep(false); setOtp(['', '', '', '', '', '']); }}>
                <ArrowLeft size={14} /> Back to Registration
              </button>
            </motion.div>
          ) : forgotOpen ? (
            /* Forgot Password */
            <motion.div
              initial={{ opacity: 0, x: 30 }}
              animate={{ opacity: 1, x: 0 }}
              className="auth-forgot-section"
            >
              <div className="auth-otp-icon-wrap">
                <Lock size={24} />
              </div>
              <h2 className="auth-form-title">Reset Password</h2>
              <p className="auth-form-subtitle">
                {forgotSent
                  ? 'If that address has an account, a 6-digit code is on its way. Enter it with a new password.'
                  : 'Enter your registered email and we\'ll send you a 6-digit code.'}
              </p>
              {forgotSent ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="auth-forgot-done"
                >
                  <form onSubmit={handleRecoverSubmit} noValidate>
                    <FloatingInput
                      id="forgot-code"
                      label="6-digit code"
                      icon={ShieldCheck}
                      value={forgotCode}
                      onChange={(e) => { setForgotCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setForgotError(''); }}
                      error={forgotError && /code/i.test(forgotError) ? forgotError : ''}
                      touched
                      inputMode="numeric"
                      maxLength={6}
                      autoComplete="one-time-code"
                    />
                    <FloatingInput
                      id="forgot-new-password"
                      label="New password"
                      type="password"
                      icon={Lock}
                      value={forgotPw}
                      onChange={(e) => { setForgotPw(e.target.value); setForgotError(''); }}
                      error={forgotError && !/code/i.test(forgotError) ? forgotError : ''}
                      touched
                      autoComplete="new-password"
                    />
                    <PasswordStrengthBar password={forgotPw} />
                    <button type="submit" className="auth-submit-btn" disabled={loading}>
                      {loading ? <Loader2 size={18} className="auth-spin" /> : <>Set new password <ArrowRight size={16} /></>}
                    </button>
                  </form>
                </motion.div>
              ) : (
                <form onSubmit={handleForgotSubmit}>
                  <FloatingInput
                    id="forgot-email"
                    label="Registered Email Address"
                    type="email"
                    icon={Mail}
                    value={forgotEmail}
                    onChange={(e) => { setForgotEmail(e.target.value); if (forgotTouched) setForgotError(validate.email(e.target.value)); }}
                    error={forgotError}
                    touched={forgotTouched}
                    onBlur={() => { setForgotTouched(true); setForgotError(validate.email(forgotEmail)); }}
                    autoComplete="email"
                  />
                  <button type="submit" className="auth-submit-btn" disabled={loading}>
                    {loading ? <Loader2 size={18} className="auth-spin" /> : <>Send me a code <ArrowRight size={16} /></>}
                  </button>
                </form>
              )}
              <button className="auth-link-btn" style={{ marginTop: '16px' }} onClick={closeForgot}>
                <ArrowLeft size={14} /> Back to Login
              </button>
            </motion.div>
          ) : (
            /* Main Login / Register */
            <>
              {/* Tab Switcher */}
              <div className="auth-tab-bar">
                <button
                  className={`auth-tab ${tab === 'login' ? 'active' : ''}`}
                  onClick={() => setTab('login')}
                  id="auth-tab-login"
                >
                  Sign In
                </button>
                <button
                  className={`auth-tab ${tab === 'register' ? 'active' : ''}`}
                  onClick={() => setTab('register')}
                  id="auth-tab-register"
                >
                  Create Account
                </button>
                <div className={`auth-tab-indicator ${tab === 'register' ? 'right' : ''}`} />
              </div>

              <AnimatePresence mode="wait">
                {tab === 'login' ? (
                  <motion.div
                    key="login"
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 20 }}
                    transition={{ duration: 0.25 }}
                  >
                    <h2 className="auth-form-title">Welcome Back</h2>
                    <p className="auth-form-subtitle">Sign in to access your auctions, bids & dashboard</p>

                    <form onSubmit={handleLoginSubmit} noValidate>
                      <FloatingInput
                        id="login-email"
                        label="Email Address"
                        type="email"
                        icon={Mail}
                        value={loginForm.email}
                        onChange={handleLoginChange('email')}
                        error={loginErrors.email}
                        touched={loginTouched.email}
                        onBlur={handleLoginBlur('email')}
                        autoComplete="email"
                      />
                      <FloatingInput
                        id="login-password"
                        label="Password"
                        type="password"
                        icon={Lock}
                        value={loginForm.password}
                        onChange={handleLoginChange('password')}
                        error={loginErrors.password}
                        touched={loginTouched.password}
                        onBlur={handleLoginBlur('password')}
                        autoComplete="current-password"
                      />
                      <div className="auth-form-options">
                        <label className="auth-checkbox-label" htmlFor="remember-me">
                          <input type="checkbox" id="remember-me" className="auth-checkbox" />
                          <span className="auth-checkbox-custom"></span>
                          Remember me
                        </label>
                        <button type="button" className="auth-link-btn" onClick={() => setForgotOpen(true)}>
                          Forgot Password?
                        </button>
                      </div>
                      <button type="submit" className="auth-submit-btn" disabled={loading} id="auth-login-submit">
                        {loading ? <Loader2 size={18} className="auth-spin" /> : <>Sign In <ArrowRight size={16} /></>}
                      </button>
                    </form>

                    <div className="auth-divider">
                      <span>or continue with</span>
                    </div>

                    <div className="auth-social-row">
                      <button className="auth-social-btn" type="button" onClick={() => setSocialNotice('Google')}>
                        <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#fbc02d" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/><path fill="#e53935" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"/><path fill="#4caf50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0124 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/><path fill="#1565c0" d="M43.611 20.083L43.595 20H42V20H24v8h11.303a12.04 12.04 0 01-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/></svg>
                        Google
                      </button>
                      <button className="auth-social-btn" type="button" onClick={() => setSocialNotice('Facebook')}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="#1877f2"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                        Facebook
                      </button>
                    </div>

                    {socialNotice && (
                      <p className="auth-switch-text">
                        {socialNotice} sign-in isn’t enabled yet — please continue with your email and password above.
                      </p>
                    )}

                    <p className="auth-switch-text">
                      Don't have an account? <button className="auth-link-btn" onClick={() => setTab('register')}>Create one now</button>
                    </p>
                  </motion.div>
                ) : (
                  <motion.div
                    key="register"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.25 }}
                  >
                    <h2 className="auth-form-title">Create Your Account</h2>
                    <p className="auth-form-subtitle">Register your firm to buy or sell metal and scrap</p>

                    <form onSubmit={handleRegSubmit} noValidate>
                      <div className="auth-role-toggle" role="radiogroup" aria-label="I want to">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={regRole === 'buyer'}
                          className={`auth-role-btn ${regRole === 'buyer' ? 'active' : ''}`}
                          onClick={() => setRegRole('buyer')}
                        >
                          <ShoppingBag size={14} /> Buy — get a Bidder ID
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={regRole === 'seller'}
                          className={`auth-role-btn ${regRole === 'seller' ? 'active' : ''}`}
                          onClick={() => setRegRole('seller')}
                        >
                          <Package size={14} /> Sell — get a Seller ID
                        </button>
                      </div>
                      <div className="auth-form-row">
                        <FloatingInput
                          id="reg-name"
                          label="Full Name"
                          icon={User}
                          value={regForm.name}
                          onChange={handleRegChange('name')}
                          error={regErrors.name}
                          touched={regTouched.name}
                          onBlur={handleRegBlur('name')}
                          autoComplete="name"
                        />
                        <FloatingInput
                          id="reg-phone"
                          label="Mobile Number"
                          type="tel"
                          icon={Phone}
                          value={regForm.phone}
                          onChange={handleRegChange('phone')}
                          error={regErrors.phone}
                          touched={regTouched.phone}
                          onBlur={handleRegBlur('phone')}
                          autoComplete="tel"
                          maxLength={10}
                          inputMode="numeric"
                        />
                      </div>
                      <FloatingInput
                        id="reg-email"
                        label="Email Address"
                        type="email"
                        icon={Mail}
                        value={regForm.email}
                        onChange={handleRegChange('email')}
                        error={regErrors.email}
                        touched={regTouched.email}
                        onBlur={handleRegBlur('email')}
                        autoComplete="email"
                      />
                      <FloatingInput
                        id="reg-company"
                        label="Company / Organisation"
                        icon={Building2}
                        value={regForm.company}
                        onChange={handleRegChange('company')}
                        error={regErrors.company}
                        touched={regTouched.company}
                        onBlur={handleRegBlur('company')}
                        autoComplete="organization"
                      />
                      {regRole === 'seller' && (
                        <FloatingInput
                          id="reg-gstin"
                          label="GSTIN (optional now, needed to be verified)"
                          icon={Building2}
                          value={regForm.gstin}
                          onChange={(e) => handleRegChange('gstin')({ target: { value: e.target.value.toUpperCase().replace(/\s/g, '') } })}
                          error={regErrors.gstin}
                          touched={regTouched.gstin}
                          onBlur={handleRegBlur('gstin')}
                          maxLength={15}
                        />
                      )}
                      <div className="auth-form-row">
                        <div style={{ flex: 1 }}>
                          <FloatingInput
                            id="reg-password"
                            label="Password"
                            type="password"
                            icon={Lock}
                            value={regForm.password}
                            onChange={handleRegChange('password')}
                            error={regErrors.password}
                            touched={regTouched.password}
                            onBlur={handleRegBlur('password')}
                            autoComplete="new-password"
                          />
                          <PasswordStrengthBar password={regForm.password} />
                        </div>
                        <FloatingInput
                          id="reg-confirm-password"
                          label="Confirm Password"
                          type="password"
                          icon={Lock}
                          value={regForm.confirmPassword}
                          onChange={handleRegChange('confirmPassword')}
                          error={regErrors.confirmPassword}
                          touched={regTouched.confirmPassword}
                          onBlur={handleRegBlur('confirmPassword')}
                          autoComplete="new-password"
                        />
                      </div>

                      <label className="auth-checkbox-label auth-terms-label" htmlFor="accept-terms">
                        <input
                          type="checkbox"
                          id="accept-terms"
                          className="auth-checkbox"
                          checked={acceptTerms}
                          onChange={(e) => setAcceptTerms(e.target.checked)}
                        />
                        <span className="auth-checkbox-custom"></span>
                        I agree to the <Link to="/terms" className="auth-inline-link">Terms & Conditions</Link> and <Link to="/privacy" className="auth-inline-link">Privacy Policy</Link>
                      </label>

                      {regError && (
                        <div className="auth-field-error" role="alert" style={{ position: 'static', marginBottom: 12 }}>
                          <AlertCircle size={10} /> {regError}
                        </div>
                      )}
                      <button type="submit" className="auth-submit-btn" disabled={loading || !acceptTerms} id="auth-register-submit">
                        {loading ? <Loader2 size={18} className="auth-spin" /> : <>Create Account <ArrowRight size={16} /></>}
                      </button>
                    </form>

                    <div className="auth-divider">
                      <span>or sign up with</span>
                    </div>

                    <div className="auth-social-row">
                      <button className="auth-social-btn" type="button" onClick={() => setSocialNotice('Google')}>
                        <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#fbc02d" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/><path fill="#e53935" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"/><path fill="#4caf50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0124 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/><path fill="#1565c0" d="M43.611 20.083L43.595 20H42V20H24v8h11.303a12.04 12.04 0 01-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/></svg>
                        Google
                      </button>
                      <button className="auth-social-btn" type="button" onClick={() => setSocialNotice('Facebook')}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="#1877f2"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                        Facebook
                      </button>
                    </div>

                    {socialNotice && (
                      <p className="auth-switch-text">
                        {socialNotice} sign-up isn’t enabled yet — please continue with the form above.
                      </p>
                    )}

                    <p className="auth-switch-text">
                      Already have an account? <button className="auth-link-btn" onClick={() => setTab('login')}>Sign in</button>
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}

          {/* Quick demo sign-in — one click opens any role's portal directly */}
          {SHOW_DEMO && !otpStep && !forgotOpen && !force && (
            <div className="auth-quickroles">
              <div className="auth-divider"><span>Quick demo access</span></div>
              <div className="auth-quickroles-grid">
                {QUICK_LOGIN_ROLES.map(({ role, icon: Icon, tier }) => (
                  <button
                    key={role}
                    type="button"
                    /* is-signing-in marks the one card actually being used, so the
                       dimming applied to the other eight doesn't also grey out the
                       card you just pressed — the spinner has to stay legible. */
                    className={`auth-quickrole-btn ${quickRole === role ? 'is-signing-in' : ''}`}
                    data-tier={tier}
                    disabled={quickRole !== null}
                    onClick={() => quickLogin(role)}
                  >
                    <span className="auth-quickrole-icon">
                      {quickRole === role ? <Loader2 size={15} className="auth-spin" /> : <Icon size={15} />}
                    </span>
                    <span className="auth-quickrole-label">{ROLE_LABEL[role]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Security Footer */}
          <div className="auth-security-footer">
            <ShieldCheck size={14} />
            <span>Sign-in and account verification use e-mail codes</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Auth;
