import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PILLARS,
  OTP_LENGTH,
  authApiBase,
  createFounderAuthClient,
  normalizeIdentifier,
  sanitizePublicUser,
} from './founderAuthApi.mjs';
import './founder-mobile-onboarding.css';

export const FOUNDER_ROUTES = Object.freeze({
  splash: '/start',
  welcome: '/welcome',
  signup: '/auth/signup',
  login: '/auth/login',
  pillars: '/onboarding/pillars',
  companion: '/onboarding/companion',
  pass: '/onboarding/pass',
  home: '/home',
});

const PILLAR_INFO = Object.freeze({
  Connect: {
    icon: '💬',
    desc: 'Friends, conversations & communities',
    longDesc: 'Chat, communities, local updates & trusted circles.',
    bg: '#f0f9ff',
    border: '#bae6fd',
  },
  Shop: {
    icon: '🛍️',
    desc: "Grandma's Handmade with Love",
    longDesc: 'Grandma’s Handmade crochet, local stores & WebAR previews; no pharmacy products.',
    bg: '#eef2ff',
    border: '#c7d2fe',
  },
  Spark: {
    icon: '✨',
    desc: 'Daily ideas, reels & assistance',
    longDesc: 'Short stories, creative reels, Ask HOWDI & local discovery feed.',
    bg: '#fffbeb',
    border: '#fde68a',
  },
  Move: {
    icon: '🛵',
    desc: 'Instant city rides & safer travel',
    longDesc: 'Women Special is unavailable until the backend can verify eligible female drivers; no fallback is offered.',
    bg: '#ecfdf5',
    border: '#a7f3d0',
  },
  Work: {
    icon: '💼',
    desc: 'Find local work and skilled gigs',
    longDesc: 'Local services, skill bounties & micro-business tools.',
    bg: '#faf5ff',
    border: '#e9d5ff',
  },
  Learn: {
    icon: '🎓',
    desc: 'Courses & HOTS animated lessons',
    longDesc: 'Handmade courses, HOTS animated lessons for ages 2–14 & skill tracks.',
    bg: '#fff1f2',
    border: '#fecdd3',
  },
});

const AURAS = Object.freeze({
  blue: { start: '#38bdf8', end: '#1d4ed8', name: 'Ocean Blue', bodyStop: '#0284c7' },
  mint: { start: '#34d399', end: '#047857', name: 'Emerald Mint', bodyStop: '#059669' },
  violet: { start: '#a78bfa', end: '#6d28d9', name: 'Royal Violet', bodyStop: '#7c3aed' },
  amber: { start: '#fbbf24', end: '#d97706', name: 'Solar Amber', bodyStop: '#b45309' },
});

// 1. Glossy 3D Blue Ribbon H Logo from howdi-onboarding-home-flow.html
function GlossyRibbonLogo({ size = 112, iconSize = 80 }) {
  return (
    <div
      className="flex items-center justify-center relative overflow-hidden"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 55%, #1e3a8a 100%)',
        boxShadow: '0 20px 45px -10px rgba(37, 99, 235, 0.45)',
        margin: '0 auto',
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 120 120" style={{ width: iconSize, height: iconSize, filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.15))' }}>
        <defs>
          <linearGradient id="fmoRibbonGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="65%" stopColor="#e0f2fe" />
            <stop offset="100%" stopColor="#7dd3fc" />
          </linearGradient>
        </defs>
        <path
          d="M32 24 C32 16, 46 16, 46 24 L46 54 C62 46, 76 34, 84 22 C88 15, 100 20, 96 30 C88 50, 76 74, 76 96 C76 104, 62 104, 62 96 L62 66 C48 74, 36 86, 28 98 C24 104, 14 98, 18 88 C24 72, 32 52, 32 24 Z"
          fill="url(#fmoRibbonGrad)"
        />
      </svg>
    </div>
  );
}

// 2. Exact 3D Companion Mascot from howdi-onboarding-home-flow.html
function CompanionMascot({ aura = 'blue', size = 128, small = false }) {
  const currentAura = AURAS[aura] || AURAS.blue;
  const w = small ? 56 : size;

  return (
    <div
      className="fmo-mascot-float relative flex items-center justify-center"
      style={{ width: w, height: w, margin: '0 auto' }}
      role="img"
      aria-label="HOWDI 3D Companion Mascot"
    >
      <div
        className="absolute inset-2 rounded-full blur-xl"
        style={{ background: currentAura.start, opacity: 0.28 }}
      />
      <svg viewBox="0 0 140 140" style={{ width: w, height: w, position: 'relative', zIndex: 10 }}>
        <defs>
          <radialGradient id={`mascotGrad-${aura}`} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor={currentAura.start} />
            <stop offset="55%" stopColor={currentAura.bodyStop} />
            <stop offset="100%" stopColor={currentAura.end} />
          </radialGradient>
        </defs>
        {/* Body */}
        <rect x="30" y="24" width="80" height="88" rx="40" fill={`url(#mascotGrad-${aura})`} />
        {/* Gloss highlight */}
        <ellipse cx="52" cy="42" rx="14" ry="8" transform="rotate(-25 52 42)" fill="rgba(255,255,255,0.45)" />
        {/* Face Visor */}
        <rect x="42" y="48" width="56" height="32" rx="16" fill="#0f172a" />
        {/* Eyes */}
        <circle cx="58" cy="64" r="5" fill="#38bdf8" className="fmo-mascot-eye" />
        <circle cx="82" cy="64" r="5" fill="#38bdf8" className="fmo-mascot-eye" />
        {/* Smile */}
        <path d="M65 71 Q70 76 75 71" stroke="#7dd3fc" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        {/* Waving Arm */}
        <g className="fmo-mascot-arm">
          <rect x="14" y="62" width="16" height="28" rx="8" fill={currentAura.bodyStop} />
        </g>
        <rect x="110" y="66" width="16" height="26" rx="8" fill={currentAura.bodyStop} />
      </svg>
    </div>
  );
}

// 3. Mini Mascot with Privacy Hands for Signup/Password
function MiniMascotPrivacy({ isShy = false }) {
  return (
    <div
      style={{
        width: 56,
        height: 56,
        borderRadius: 16,
        background: 'linear-gradient(135deg, #38bdf8, #1d4ed8)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        boxShadow: '0 6px 16px rgba(2, 132, 199, 0.3)',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: 40,
          height: 20,
          background: '#0f172a',
          borderRadius: 999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-around',
          padding: '0 6px',
        }}
      >
        <span
          style={{
            width: 8,
            height: isShy ? 2 : 8,
            borderRadius: 999,
            background: '#38bdf8',
            transition: 'all 0.2s',
          }}
        />
        <span
          style={{
            width: 8,
            height: isShy ? 2 : 8,
            borderRadius: 999,
            background: '#38bdf8',
            transition: 'all 0.2s',
          }}
        />
      </div>

      {/* Privacy Hands */}
      {isShy && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            animation: 'fmoFadeIn 0.15s ease',
          }}
        >
          <span
            style={{
              width: 18,
              height: 14,
              borderRadius: 999,
              background: '#bae6fd',
              border: '1.5px solid #1e3a8a',
              boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
            }}
          />
          <span
            style={{
              width: 18,
              height: 14,
              borderRadius: 999,
              background: '#bae6fd',
              border: '1.5px solid #1e3a8a',
              boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
            }}
          />
        </div>
      )}
    </div>
  );
}

export default function FounderMobileOnboarding({
  route,
  go,
  theme,
  setTheme,
  user,
  token,
  selected,
  setSelected,
  aura,
  setAura,
  nickname,
  setNickname,
  onOpenNative,
  api,
  persistAccount,
  clearAccount,
  notice,
  setNotice,
  busy,
  setBusy,
}) {
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const [otp, setOtp] = useState(null);
  const [digits, setDigits] = useState(Array(OTP_LENGTH).fill(''));
  const [handle, setHandle] = useState(user?.public_username ? `@${user.public_username}` : '');
  const [activePreviewPillar, setActivePreviewPillar] = useState('Connect');
  const [homePillar, setHomePillar] = useState('Connect');
  const [toast, setToast] = useState('');

  const showToast = msg => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const handleDigitChange = (index, value) => {
    const val = value.slice(-1).replace(/[^0-9]/g, '');
    const next = [...digits];
    next[index] = val;
    setDigits(next);
  };

  // Password strength calculation
  const pwdStrength = useMemo(() => {
    if (!password) return { label: 'Too short', percent: 20, color: '#ef4444' };
    if (password.length < 8) return { label: 'Too short', percent: 35, color: '#ef4444' };
    const hasLetters = /[a-zA-Z]/.test(password);
    const hasNumbers = /\d/.test(password);
    const hasSpecial = /[^a-zA-Z0-9]/.test(password);
    if (hasLetters && hasNumbers && hasSpecial) return { label: 'Strong', percent: 95, color: '#10b981' };
    if (hasLetters && hasNumbers) return { label: 'Fair', percent: 65, color: '#f59e0b' };
    return { label: 'Weak', percent: 45, color: '#f59e0b' };
  }, [password]);

  const handleSignupSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!name.trim()) {
      setNotice('Enter your full name to create an account.');
      return;
    }
    if (!identifier.trim()) {
      setNotice('Enter a valid phone number or email.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const norm = normalizeIdentifier(identifier);
      if (norm.kind === 'phone') {
        const start = await api.startSignup(norm.value);
        setOtp({ kind: 'phone', token: start.signup_token, address: norm.value });
        showToast('4-digit code sent to your phone! 📱');
      } else {
        const start = await api.emailCode(norm.value);
        setOtp({ kind: 'email', address: norm.value });
        showToast('4-digit code sent to your email! 📧');
      }
    } catch (err) {
      setNotice(err.message || 'Unable to start signup.');
    } finally {
      setBusy(false);
    }
  };

  const verifyOtpAndProceed = async () => {
    const code = digits.join('');
    if (code.length !== OTP_LENGTH) {
      setNotice(`Enter all ${OTP_LENGTH} digits.`);
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      if (otp?.token) {
        await api.verifySignup(otp.token, code);
        const res = await api.completeSignup(otp.token, name, password);
        persistAccount(res);
      } else if (otp?.kind === 'email') {
        const res = await api.verifyEmail(otp.address, code, name);
        persistAccount(res);
      }
      showToast('Verified! Let’s personalize your HOWDI ✨');
      go(FOUNDER_ROUTES.pillars);
    } catch (err) {
      setNotice(err.message || 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!identifier.trim()) {
      setNotice('Enter your mobile, email, or @username.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const norm = normalizeIdentifier(identifier);
      const res = await api.login({ identifier: norm.value, password: password || undefined });
      persistAccount(res);
      showToast('Welcome back! Opening your HOWDI Home 🏠');
      go(FOUNDER_ROUTES.home);
    } catch (err) {
      setNotice(err.message || 'Login failed. Check your credentials.');
    } finally {
      setBusy(false);
    }
  };

  const togglePillarSelection = (pillar) => {
    if (selected.includes(pillar)) {
      setSelected(selected.filter(p => p !== pillar));
    } else {
      setSelected([...selected, pillar]);
    }
  };

  const savePersonalizationAndContinue = async () => {
    setBusy(true);
    setNotice('');
    try {
      if (token) {
        await api.saveHomePreferences(token, {
          selected_pillars: selected,
          aura,
          nickname: nickname || 'Ask HOWDI',
        });
      }
      go(FOUNDER_ROUTES.companion);
    } catch (err) {
      setNotice(err.message || 'Account preference storage is loading or unavailable.');
    } finally {
      setBusy(false);
    }
  };

  const saveCompanionAndContinue = async () => {
    setBusy(true);
    setNotice('');
    try {
      if (token) {
        await api.saveHomePreferences(token, {
          selected_pillars: selected,
          aura,
          nickname: nickname || 'Ask HOWDI',
        });
      }
      go(FOUNDER_ROUTES.pass);
    } catch (err) {
      setNotice(err.message || 'Account preference storage is loading or unavailable.');
    } finally {
      setBusy(false);
    }
  };

  const containerRef = useRef(null);
  const handleRemoteNavigation = useCallback((event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      if (notice) {
        event.preventDefault();
        setNotice('');
      }
      return;
    }
    const directions = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const direction = directions[event.key];
    if (!direction) return;
    const target = event.target;
    if (target?.matches?.("input, textarea, select, video, audio, [role='slider'], [contenteditable='true']") || target?.closest?.("input, textarea, select, video, audio, [role='slider'], [contenteditable='true']")) return;
    const root = containerRef.current;
    const candidates = [...(root?.querySelectorAll("button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])") || [])]
      .filter(item => item.getClientRects().length && getComputedStyle(item).visibility !== "hidden");
    if (!candidates.length) return;
    const currentIndex = candidates.indexOf(document.activeElement);
    if (currentIndex < 0) { event.preventDefault(); candidates[0].focus({ preventScroll: true }); return; }
    const current = candidates[currentIndex].getBoundingClientRect();
    const cx = current.left + current.width / 2; const cy = current.top + current.height / 2;
    let best = null; let bestScore = Infinity;
    for (const candidate of candidates) {
      if (candidate === document.activeElement) continue;
      const rect = candidate.getBoundingClientRect(); const dx = rect.left + rect.width / 2 - cx; const dy = rect.top + rect.height / 2 - cy;
      const forward = dx * direction[0] + dy * direction[1];
      if (forward <= 1) continue;
      const cross = Math.abs(dx * direction[1] - dy * direction[0]);
      const score = forward + cross * 1.65;
      if (score < bestScore) { best = candidate; bestScore = score; }
    }
    if (best) { event.preventDefault(); best.focus({ preventScroll: true }); }
  }, [notice, setNotice]);

  return (
    <div ref={containerRef} onKeyDown={handleRemoteNavigation} className={`fmo-container ${theme === 'dark' ? 'dark' : ''}`}>
      {/* Ambient background glows */}
      <div className="fmo-glow-blob fmo-glow-1" />
      <div className="fmo-glow-blob fmo-glow-2" />

      {/* Toast Notification */}
      {toast && (
        <div className="fmo-toast" role="status">
          <span>✨</span>
          <span>{toast}</span>
        </div>
      )}

      {/* Notice Banner */}
      {notice && (
        <div className="fmo-toast" style={{ background: '#b91c1c' }} role="alert">
          <span>⚠️</span>
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            style={{ background: 'none', border: 0, color: 'white', fontWeight: 'bold', marginLeft: 6, cursor: 'pointer' }}
          >
            ×
          </button>
        </div>
      )}

      <div className="fmo-stage">
        {/* ========================================================= */}
        {/* SCREEN 1: SPLASH (/start)                                 */}
        {/* ========================================================= */}
        {route === FOUNDER_ROUTES.splash && (
          <section className="fmo-screen" style={{ textAlign: 'center' }} aria-label="HOWDI Splash">
            <div style={{ fontSize: 11, fontWeight: 750, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#0284c7' }}>
              HOWDI Super-App
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', margin: 'auto 0' }}>
              <GlossyRibbonLogo size={112} iconSize={80} />
              <h1 style={{ fontSize: 36, fontWeight: 850, letterSpacing: '-0.03em', margin: '14px 0 6px', color: 'var(--fmo-text-primary)' }}>
                howdi
              </h1>
              <p
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: '#0284c7',
                  background: 'rgba(224, 242, 254, 0.8)',
                  padding: '5px 16px',
                  borderRadius: 999,
                  border: '1px solid rgba(186, 230, 253, 0.7)',
                  margin: 0,
                }}
              >
                One Identity. Many Opportunities.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button type="button" className="fmo-btn-dark" onClick={() => go(FOUNDER_ROUTES.welcome)}>
                <span>Get Started</span>
                <span>→</span>
              </button>
              <button type="button" className="fmo-btn-secondary" onClick={() => go(FOUNDER_ROUTES.login)}>
                I already have a HOWDI ID
              </button>
            </div>
          </section>
        )}

        {/* ========================================================= */}
        {/* SCREEN 2: WELCOME & SIX PILLARS OVERVIEW (/welcome)       */}
        {/* ========================================================= */}
        {route === FOUNDER_ROUTES.welcome && (
          <section className="fmo-screen" aria-label="Welcome to HOWDI">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#94a3b8' }}>STEP 1 OF 4</span>
              <button
                type="button"
                onClick={() => go(FOUNDER_ROUTES.login)}
                style={{ background: 'none', border: 0, fontSize: 12, fontWeight: 800, color: '#0284c7', cursor: 'pointer' }}
              >
                Sign In
              </button>
            </div>

            {/* 3D Companion Mascot Stage */}
            <div style={{ textAlign: 'center', margin: '4px 0' }}>
              <CompanionMascot aura={aura} size={128} />
              <h2 style={{ fontSize: 22, fontWeight: 850, lineHeight: 1.25, margin: '8px 0 4px', color: 'var(--fmo-text-primary)' }}>
                Welcome to HOWDI
              </h2>
              <p style={{ fontSize: 12, color: 'var(--fmo-text-secondary)', margin: 0 }}>
                One identity. Many opportunities.
              </p>
            </div>

            {/* 6 Pillars Interactive Grid */}
            <div className="fmo-glass-card" style={{ padding: 14 }}>
              <div className="fmo-pillar-grid-3">
                {PILLARS.map(p => {
                  const meta = PILLAR_INFO[p];
                  const isActive = activePreviewPillar === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      className={`fmo-pillar-btn ${isActive ? 'active' : ''}`}
                      style={{ background: meta.bg, borderColor: meta.border }}
                      onClick={() => setActivePreviewPillar(p)}
                    >
                      <span className="fmo-pillar-btn-icon">{meta.icon}</span>
                      <span className="fmo-pillar-btn-name">{p}</span>
                    </button>
                  );
                })}
              </div>
              <div
                style={{
                  marginTop: 10,
                  padding: '8px 12px',
                  borderRadius: 12,
                  background: 'rgba(15, 23, 42, 0.04)',
                  textAlign: 'center',
                  fontSize: 11,
                  fontWeight: 600,
                  color: 'var(--fmo-text-primary)',
                }}
              >
                <strong style={{ color: '#0369a1' }}>{activePreviewPillar}: </strong>
                {PILLAR_INFO[activePreviewPillar]?.longDesc}
              </div>
            </div>

            <button type="button" className="fmo-btn-primary" onClick={() => go(FOUNDER_ROUTES.signup)}>
              <span>Create your HOWDI account</span>
              <span>→</span>
            </button>
          </section>
        )}

        {/* ========================================================= */}
        {/* SCREEN 3: UNIFIED SIGN UP (/auth/signup)                  */}
        {/* ========================================================= */}
        {route === FOUNDER_ROUTES.signup && (
          <section className="fmo-screen" aria-label="Sign Up for HOWDI">
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <button type="button" className="fmo-back-btn" onClick={() => go(FOUNDER_ROUTES.welcome)} aria-label="Back">
                  ←
                </button>
                <span style={{ fontSize: 11, fontWeight: 800, color: '#94a3b8' }}>STEP 2 OF 4</span>
                <button
                  type="button"
                  onClick={() => go(FOUNDER_ROUTES.login)}
                  style={{ background: 'none', border: 0, fontSize: 12, fontWeight: 800, color: '#0284c7', cursor: 'pointer' }}
                >
                  Log In
                </button>
              </div>

              {/* Mini Mascot with privacy hands */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <MiniMascotPrivacy isShy={isPasswordFocused} />
                <div>
                  <h2 style={{ fontSize: 19, fontWeight: 850, margin: 0, color: 'var(--fmo-text-primary)' }}>
                    Create your HOWDI account
                  </h2>
                  <p style={{ fontSize: 11, color: 'var(--fmo-text-secondary)', margin: '2px 0 0' }}>
                    {isPasswordFocused
                      ? 'Your passcode is private & safe with me! 🙈'
                      : 'One identity. Many opportunities.'}
                  </p>
                </div>
              </div>

              {/* Form Card */}
              <div className="fmo-glass-card" style={{ padding: 16 }}>
                {otp ? (
                  <div>
                    <p style={{ fontSize: 12, fontWeight: 750, textAlign: 'center', marginBottom: 8 }}>
                      Enter 4-digit code sent to {otp.address}
                    </p>
                    <div className="fmo-otp-row">
                      {digits.map((d, i) => (
                        <input
                          key={i}
                          type="text"
                          inputMode="numeric"
                          maxLength={1}
                          className="fmo-otp-box"
                          value={d}
                          onChange={e => handleDigitChange(i, e.target.value)}
                        />
                      ))}
                    </div>
                    <button type="button" className="fmo-btn-primary" style={{ marginTop: 10 }} onClick={verifyOtpAndProceed} disabled={busy}>
                      Verify & Continue →
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSignupSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b' }}>
                        Full Name
                      </label>
                      <input
                        type="text"
                        className="fmo-input"
                        placeholder="Enter your name"
                        value={name}
                        onChange={e => setName(e.target.value)}
                      />
                    </div>

                    <div>
                      <label style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b' }}>
                        Mobile Number or Email
                      </label>
                      <input
                        type="text"
                        className="fmo-input"
                        placeholder="+91 98765 43210 or yourname@gmail.com"
                        value={identifier}
                        onChange={e => setIdentifier(e.target.value)}
                      />
                    </div>

                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                        <label style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b' }}>
                          Create Passcode / Password
                        </label>
                        <span style={{ fontSize: 10, fontWeight: 800, color: pwdStrength.color }}>
                          {pwdStrength.label}
                        </span>
                      </div>
                      <input
                        type="password"
                        className="fmo-input"
                        placeholder="••••••••"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        onFocus={() => setIsPasswordFocused(true)}
                        onBlur={() => setIsPasswordFocused(false)}
                      />
                      <div style={{ height: 5, width: '100%', background: '#e2e8f0', borderRadius: 999, marginTop: 6, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pwdStrength.percent}%`, background: pwdStrength.color, transition: 'all 0.3s' }} />
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, paddingTop: 2 }}>
                      <span style={{ color: '#64748b', fontWeight: 600 }}>Verify via 4-digit OTP:</span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <span style={{ padding: '2px 8px', borderRadius: 6, background: '#dcfce7', color: '#15803d', fontWeight: 750, fontSize: 10 }}>
                          WhatsApp
                        </span>
                        <span style={{ padding: '2px 8px', borderRadius: 6, background: '#e0f2fe', color: '#0369a1', fontWeight: 750, fontSize: 10 }}>
                          SMS
                        </span>
                      </div>
                    </div>

                    <button type="submit" className="fmo-btn-dark" style={{ marginTop: 4 }} disabled={busy}>
                      <span>Verify & Continue</span>
                      <span>→</span>
                    </button>
                  </form>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="fmo-btn-secondary"
                onClick={() => setNotice('Google sign-in is not connected in this local preview environment. Use your mobile number, email or password.')}
              >
                <span style={{ width: 16, height: 16, borderRadius: '50%', background: '#2563eb', color: '#fff', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900 }}>
                  G
                </span>
                Continue with Google
              </button>
            </div>
          </section>
        )}

        {/* ========================================================= */}
        {/* SCREEN 4: UNIFIED LOG IN (/auth/login)                    */}
        {/* ========================================================= */}
        {route === FOUNDER_ROUTES.login && (
          <section className="fmo-screen" aria-label="Log In to HOWDI">
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <button type="button" className="fmo-back-btn" onClick={() => go(FOUNDER_ROUTES.welcome)} aria-label="Back">
                  ←
                </button>
                <span style={{ fontSize: 11, fontWeight: 800, color: '#0284c7' }}>HOWDI</span>
                <button
                  type="button"
                  onClick={() => go(FOUNDER_ROUTES.signup)}
                  style={{ background: 'none', border: 0, fontSize: 12, fontWeight: 800, color: '#64748b', cursor: 'pointer' }}
                >
                  New User?
                </button>
              </div>

              <div style={{ textAlign: 'center', marginBottom: 14 }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 16,
                    background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)',
                    color: '#ffffff',
                    fontSize: 24,
                    fontWeight: 900,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 8px',
                    boxShadow: '0 8px 20px rgba(37, 99, 235, 0.3)',
                  }}
                >
                  H
                </div>
                <h2 style={{ fontSize: 22, fontWeight: 850, margin: 0, color: 'var(--fmo-text-primary)' }}>
                  Welcome Back
                </h2>
                <p style={{ fontSize: 11, color: 'var(--fmo-text-secondary)', margin: '2px 0 0' }}>
                  Sign in with Mobile, Email, @Username, or Passkey
                </p>
              </div>

              <div className="fmo-glass-card" style={{ padding: 16 }}>
                <form onSubmit={handleLoginSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b' }}>
                      Identity
                    </label>
                    <input
                      type="text"
                      className="fmo-input"
                      placeholder="@username or phone number"
                      value={identifier}
                      onChange={e => setIdentifier(e.target.value)}
                    />
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                      <label style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b' }}>
                        Password or 4-Digit OTP
                      </label>
                      <button
                        type="button"
                        onClick={() => showToast('Enter phone/email to receive OTP')}
                        style={{ background: 'none', border: 0, fontSize: 10, fontWeight: 750, color: '#0284c7', cursor: 'pointer' }}
                      >
                        Send Code
                      </button>
                    </div>
                    <input
                      type="password"
                      className="fmo-input"
                      placeholder="Enter password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                    />
                  </div>

                  <button type="submit" className="fmo-btn-primary" style={{ marginTop: 4 }} disabled={busy}>
                    <span>Unlock HOWDI Home</span>
                    <span>→</span>
                  </button>
                </form>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="fmo-btn-dark"
                onClick={() => showToast('Passkey verification requested from device 🔐')}
              >
                <span>🔐</span>
                <span>Sign in with Device Passkey</span>
              </button>
              <button
                type="button"
                className="fmo-btn-secondary"
                onClick={() => window.location.assign(api.googleUrl())}
              >
                <span style={{ width: 16, height: 16, borderRadius: '50%', background: '#2563eb', color: '#fff', fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900 }}>
                  G
                </span>
                Sign in with Google
              </button>
            </div>
          </section>
        )}

        {/* ========================================================= */}
        {/* SCREEN 5: ONBOARDING 1 — CHOOSE PILLARS (/onboarding/pillars) */}
        {/* ========================================================= */}
        {route === FOUNDER_ROUTES.pillars && (
          <section className="fmo-screen" aria-label="Personalize Your Feed">
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <button type="button" className="fmo-back-btn" onClick={() => go(FOUNDER_ROUTES.signup)} aria-label="Back">
                  ←
                </button>
                <div style={{ display: 'flex', gap: 6 }}>
                  <span style={{ width: 24, height: 6, borderRadius: 999, background: '#0284c7' }} />
                  <span style={{ width: 8, height: 6, borderRadius: 999, background: '#cbd5e1' }} />
                  <span style={{ width: 8, height: 6, borderRadius: 999, background: '#cbd5e1' }} />
                </div>
                <button
                  type="button"
                  onClick={() => go(FOUNDER_ROUTES.companion)}
                  style={{ background: 'none', border: 0, fontSize: 11, fontWeight: 800, color: '#94a3b8', cursor: 'pointer' }}
                >
                  Skip
                </button>
              </div>

              <h2 style={{ fontSize: 22, fontWeight: 850, margin: 0, color: 'var(--fmo-text-primary)' }}>
                Personalize Your Feed
              </h2>
              <p style={{ fontSize: 11, color: 'var(--fmo-text-secondary)', margin: '2px 0 10px' }}>
                Select the pillars you want prioritized on your Home screen.
              </p>

              {/* 2-Column Selectable Pillar Cards */}
              <div className="fmo-pillar-grid-2">
                {PILLARS.map(p => {
                  const meta = PILLAR_INFO[p];
                  const isChecked = selected.includes(p);
                  return (
                    <div
                      key={p}
                      className={`fmo-select-card ${isChecked ? 'selected' : ''}`}
                      onClick={() => togglePillarSelection(p)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <span style={{ fontSize: 20 }}>{meta.icon}</span>
                        <span className="fmo-check-badge">✓</span>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--fmo-text-primary)' }}>{p}</div>
                      <div style={{ fontSize: 10, color: 'var(--fmo-text-secondary)' }}>{meta.desc}</div>
                    </div>
                  );
                })}
              </div>

              {/* Public @Username Input */}
              <div style={{ marginTop: 12 }}>
                <label style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b' }}>
                  Public Username (Shown Instead of Internal IDs)
                </label>
                <input
                  type="text"
                  className="fmo-input"
                  placeholder="@yourname"
                  value={handle}
                  onChange={e => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9._@]/g, '').slice(0, 31))}
                />
              </div>
            </div>

            <button type="button" className="fmo-btn-dark" onClick={savePersonalizationAndContinue} disabled={busy}>
              <span>Next: Customize Ask HOWDI</span>
              <span>→</span>
            </button>
          </section>
        )}

        {/* ========================================================= */}
        {/* SCREEN 6: ONBOARDING 2 — CUSTOMIZE COMPANION (/onboarding/companion) */}
        {/* ========================================================= */}
        {route === FOUNDER_ROUTES.companion && (
          <section className="fmo-screen" style={{ textAlign: 'center' }} aria-label="Customize Ask HOWDI">
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <button type="button" className="fmo-back-btn" onClick={() => go(FOUNDER_ROUTES.pillars)} aria-label="Back">
                  ←
                </button>
                <div style={{ display: 'flex', gap: 6 }}>
                  <span style={{ width: 8, height: 6, borderRadius: 999, background: '#0284c7' }} />
                  <span style={{ width: 24, height: 6, borderRadius: 999, background: '#0284c7' }} />
                  <span style={{ width: 8, height: 6, borderRadius: 999, background: '#cbd5e1' }} />
                </div>
                <div style={{ width: 36 }} />
              </div>

              <h2 style={{ fontSize: 22, fontWeight: 850, margin: 0, color: 'var(--fmo-text-primary)' }}>
                Meet Your Ask HOWDI
              </h2>
              <p style={{ fontSize: 11, color: 'var(--fmo-text-secondary)', margin: '2px 0 14px' }}>
                Pick an aura color for your AI assistant across every pillar.
              </p>

              {/* Dynamic Aura Mascot */}
              <div style={{ margin: '14px 0' }}>
                <CompanionMascot aura={aura} size={136} />

                {/* Aura Color Swatches */}
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 16 }}>
                  {Object.keys(AURAS).map(k => {
                    const item = AURAS[k];
                    const isSelected = aura === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-label={`${item.name} aura`}
                        onClick={() => setAura(k)}
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          background: `linear-gradient(135deg, ${item.start}, ${item.end})`,
                          border: isSelected ? '3px solid #0284c7' : '2px solid rgba(255,255,255,0.8)',
                          boxShadow: isSelected ? '0 0 0 3px rgba(2, 132, 199, 0.3)' : 'none',
                          cursor: 'pointer',
                          transform: isSelected ? 'scale(1.15)' : 'none',
                          transition: 'all 0.2s',
                        }}
                      />
                    );
                  })}
                </div>
                <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', marginTop: 8 }}>
                  Aura: {AURAS[aura]?.name || 'Ocean Blue'}
                </div>
              </div>

              <div className="fmo-glass-card" style={{ padding: 12, textAlign: 'left', marginTop: 10 }}>
                <label style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#94a3b8' }}>
                  Assistant Nickname
                </label>
                <input
                  type="text"
                  className="fmo-input"
                  style={{ background: 'transparent', border: 0, padding: '4px 0', fontSize: 14, fontWeight: 800 }}
                  value={nickname}
                  onChange={e => setNickname(e.target.value)}
                />
              </div>
            </div>

            <button type="button" className="fmo-btn-dark" onClick={saveCompanionAndContinue} disabled={busy}>
              <span>Generate My HOWDI Pass</span>
              <span>→</span>
            </button>
          </section>
        )}

        {/* ========================================================= */}
        {/* SCREEN 7: ONBOARDING 3 — UNIFIED PASS (/onboarding/pass)  */}
        {/* ========================================================= */}
        {route === FOUNDER_ROUTES.pass && (
          <section className="fmo-screen" aria-label="Unified HOWDI Pass">
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <button type="button" className="fmo-back-btn" onClick={() => go(FOUNDER_ROUTES.companion)} aria-label="Back">
                  ←
                </button>
                <div style={{ display: 'flex', gap: 6 }}>
                  <span style={{ width: 8, height: 6, borderRadius: 999, background: '#0284c7' }} />
                  <span style={{ width: 8, height: 6, borderRadius: 999, background: '#0284c7' }} />
                  <span style={{ width: 24, height: 6, borderRadius: 999, background: '#0284c7' }} />
                </div>
                <div style={{ width: 36 }} />
              </div>

              <div style={{ textAlign: 'center', marginBottom: 14 }}>
                <span
                  style={{
                    padding: '3px 10px',
                    borderRadius: 999,
                    background: '#dcfce7',
                    color: '#15803d',
                    fontSize: 10,
                    fontWeight: 850,
                    letterSpacing: '0.05em',
                  }}
                >
                  IDENTITY VERIFIED
                </span>
                <h2 style={{ fontSize: 22, fontWeight: 850, margin: '6px 0 2px', color: 'var(--fmo-text-primary)' }}>
                  Your Unified Pass
                </h2>
                <p style={{ fontSize: 11, color: 'var(--fmo-text-secondary)', margin: 0 }}>
                  Single sign-on for Connect, Shop, Spark, Move, Work, Learn & HPay.
                </p>
              </div>

              {/* Holographic Membership Pass Card */}
              <div className="fmo-holo-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.25)',
                        backdropFilter: 'blur(8px)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 900,
                        fontSize: 15,
                      }}
                    >
                      H
                    </div>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 850, letterSpacing: '0.05em' }}>HOWDI PASS</div>
                      <div style={{ fontSize: 10, color: '#bae6fd' }}>One Identity. Many Opportunities.</div>
                    </div>
                  </div>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: 999,
                      background: 'rgba(255,255,255,0.18)',
                      fontSize: 9,
                      fontWeight: 800,
                    }}
                  >
                    FOUNDER BETA
                  </span>
                </div>

                <div style={{ marginBottom: 18 }}>
                  <div style={{ fontSize: 20, fontWeight: 850, letterSpacing: '-0.02em' }}>
                    {user?.name || name || 'HOWDI Member'}
                  </div>
                  <div style={{ fontSize: 12, color: '#bae6fd', fontWeight: 600 }}>
                    {user?.public_username ? `@${user.public_username}` : handle || '@member'}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingTop: 10,
                    borderTop: '1px solid rgba(255,255,255,0.2)',
                    fontSize: 11,
                  }}
                >
                  <div>
                    <span style={{ display: 'block', fontSize: 9, textTransform: 'uppercase', color: '#bae6fd' }}>
                      HPay Wallet
                    </span>
                    <span style={{ fontWeight: 800 }}>HPay payments disabled in beta</span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ display: 'block', fontSize: 9, textTransform: 'uppercase', color: '#bae6fd' }}>
                      6 Pillars
                    </span>
                    <span style={{ fontWeight: 800 }}>All Unlocked ✓</span>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              className="fmo-btn-primary"
              style={{ marginTop: 12 }}
              onClick={() => go(FOUNDER_ROUTES.home)}
            >
              <span>Enter HOWDI Home</span>
              <span>→</span>
            </button>
          </section>
        )}

        {/* ========================================================= */}
        {/* SCREEN 8: LOCKED HOWDI CUSTOMER HOME SHELL (/home)        */}
        {/* ========================================================= */}
        {route === FOUNDER_ROUTES.home && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' }}>
            {/* LOCKED TOP UTILITY BAR */}
            <header className="fmo-home-header">
              {/* Brand */}
              <div className="fmo-home-brand">
                <div className="fmo-home-h-badge">H</div>
                <span className="fmo-home-brand-title">HOWDI</span>
              </div>

              {/* Utility Icons */}
              <div className="fmo-utility-scroll">
                <button
                  type="button"
                  title="Search"
                  className="fmo-util-btn fmo-util-icon-btn"
                  onClick={() => onOpenNative?.('search')}
                >
                  🔍
                </button>
                <button
                  type="button"
                  title="Ask HOWDI"
                  className="fmo-util-btn"
                  style={{ background: '#e0f2fe', color: '#0369a1' }}
                  onClick={() => (onOpenNative ? onOpenNative('spark') : showToast(`Ask HOWDI active (${AURAS[aura]?.name || 'Ocean Blue'}) ✦`))}
                >
                  <span>✦</span> Ask
                </button>
                <button
                  type="button"
                  title="Location"
                  className="fmo-util-btn"
                  onClick={() => showToast('Location services active 📍')}
                >
                  <span>📍</span> Location
                </button>
                <button
                  type="button"
                  title="Notifications"
                  className="fmo-util-btn fmo-util-icon-btn"
                  style={{ position: 'relative' }}
                  onClick={() => showToast('3 new pillar notifications 🔔')}
                >
                  🔔
                  <span
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: '#ef4444',
                    }}
                  />
                </button>
                <button
                  type="button"
                  title="Cart"
                  className="fmo-util-btn fmo-util-icon-btn"
                  onClick={() => onOpenNative?.('shop')}
                >
                  🛒
                </button>
                <button
                  type="button"
                  title="HPay UPI"
                  className="fmo-util-btn"
                  style={{ background: '#dcfce7', color: '#166534' }}
                  onClick={() => showToast('HPay payments disabled in beta')}
                >
                  HPay
                </button>
                <button
                  type="button"
                  title="Profile"
                  className="fmo-util-btn fmo-util-icon-btn"
                  style={{ background: '#0f172a', color: '#ffffff' }}
                  onClick={() => go(FOUNDER_ROUTES.pass)}
                >
                  ●
                </button>
              </div>
            </header>

            {/* SCROLLABLE HOME FEED */}
            <main
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '12px 14px calc(80px + max(16px, env(safe-area-inset-bottom)))',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {/* Greeting Card with Companion */}
              <div
                className="fmo-glass-card"
                style={{ padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <div>
                  <span style={{ fontSize: 9, fontWeight: 850, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#0284c7' }}>
                    One Identity • Six Pillars
                  </span>
                  <h1 style={{ fontSize: 17, fontWeight: 850, margin: '2px 0 0', color: 'var(--fmo-text-primary)' }}>
                    Namaste, {user?.name || 'Bhaskar'} 👋
                  </h1>
                  <p style={{ fontSize: 11, color: 'var(--fmo-text-secondary)', margin: '2px 0 0' }}>
                    Explore Connect, Grandma’s Handmade & local rides.
                  </p>
                </div>
                <CompanionMascot aura={aura} size={54} small />
              </div>

              {/* Dynamic Content Card (Pillars) */}
              <div className="fmo-glass-card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ padding: '2px 8px', borderRadius: 999, background: '#fef3c7', color: '#92400e', fontSize: 10, fontWeight: 800 }}>
                    {homePillar.toUpperCase()} • FEATURED
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 750, color: '#0284c7', cursor: 'pointer' }}>
                    View All →
                  </span>
                </div>

                {homePillar === 'Shop' ? (
                  <div>
                    <h3 style={{ fontSize: 14, fontWeight: 850, margin: '0 0 2px' }}>
                      Grandma’s Handmade with Love 🧶
                    </h3>
                    <p style={{ fontSize: 11, color: 'var(--fmo-text-secondary)', margin: '0 0 10px' }}>
                      Artisanal yarn crochet bags, baby booties & custom home decor; no pharmacy products.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                      <div style={{ padding: 10, borderRadius: 14, background: 'rgba(255,255,255,0.85)', border: '1px solid #f1f5f9' }}>
                        <div style={{ fontSize: 12, fontWeight: 750 }}>Pastel Yarn Tote</div>
                        <div style={{ fontSize: 11, fontWeight: 850, color: '#0369a1', marginTop: 2 }}>₹649 • In Stock</div>
                      </div>
                      <div style={{ padding: 10, borderRadius: 14, background: 'rgba(255,255,255,0.85)', border: '1px solid #f1f5f9' }}>
                        <div style={{ fontSize: 12, fontWeight: 750 }}>Crochet Starter Kit</div>
                        <div style={{ fontSize: 11, fontWeight: 850, color: '#0369a1', marginTop: 2 }}>₹399 • Make + Learn</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <h3 style={{ fontSize: 14, fontWeight: 850, margin: '0 0 2px' }}>
                      HOWDI {homePillar} Hub
                    </h3>
                    <p style={{ fontSize: 11, color: 'var(--fmo-text-secondary)', margin: '0 0 10px' }}>
                      {PILLAR_INFO[homePillar]?.longDesc}
                    </p>
                    <button
                      type="button"
                      className="fmo-btn-secondary"
                      onClick={() => onOpenNative?.(homePillar.toLowerCase())}
                    >
                      Open {homePillar} Pillar in Full Native Mode
                    </button>
                  </div>
                )}
              </div>

              {/* Quick Actions Across Pillars */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                <div
                  className="fmo-glass-card"
                  style={{ padding: 12, cursor: 'pointer' }}
                  onClick={() => setHomePillar('Move')}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 18 }}>🛵</span>
                    <span style={{ fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 999, background: '#ffe4e6', color: '#be123c' }}>
                      Move
                    </span>
                  </div>
                  <div style={{ fontWeight: 850, fontSize: 12, marginTop: 6 }}>City Rides</div>
                  <div style={{ fontSize: 10, color: '#64748b' }}>Women Special & verified cabs</div>
                </div>

                <div
                  className="fmo-glass-card"
                  style={{ padding: 12, cursor: 'pointer' }}
                  onClick={() => setHomePillar('Learn')}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 18 }}>🎓</span>
                    <span style={{ fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 999, background: '#f3e8ff', color: '#7e22ce' }}>
                      Learn
                    </span>
                  </div>
                  <div style={{ fontWeight: 850, fontSize: 12, marginTop: 6 }}>Learn & Earn</div>
                  <div style={{ fontSize: 10, color: '#64748b' }}>HOTS animated lessons for ages 2–14</div>
                </div>
              </div>

              {/* HPay Escrow Strip */}
              <div
                className="fmo-glass-card"
                style={{ padding: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <div>
                  <div style={{ fontSize: 12, fontWeight: 850 }}>HPay Escrow & BBPS Bills</div>
                  <div style={{ fontSize: 10, color: '#64748b' }}>Instant UPI • Zero-risk merchant escrow</div>
                </div>
                <button
                  type="button"
                  style={{
                    padding: '6px 12px',
                    borderRadius: 10,
                    background: '#0f172a',
                    color: '#ffffff',
                    fontSize: 11,
                    fontWeight: 750,
                    border: 0,
                    cursor: 'pointer',
                  }}
                  onClick={() => showToast('HPay payments disabled in beta')}
                >
                  Pay / Scan
                </button>
              </div>

              {/* Preferences / Sign Out button */}
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="fmo-btn-secondary"
                  style={{ flex: 1, padding: '8px 12px', fontSize: 11 }}
                  onClick={() => go(FOUNDER_ROUTES.pillars)}
                >
                  ⚙️ Preferences
                </button>
                <button
                  type="button"
                  className="fmo-btn-secondary"
                  style={{ flex: 1, padding: '8px 12px', fontSize: 11, color: '#b91c1c' }}
                  onClick={clearAccount}
                >
                  Sign Out
                </button>
              </div>
            </main>

            {/* LOCKED SIX-ITEM FLOATING BOTTOM DOCK */}
            <nav className="fmo-dock" aria-label="HOWDI pillars">
              <button
                type="button"
                className={`fmo-dock-item ${homePillar === 'Connect' ? 'active' : ''}`}
                onClick={() => setHomePillar('Connect')}
              >
                <span className="fmo-dock-icon">💬</span>
                <span className="fmo-dock-label">Connect</span>
              </button>

              <button
                type="button"
                className={`fmo-dock-item ${homePillar === 'Shop' ? 'active' : ''}`}
                onClick={() => setHomePillar('Shop')}
              >
                <span className="fmo-dock-icon">🛍️</span>
                <span className="fmo-dock-label">Shop</span>
              </button>

              {/* Spark center raised button */}
              <button
                type="button"
                className="fmo-dock-spark"
                onClick={() => {
                  setHomePillar('Spark');
                  if (onOpenNative) onOpenNative('spark');
                }}
                aria-label="Spark"
              >
                <span style={{ fontSize: 18 }}>✨</span>
                <span style={{ fontSize: 9, fontWeight: 900 }}>Spark</span>
              </button>

              <button
                type="button"
                className={`fmo-dock-item ${homePillar === 'Move' ? 'active' : ''}`}
                onClick={() => setHomePillar('Move')}
              >
                <span className="fmo-dock-icon">🛵</span>
                <span className="fmo-dock-label">Move</span>
              </button>

              <button
                type="button"
                className={`fmo-dock-item ${homePillar === 'Work' ? 'active' : ''}`}
                onClick={() => setHomePillar('Work')}
              >
                <span className="fmo-dock-icon">💼</span>
                <span className="fmo-dock-label">Work</span>
              </button>

              <button
                type="button"
                className={`fmo-dock-item ${homePillar === 'Learn' ? 'active' : ''}`}
                onClick={() => setHomePillar('Learn')}
              >
                <span className="fmo-dock-icon">🎓</span>
                <span className="fmo-dock-label">Learn</span>
              </button>
            </nav>
          </div>
        )}
      </div>
    </div>
  );
}
