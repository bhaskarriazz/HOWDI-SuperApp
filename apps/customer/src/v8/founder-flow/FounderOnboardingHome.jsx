import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PILLARS, OTP_LENGTH, authApiBase, createFounderAuthClient, normalizeIdentifier, orderPillars, preferencesKey, sanitizePublicUser } from './founderAuthApi.mjs';
import './FounderOnboardingHome.css';

// Eight founder-reference screens, implemented as real routes rather than a debug stepper.
export const FOUNDER_ROUTES = Object.freeze({
  splash: '/start', welcome: '/welcome', signup: '/auth/signup', login: '/auth/login',
  pillars: '/onboarding/pillars', companion: '/onboarding/companion', pass: '/onboarding/pass', home: '/home',
});
export const isFounderRoute = (path = '') => Object.values(FOUNDER_ROUTES).includes(path);
const themeFromStorage = () => { try { return localStorage.getItem('howdiThemeV3') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } };
const sessionUser = () => { try { const v = JSON.parse(localStorage.getItem('howdiUser') || 'null'); return v ? sanitizePublicUser(v) : null; } catch { return null; } };
const sessionToken = () => { try { return localStorage.getItem('howdiSessionToken') || ''; } catch { return ''; } };
const persistAccount = (data) => {
  if (!data?.token || !data?.user) throw new Error('The server did not return a valid account session.');
  localStorage.setItem('howdiSessionToken', data.token); // Existing customer app session contract.
  localStorage.setItem('howdiUser', JSON.stringify(data.user));
  window.dispatchEvent(new Event('howdi:auth-change'));
  return sanitizePublicUser(data.user);
};
const readPrefs = user => {
  try { return JSON.parse(localStorage.getItem(preferencesKey(user)) || 'null') || null; }
  catch { return null; }
};
const savePrefs = (user, value) => {
  // Device-scoped until a verified server preference contract exists. Never claim cross-device sync.
  localStorage.setItem(preferencesKey(user), JSON.stringify({ pillars: value.pillars, aura: value.aura, nickname: value.nickname, synced: false }));
};
const nice = error => error?.message || 'Unable to complete this step. Try again.';

// Glossy 3D Blue Ribbon 'H' Logo from prototype
const Logo = ({ size = 46 }) => (
  <span className="hfv-logo" style={{ width: size, height: size, borderRadius: size * 0.28 }} aria-hidden="true">
    <svg viewBox="0 0 120 120" width={size * 0.72} height={size * 0.72}>
      <defs>
        <linearGradient id="hfv-ribbon" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#ffffff" />
          <stop offset="0.65" stopColor="#e0f2fe" />
          <stop offset="1" stopColor="#7dd3fc" />
        </linearGradient>
      </defs>
      <path
        d="M32 24 C32 16, 46 16, 46 24 L46 54 C62 46, 76 34, 84 22 C88 15, 100 20, 96 30 C88 50, 76 74, 76 96 C76 104, 62 104, 62 96 L62 66 C48 74, 36 86, 28 98 C24 104, 14 98, 18 88 C24 72, 32 52, 32 24 Z"
        fill="url(#hfv-ribbon)"
      />
    </svg>
  </span>
);

// Companion Mascot with animated floating, blinking eyes, waving arm, gloss highlight, and privacy hands
const Companion = ({ color = 'blue', small = false, privacy = false }) => {
  const colorMap = {
    blue: { stop1: '#7dd3fc', stop2: '#0284c7', stop3: '#1e3a8a', eyes: '#38bdf8', limb: '#0284c7' },
    mint: { stop1: '#6ee7b7', stop2: '#059669', stop3: '#064e3b', eyes: '#34d399', limb: '#059669' },
    violet: { stop1: '#c4b5fd', stop2: '#7c3aed', stop3: '#4c1d95', eyes: '#a78bfa', limb: '#7c3aed' },
    amber: { stop1: '#fde68a', stop2: '#d97706', stop3: '#78350f', eyes: '#fbbf24', limb: '#d97706' },
  };
  const c = colorMap[color] || colorMap.blue;
  const size = small ? 64 : 132;

  return (
    <div className={`hfv-mascot-wrap ${small ? 'small' : ''}`} aria-label="HOWDI companion mascot" role="img">
      <div className="hfv-mascot-glow" style={{ background: c.eyes + '33' }} />
      <svg viewBox="0 0 140 140" width={size} height={size} className="hfv-mascot-svg">
        <defs>
          <radialGradient id={`hfv-bodyGrad-${color}`} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor={c.stop1} />
            <stop offset="55%" stopColor={c.stop2} />
            <stop offset="100%" stopColor={c.stop3} />
          </radialGradient>
        </defs>
        {/* Feet */}
        <rect x="44" y="112" width="20" height="12" rx="6" fill={c.limb} />
        <rect x="76" y="112" width="20" height="12" rx="6" fill={c.limb} />
        {/* Waving Arm (left) */}
        <g className="mascot-arm">
          <rect x="14" y="62" width="16" height="28" rx="8" fill={c.limb} />
        </g>
        {/* Right Arm */}
        <rect x="110" y="66" width="16" height="26" rx="8" fill={c.limb} />
        {/* Main Body */}
        <rect x="30" y="24" width="80" height="88" rx="40" fill={`url(#hfv-bodyGrad-${color})`} />
        {/* Gloss highlight */}
        <ellipse cx="52" cy="42" rx="14" ry="8" transform="rotate(-25 52 42)" fill="rgba(255,255,255,0.45)" />
        {/* Face Visor */}
        <rect x="42" y="48" width="56" height="32" rx="16" fill="#0f172a" />
        {/* Eyes or Privacy Hands */}
        {privacy ? (
          <g className="mascot-privacy-hands">
            <rect x="48" y="52" width="18" height="14" rx="7" fill={c.stop1} stroke="#0f172a" strokeWidth="1.5" />
            <rect x="74" y="52" width="18" height="14" rx="7" fill={c.stop1} stroke="#0f172a" strokeWidth="1.5" />
          </g>
        ) : (
          <>
            <circle cx="58" cy="64" r="5" fill={c.eyes} className="mascot-eye" />
            <circle cx="82" cy="64" r="5" fill={c.eyes} className="mascot-eye" />
            <path d="M65 71 Q70 76 75 71" stroke={c.stop1} strokeWidth="2.5" strokeLinecap="round" fill="none" />
          </>
        )}
      </svg>
    </div>
  );
};

const PILLAR_DESC = Object.freeze({
  Connect: ['Chat, communities, local updates & trusted circles', 'Posts, Stories, Vibe and trusted local circles'],
  Shop: ["Grandma's Handmade with Love", 'Crochet makers and local merchants; no pharmacy products'],
  Spark: ['Short stories, creative reels & local discovery feed', 'Voice assistance, search and useful discoveries'],
  Move: ['Instant city rides, Women Special safety & trusted drivers', 'Women Special requires verified female-driver eligibility; no fallback'],
  Work: ['Local services, skill bounties & micro-business tools', 'Local skilled workers and opportunities'],
  Learn: ['Handmade courses, HOTS kids lessons & skill tracks', 'Crochet courses and HOTS animated lessons for ages 2–14'],
});
const ICON = { Connect: '💬', Shop: '🛍️', Spark: '✨', Move: '🛵', Work: '💼', Learn: '🎓' };
const Input = props => <input className="hfv-input" {...props} />;

export default function FounderOnboardingHome({ onOpenNative }) {
  const [route, setRoute] = useState(() => window.location.pathname);
  const [theme, setTheme] = useState(themeFromStorage);
  const [user, setUser] = useState(sessionUser);
  const [token, setToken] = useState(sessionToken);
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState(null); // kind, address, code, resendAt, signupToken
  const [digits, setDigits] = useState(Array(OTP_LENGTH).fill(''));
  const [resendLeft, setResendLeft] = useState(0);
  const [pendingToken, setPendingToken] = useState(() => { try { return sessionStorage.getItem('howdiSignupToken') || ''; } catch { return ''; } });
  const [selected, setSelected] = useState(PILLARS.slice(0, 3));
  const [aura, setAura] = useState('blue');
  const [nickname, setNickname] = useState('Ask HOWDI');
  const [handle, setHandle] = useState('');
  const [activePillar, setActivePillar] = useState('Connect');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const boxes = useRef([]);
  const apiBase = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) || authApiBase();
  const api = useMemo(() => createFounderAuthClient({ baseUrl: apiBase }), [apiBase]);
  const signedIn = Boolean(token && user);
  const isHome = route === FOUNDER_ROUTES.home;

  const go = useCallback((to, replace = false) => {
    if (!isFounderRoute(to)) return;
    if ([FOUNDER_ROUTES.welcome, FOUNDER_ROUTES.signup, FOUNDER_ROUTES.login].includes(to)) { try { localStorage.setItem('howdiFounderWelcomeSeen', '1'); } catch {} }
    if (replace) window.history.replaceState({}, '', to);
    else window.history.pushState({}, '', to);
    setRoute(to); setNotice(''); setOtp(null); setDigits(Array(OTP_LENGTH).fill(''));
  }, []);

  useEffect(() => {
    const pop = () => { setRoute(window.location.pathname); setNotice(''); setOtp(null); };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  useEffect(() => { try { localStorage.setItem('howdiThemeV3', theme); } catch {} }, [theme]);
  useEffect(() => {
    if (route.startsWith('/onboarding/') || route === FOUNDER_ROUTES.home) {
      if (!signedIn) go(FOUNDER_ROUTES.login, true);
    }
  }, [go, route, signedIn]);
  useEffect(() => {
    if (!otp) return;
    const tick = () => setResendLeft(Math.max(0, Math.ceil((otp.resendAt - Date.now()) / 1000)));
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t);
  }, [otp]);
  useEffect(() => { if (otp) boxes.current[0]?.focus(); }, [otp?.kind]);
  useEffect(() => {
    // Pending phone signup is resumable; OTP and its ephemeral token are never persisted long-term.
    if (route !== FOUNDER_ROUTES.signup || !pendingToken || token) return undefined;
    let cancelled = false;
    api.signupStatus(pendingToken).then(status => {
      if (cancelled) return;
      if (status.stage === 'expired' || status.stage === 'completed') {
        sessionStorage.removeItem('howdiSignupToken'); sessionStorage.removeItem('howdiSignupPhone');
        setPendingToken(''); return;
      }
      const address = sessionStorage.getItem('howdiSignupPhone') || 'your phone';
      setName(sessionStorage.getItem('howdiSignupName') || '');
      setOtp({ kind: status.stage === 'verified' ? 'phoneVerified' : 'phoneSignup', address, signupToken: pendingToken, resendAt: Date.now() });
    }).catch(error => { if (!cancelled) setNotice(nice(error)); });
    return () => { cancelled = true; };
  }, [api, route, pendingToken, token]);
  useEffect(() => {
    if (!user) return;
    const prefs = readPrefs(user);
    if (prefs) {
      setSelected(prefs.pillars?.filter(p => PILLARS.includes(p)) || []);
      setAura(['blue', 'mint', 'violet', 'amber'].includes(prefs.aura) ? prefs.aura : 'blue');
      setNickname(String(prefs.nickname || 'Ask HOWDI').slice(0, 32));
    }
    setHandle(user.public_username || '');
  }, [user?.email, user?.phone, user?.public_username]);

  const run = async fn => {
    if (busy) return;
    setBusy(true); setNotice('');
    try { await fn(); } catch (error) { setNotice(nice(error)); }
    finally { setBusy(false); }
  };
  const acceptSession = (data, newAccount = false) => {
    const next = persistAccount(data);
    setUser(next); setToken(data.token);
    go(newAccount ? FOUNDER_ROUTES.pillars : FOUNDER_ROUTES.home);
  };
  const startOtp = async (event, signup = false) => {
    event.preventDefault();
    await run(async () => {
      if (signup && !name.trim()) throw new Error('Enter your name to create an account.');
      if (signup && password && (password.length < 8 || !/[a-z]/i.test(password) || !/\d/.test(password))) {
        throw new Error('Password needs 8+ characters, a letter and a number—or leave it empty for passwordless OTP.');
      }
      const id = normalizeIdentifier(identifier);
      if (id.kind === 'username') throw new Error('For an OTP, use a verified phone or email. @username supports password sign-in.');
      const result = id.kind === 'phone'
        ? (signup ? await api.startSignup(id.value) : await api.phoneCode(id.value))
        : await api.emailCode(id.value);
      const kind = id.kind === 'email' ? 'email' : signup ? 'phoneSignup' : 'phoneLogin';
      const signupToken = kind === 'phoneSignup' ? result.signup_token : '';
      if (kind === 'phoneSignup' && !signupToken) throw new Error('Sign-up verification session unavailable.');
      if (signupToken) { setPendingToken(signupToken); sessionStorage.setItem('howdiSignupToken', signupToken); sessionStorage.setItem('howdiSignupPhone', id.value); sessionStorage.setItem('howdiSignupName', name.trim()); }
      setOtp({ kind, address: id.value, signupToken, resendAt: Date.now() + (Number(result.resend_after_seconds) || 60) * 1000 });
      setDigits(Array(OTP_LENGTH).fill(''));
    });
  };
  const verifyOtp = event => {
    event.preventDefault();
    run(async () => {
      const code = digits.join('');
      if (!/^\d{4}$/.test(code)) throw new Error('Enter your four-digit verification code.');
      if (otp.kind === 'phoneSignup' || otp.kind === 'phoneVerified') {
        if (otp.kind === 'phoneSignup') { await api.verifySignup(otp.signupToken, code); setOtp(prev => ({ ...prev, kind: 'phoneVerified' })); }
        const result = await api.completeSignup(otp.signupToken, name.trim(), password);
        sessionStorage.removeItem('howdiSignupToken'); sessionStorage.removeItem('howdiSignupPhone'); sessionStorage.removeItem('howdiSignupName'); setPendingToken(''); acceptSession(result, true);
      } else if (otp.kind === 'phoneLogin') {
        acceptSession(await api.verifyPhone(otp.address, code), false);
      } else {
        const result = await api.verifyEmail(otp.address, code, route === FOUNDER_ROUTES.signup ? name.trim() : '');
        acceptSession(result, route === FOUNDER_ROUTES.signup && Boolean(result.is_new_user));
      }
    });
  };
  const resend = () => {
    if (!otp || otp.kind === 'phoneVerified' || resendLeft || busy) return;
    run(async () => {
      const result = otp.kind === 'phoneSignup' ? await api.resendSignup(otp.signupToken) : otp.kind === 'email' ? await api.emailCode(otp.address) : await api.phoneCode(otp.address);
      setOtp(old => ({ ...old, resendAt: Date.now() + (Number(result.resend_after_seconds) || 60) * 1000 }));
      setDigits(Array(OTP_LENGTH).fill(''));
    });
  };
  const loginPassword = event => {
    event.preventDefault();
    run(async () => {
      if (!password) throw new Error('Enter your password.');
      acceptSession(await api.login(identifier, password), false);
    });
  };
  const startPasskey = () => run(async () => {
    const capabilities = await api.passkeyCapabilities();
    if (!capabilities.available) throw new Error('Device passkeys are not enabled on this HOWDI server. You can use OTP or password.');
    acceptSession(await api.passkeyLogin(), false);
  });
  const enrollPasskey = () => run(async () => {
    const capabilities = await api.passkeyCapabilities();
    if (!capabilities.available) throw new Error('Passkey enrollment is not enabled on this HOWDI server.');
    await api.registerPasskey(token);
    setNotice('Device passkey registered securely. You can now use it for sign-in.');
  });
  const continuePillars = () => run(async () => {
    if (!selected.length) throw new Error('Choose at least one pillar to prioritize.');
    const h = String(handle || '').replace(/^@/, '').trim();
    if (!h) throw new Error('Choose your public @username.');
    if (!/^[a-z0-9._]{3,30}$/.test(h)) throw new Error('Username must be 3–30 lowercase letters, digits, dots or underscores.');
    if (!user?.public_username || user.public_username !== h) {
      await api.setUsername(token, h);
      const next = { ...user, public_username: h };
      setUser(next);
      try {
        const saved = JSON.parse(localStorage.getItem('howdiUser') || '{}');
        localStorage.setItem('howdiUser', JSON.stringify({ ...saved, public_username: h }));
      } catch {}
    }
    savePrefs({ ...user, public_username: h }, { pillars: selected, aura, nickname });
    go(FOUNDER_ROUTES.companion);
  });
  const continueCompanion = () => {
    if (!nickname.trim()) return setNotice('Choose a companion nickname.');
    try { savePrefs(user, { pillars: selected, aura, nickname: nickname.trim().slice(0, 32) }); go(FOUNDER_ROUTES.pass); }
    catch (error) { setNotice(nice(error)); }
  };
  const clearAccount = () => run(async () => {
    let remoteError = null;
    try { await api.logout(token); } catch (error) { remoteError = error; }
    sessionStorage.removeItem('howdiSignupToken');
    localStorage.removeItem('howdiSessionToken'); localStorage.removeItem('howdiUser');
    window.dispatchEvent(new Event('howdi:auth-change'));
    setUser(null); setToken(''); go(FOUNDER_ROUTES.login);
    if (remoteError) setNotice('Signed out locally. Server logout could not be confirmed; revoke other sessions from Account Security when reconnected.');
  });
  const changeDigit = (i, value) => {
    const clean = String(value).replace(/\D/g, '');
    if (clean.length > 1) {
      const next = Array.from({ length: OTP_LENGTH }, (_, index) => clean[index] || '');
      setDigits(next); boxes.current[Math.min(clean.length, OTP_LENGTH) - 1]?.focus(); return;
    }
    setDigits(old => { const next = [...old]; next[i] = clean; return next; });
    if (clean && i < OTP_LENGTH - 1) boxes.current[i + 1]?.focus();
  };

  const otpInputs = (
    <form className="hfv-auth-card hfv-flow" onSubmit={verifyOtp}>
      <h3>Verify your identity</h3>
      <p>A four-digit code was sent to {otp?.address}. Codes are checked by HOWDI's backend.</p>
      <div className="hfv-otp-row" role="group" aria-label="Four-digit verification code">
        {digits.map((value, i) => <Input key={i} ref={el => boxes.current[i] = el} aria-label={`Digit ${i + 1}`} inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={4} value={value}
          onChange={e => changeDigit(i, e.target.value)} onPaste={e => { e.preventDefault(); changeDigit(0, e.clipboardData.getData('text')); }}
          onKeyDown={e => { if (e.key === 'Backspace' && !value && i > 0) boxes.current[i - 1]?.focus(); }} />)}
      </div>
      <button className="hfv-btn primary" type="submit" disabled={busy || digits.join('').length !== OTP_LENGTH}>Verify & continue</button>
      <button className="hfv-btn text" type="button" disabled={busy || resendLeft > 0} onClick={resend}>Resend code {resendLeft ? `in ${resendLeft}s` : ''}</button>
      <button className="hfv-btn text" type="button" onClick={() => setOtp(null)}>Change identity</button>
    </form>
  );

  const openNative = key => {
    if (typeof onOpenNative === 'function') return onOpenNative(key.toLowerCase());
    setActivePillar(key);
  };

  const prefs = readPrefs(user);
  const personalized = orderPillars(prefs?.pillars || selected);
  const userInitials = (user?.name || 'H').slice(0, 2).toUpperCase();

  return (
    <div className={`hfv-root ${theme}`} data-howdi-flow-version="3" data-howdi-screen={route}>
      <div className="hfv-mesh" aria-hidden="true" />
      {!isHome && <div className="hfv-review-theme"><button type="button" onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')} aria-label="Toggle light and dark mode">{theme === 'light' ? '☾ Dark' : '☀ Light'}</button></div>}
      <div className={`hfv-surface ${isHome ? 'home' : ''}`}>

        {/* SCREEN 1: SPLASH */}
        {route === FOUNDER_ROUTES.splash && <section className="hfv-flow hfv-center" aria-label="HOWDI welcome">
          <span className="hfv-flow-eyebrow">HOWDI Super-App</span>
          <Logo size={104} />
          <h1 className="hfv-wordmark">howdi</h1>
          <p className="hfv-tagline">One Identity. Many Opportunities.</p>
          <div className="hfv-space"/>
          <button className="hfv-btn primary" onClick={() => go(FOUNDER_ROUTES.welcome)}>Get Started</button>
          <button className="hfv-btn glass" onClick={() => go(FOUNDER_ROUTES.login)}>I already have a HOWDI ID</button>
        </section>}

        {/* SCREEN 2: WELCOME & PILLARS OVERVIEW */}
        {route === FOUNDER_ROUTES.welcome && <section className="hfv-flow" aria-label="Explore HOWDI">
          <header className="hfv-inline-header">
            <span className="hfv-step-label">STEP 1 OF 4</span>
            <button className="hfv-link" onClick={() => go(FOUNDER_ROUTES.login)}>Sign In</button>
          </header>
          <div className="hfv-welcome-title">
            <Companion />
            <h1>One Super-App.<br/>Six Worlds to Explore.</h1>
            <p>Tap any pillar below to preview what your unified HOWDI account unlocks.</p>
          </div>
          <div className="hfv-glass hfv-welcome-grid">
            <div className="hfv-pillar-grid">
              {PILLARS.map(x => (
                <button key={x} onClick={() => setActivePillar(x)} className={`hfv-pillar-tile ${activePillar === x ? 'selected' : ''}`}>
                  <span>{ICON[x]}</span>
                  <strong>{x}</strong>
                </button>
              ))}
            </div>
            <div className="hfv-preview">
              <strong style={{ color: 'var(--hfv-cobalt)' }}>{activePillar}: </strong>{PILLAR_DESC[activePillar][0]}.
            </div>
          </div>
          <div className="hfv-space"/>
          <button className="hfv-btn primary" onClick={() => go(FOUNDER_ROUTES.signup)}>Create Unified Account →</button>
          <button className="hfv-btn text" onClick={() => go(FOUNDER_ROUTES.login)}>Already a member? Log in</button>
        </section>}

        {/* SCREENS 3 & 4: UNIFIED SIGN UP & LOG IN */}
        {(route === FOUNDER_ROUTES.signup || route === FOUNDER_ROUTES.login) && <section className="hfv-flow" aria-label={route === FOUNDER_ROUTES.signup ? 'Create HOWDI ID' : 'Log in'}>
          <header className="hfv-inline-header">
            <button className="hfv-back" onClick={() => { setOtp(null); go(FOUNDER_ROUTES.welcome); }} aria-label="Back">←</button>
            <span className="hfv-step-label">{route === FOUNDER_ROUTES.signup ? 'STEP 2 OF 4' : 'One Identity'}</span>
            <span className="hfv-auth-tab">
              <button className={route === FOUNDER_ROUTES.signup ? 'selected' : ''} onClick={() => { setOtp(null); go(FOUNDER_ROUTES.signup); }}>Sign up</button>
              <button className={route === FOUNDER_ROUTES.login ? 'selected' : ''} onClick={() => { setOtp(null); go(FOUNDER_ROUTES.login); }}>Log in</button>
            </span>
          </header>

          <div className="hfv-intro">
            <Companion small privacy={passwordFocused} />
            <h1>{route === FOUNDER_ROUTES.signup ? 'Create HOWDI ID' : 'Welcome Back'}</h1>
            <p>{passwordFocused ? "I’m covering my eyes—your passcode is safe!" : "One identity across all six pillars and HPay."}</p>
          </div>

          {otp ? otpInputs : <div className="hfv-glass hfv-auth-card">
            <form className="hfv-form" onSubmit={route === FOUNDER_ROUTES.login ? loginPassword : e => startOtp(e, true)}>
              {route === FOUNDER_ROUTES.signup && <label>Full name<Input required autoComplete="name" placeholder="Enter your name" value={name} onChange={e => setName(e.target.value)}/></label>}
              <label>Mobile, email or @username<Input required autoCapitalize="none" autoComplete="username" placeholder="Mobile, email or @username" value={identifier} onChange={e => setIdentifier(e.target.value)}/></label>
              <label>
                Password {route === FOUNDER_ROUTES.signup ? '(optional after OTP)' : ''}
                <div className="hfv-password">
                  <Input
                    type={passwordVisible ? 'text' : 'password'}
                    autoComplete={route === FOUNDER_ROUTES.signup ? 'new-password' : 'current-password'}
                    value={password}
                    onFocus={() => setPasswordFocused(true)}
                    onBlur={() => setPasswordFocused(false)}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Your password"
                  />
                  <button type="button" onClick={() => setPasswordVisible(v => !v)}>{passwordVisible ? 'Hide' : 'Show'}</button>
                </div>
              </label>
              {route === FOUNDER_ROUTES.signup && (
                <div className="hfv-otp-channel-strip">
                  <span>Verify via 4-digit OTP:</span>
                  <div className="hfv-channel-tags">
                    <span className="tag-sms">SMS</span>
                    <span className="tag-note">(WhatsApp delivery connects in future release)</span>
                  </div>
                </div>
              )}
              <button type="submit" className="hfv-btn primary" disabled={busy}>{route === FOUNDER_ROUTES.login ? 'Sign in with password' : 'Verify & continue →'}</button>
              {route === FOUNDER_ROUTES.login && <button type="button" className="hfv-btn glass" disabled={busy} onClick={e => startOtp(e, false)}>Send a four-digit code</button>}
            </form>
            <div className="hfv-social">
              <button type="button" className="hfv-btn glass" disabled={busy} onClick={() => window.location.assign(api.googleUrl())}>
                <span className="g-icon">G</span> Continue with Google
              </button>
              {route === FOUNDER_ROUTES.login && <button type="button" className="hfv-btn glass" disabled={busy} onClick={startPasskey}>
                <span>🔐</span> Sign in with device passkey
              </button>}
              <small>SMS and email verification use live HOWDI endpoints. WhatsApp delivery will be offered only when its provider is connected.</small>
            </div>
          </div>}
          <div className="hfv-space"/><p className="hfv-legal">By continuing, you agree to HOWDI's <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p>
        </section>}

        {/* SCREEN 5: ONBOARDING 1 — PERSONALIZE PILLARS */}
        {route === FOUNDER_ROUTES.pillars && signedIn && <section className="hfv-flow" aria-label="Choose your pillars">
          <header className="hfv-inline-header">
            <span className="hfv-stepper-dots"><i className="on"/><i/><i/></span>
            <button className="hfv-link" onClick={() => { if (user?.public_username) go(FOUNDER_ROUTES.companion); else setNotice('Choose your @username before continuing.'); }}>Skip</button>
          </header>
          <div className="hfv-intro">
            <h1>Personalize Your Feed</h1>
            <p>Select the pillars you want prioritized on your Home screen. All six remain available.</p>
          </div>
          <div className="hfv-glass hfv-select-grid">
            {PILLARS.map(x => (
              <button type="button" key={x} aria-pressed={selected.includes(x)} className={`hfv-choice ${selected.includes(x) ? 'selected' : ''}`} onClick={() => setSelected(prev => prev.includes(x) ? prev.filter(p => p !== x) : [...prev, x])}>
                <div className="hfv-choice-top">
                  <span>{ICON[x]}</span>
                  <span className="hfv-check-pill">{selected.includes(x) ? '✓' : '+'}</span>
                </div>
                <strong>{x}</strong>
                <small>{PILLAR_DESC[x][0]}</small>
              </button>
            ))}
          </div>
          <label className="hfv-handle">
            Public username (shown instead of internal HOWDI IDs)
            <Input autoComplete="username" spellCheck="false" value={handle} placeholder="@yourname" onChange={e => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9._@]/g, '').slice(0, 31))}/>
          </label>
          <div className="hfv-space"/>
          <button className="hfv-btn primary" disabled={busy} onClick={continuePillars}>Next: Customize Ask HOWDI →</button>
        </section>}

        {/* SCREEN 6: ONBOARDING 2 — COMPANION AURA */}
        {route === FOUNDER_ROUTES.companion && signedIn && <section className="hfv-flow hfv-center" aria-label="Companion aura">
          <header className="hfv-inline-header">
            <button className="hfv-back" onClick={() => go(FOUNDER_ROUTES.pillars)} aria-label="Back">←</button>
            <span className="hfv-stepper-dots"><i className="on"/><i className="on"/><i/></span>
            <span className="hfv-spacer"/>
          </header>
          <h1>Meet Your Ask HOWDI</h1>
          <p>Pick an aura color for your AI assistant across every pillar.</p>
          <Companion color={aura}/>
          <div className="hfv-colors">
            {['blue', 'mint', 'violet', 'amber'].map(x => (
              <button key={x} type="button" className={x} aria-label={`${x} aura`} aria-pressed={aura === x} onClick={() => setAura(x)} />
            ))}
          </div>
          <span className="hfv-aura-caption">Aura: {aura === 'blue' ? 'Ocean Blue' : aura === 'mint' ? 'Emerald Mint' : aura === 'violet' ? 'Royal Violet' : 'Solar Amber'}</span>
          <div className="hfv-glass hfv-nickname">
            <label>Assistant nickname<Input value={nickname} maxLength={32} onChange={e => setNickname(e.target.value)}/></label>
            <small>Preferences are stored on this device until account synchronization is available.</small>
          </div>
          <div className="hfv-space"/>
          <button className="hfv-btn primary" onClick={continueCompanion}>Generate My HOWDI Pass →</button>
        </section>}

        {/* SCREEN 7: ONBOARDING 3 — UNIFIED PASS */}
        {route === FOUNDER_ROUTES.pass && signedIn && <section className="hfv-flow hfv-center" aria-label="HOWDI Pass">
          <header className="hfv-inline-header">
            <button className="hfv-back" onClick={() => go(FOUNDER_ROUTES.companion)} aria-label="Back">←</button>
            <span className="hfv-stepper-dots"><i className="on"/><i className="on"/><i className="on"/></span>
            <span className="hfv-spacer"/>
          </header>
          <span className="hfv-verified-pill">ONE IDENTITY READY</span>
          <h1>Your Unified Pass</h1>
          <p>Single sign-on for Connect, Shop, Spark, Move, Work, Learn & HPay.</p>
          <div className="hfv-pass holo-card">
            <div className="hfv-pass-top">
              <div className="hfv-pass-brand">
                <Logo size={36}/>
                <div>
                  <strong>HOWDI PASS</strong>
                  <small>One Identity. Many Opportunities.</small>
                </div>
              </div>
              <span className="hfv-pass-chip">FOUNDER BETA</span>
            </div>
            <div className="hfv-pass-mid">
              <h2>{user.name}</h2>
              <p>{user.public_username ? '@' + user.public_username : 'Public username setup pending'}</p>
            </div>
            <div className="hfv-pass-bottom">
              <div>
                <small>HPay Wallet</small>
                <b>HPay payments disabled in beta</b>
              </div>
              <div className="hfv-pass-stat-right">
                <small>Six pillars available</small>
                <b>All Six Ready ✓</b>
              </div>
            </div>
          </div>
          <p className="hfv-helper">Your public profile does not display internal identity IDs. Verification badges require a separate identity review.</p>
          <button className="hfv-btn glass" onClick={enrollPasskey} disabled={busy}>Secure this account with a device passkey (optional)</button>
          <div className="hfv-space"/>
          <button className="hfv-btn primary" onClick={() => go(FOUNDER_ROUTES.home)}>Enter HOWDI Home →</button>
        </section>}

        {/* SCREEN 8: LOCKED HOWDI CUSTOMER HOME SHELL */}
        {isHome && signedIn && <section className="hfv-home" aria-label="HOWDI Home">
          {/* EXACT LOCKED TOP UTILITY BAR: HOWDI, Search, Ask HOWDI, Location, Notifications, Cart, HPay, Profile */}
          <header className="hfv-top-utilities" aria-label="HOWDI utilities">
            <button className="hfv-brand" onClick={() => go(FOUNDER_ROUTES.home)}>
              <Logo size={28}/><strong>HOWDI</strong>
            </button>
            <button onClick={() => openNative('Search')} title="Search">
              <span>🔍</span><span className="hfv-util-txt">Search</span>
            </button>
            <button onClick={() => openNative('Spark')} title="Ask HOWDI" className="hfv-ask-btn">
              <span>✦</span><b>Ask</b>
            </button>
            <button title="Pilot location: Khammam" onClick={() => openNative('Move')} className="hfv-loc-btn">
              <span>📍</span><span>Khammam</span>
            </button>
            <button onClick={() => openNative('Notifications')} title="Notifications" className="hfv-notif-btn">
              <span>🔔</span><span className="hfv-notif-badge"/><span className="hfv-sr">Notifications</span>
            </button>
            <button onClick={() => openNative('Shop')} title="Cart">
              <span>🛒</span><span className="hfv-sr">Cart</span>
            </button>
            <button title="HPay — financial operations disabled" className="hfv-hpay-btn" onClick={() => setNotice('HPay payments are not activated on this beta build.')}>
              HPay
            </button>
            <button onClick={() => go(FOUNDER_ROUTES.pass)} title="Profile" className="hfv-profile-btn">
              <span className="hfv-avatar">{userInitials}</span><span className="hfv-sr">Profile</span>
            </button>
          </header>

          {/* MAIN SCROLLABLE HOME CONTENT */}
          <main className="hfv-home-main">
            {/* GREETING HERO CARD */}
            <div className="hfv-glass hfv-hero">
              <div>
                <span className="hfv-eyebrow">ONE IDENTITY • KHAMMAM PILOT</span>
                <h1>Namaste, {user.name?.split(' ')[0] || 'Member'} 👋</h1>
                <p id="active-pillar-subtitle">
                  {activePillar === 'Connect' && 'Your trusted social circles, Khammam community updates & direct messages.'}
                  {activePillar === 'Shop' && "Handmade crochet storefronts, local merchants & WebAR 3D product previews."}
                  {activePillar === 'Spark' && 'Short creative stories, VIBE audio-ducked reels & trending local discoveries.'}
                  {activePillar === 'Move' && 'Instant rides with strict Women Special eligibility & verified local drivers.'}
                  {activePillar === 'Work' && 'Local skilled workers, Kisan agricultural tools & micro-business storefronts.'}
                  {activePillar === 'Learn' && "Grandma's crochet courses and HOTS animated lessons for ages 2–14."}
                </p>
              </div>
              <Companion color={aura} small/>
            </div>

            {/* DYNAMIC PILLAR INTERACTIVE CONTENT */}
            <div className="hfv-home-columns">
              <div className="hfv-cards">
                {/* DYNAMIC FEATURED CARD FOR SELECTED PILLAR */}
                {activePillar === 'Connect' && (
                  <article className="hfv-glass hfv-home-card hfv-pillar-hero-card">
                    <div className="hfv-card-tag bg-sky">CONNECT • LIVE CIRCLES</div>
                    <h3>Khammam Makers & Crochet Circle</h3>
                    <p>142 local members sharing patterns, orders & community news.</p>
                    <div className="hfv-feed-quote">
                      💬 <strong>Grandma’s Studio:</strong> New cotton yarn batch arrived! Ready for custom orders.
                    </div>
                    <button type="button" className="hfv-btn primary mt-3" onClick={() => openNative('Connect')}>
                      Open Connect Feed →
                    </button>
                  </article>
                )}

                {activePillar === 'Shop' && (
                  <article className="hfv-glass hfv-home-card hfv-pillar-hero-card">
                    <div className="hfv-card-tag bg-indigo">SHOP • GRANDMA'S HANDMADE</div>
                    <h3>Grandma’s Handmade with Love 🧶</h3>
                    <p>Artisanal yarn crochet bags, baby booties & custom home decor. Zero-pharma marketplace; no pharmacy products.</p>
                    <div className="hfv-product-grid">
                      <div className="hfv-product-pill">
                        <b>Pastel Yarn Tote</b>
                        <small>₹649 • In Stock</small>
                      </div>
                      <div className="hfv-product-pill">
                        <b>Crochet Starter Kit</b>
                        <small>₹399 • Learn + Make</small>
                      </div>
                    </div>
                    <button type="button" className="hfv-btn primary mt-3" onClick={() => openNative('Shop')}>
                      Browse Storefront →
                    </button>
                  </article>
                )}

                {activePillar === 'Spark' && (
                  <article className="hfv-glass hfv-home-card hfv-pillar-hero-card bg-spark">
                    <div className="hfv-card-tag bg-amber">SPARK • VIBE STORIES</div>
                    <h3>60s Crochet Timelapse & Founder Diaries ✨</h3>
                    <p>Create stories with licensed music tracks & waveform scrubber.</p>
                    <div className="hfv-spark-buttons">
                      <button type="button" className="hfv-btn primary" onClick={() => openNative('Spark')}>+ Create Spark</button>
                      <button type="button" className="hfv-btn glass" onClick={() => openNative('Spark')}>Trending #HOWDI</button>
                    </div>
                  </article>
                )}

                {activePillar === 'Move' && (
                  <article className="hfv-glass hfv-home-card hfv-pillar-hero-card">
                    <div className="hfv-card-tag bg-emerald">MOVE • INSTANT DISPATCH</div>
                    <h3>Where are you heading?</h3>
                    <div className="hfv-trip-box">
                      <span>📍 Khammam Bus Stand → Wyra Road</span>
                      <b>₹65 • 4 min</b>
                    </div>
                    <div className="hfv-safety-box">
                      🛡️ Women Special requires verified female-driver eligibility; no fallback.
                    </div>
                    <button type="button" className="hfv-btn primary mt-3" onClick={() => openNative('Move')}>
                      Book Verified Ride →
                    </button>
                  </article>
                )}

                {activePillar === 'Work' && (
                  <article className="hfv-glass hfv-home-card hfv-pillar-hero-card">
                    <div className="hfv-card-tag bg-purple">WORK • SERVICES & KISAN</div>
                    <h3>Hire Local Pros & Skill Bounties</h3>
                    <p>Verified electricians, weavers, Kisan agricultural mandi tools & instant HPay escrow.</p>
                    <div className="hfv-feed-quote">
                      🌾 <strong>Kisan Agri-Tools:</strong> Seasonal tractor service & verified mandi price discovery.
                    </div>
                    <button type="button" className="hfv-btn primary mt-3" onClick={() => openNative('Work')}>
                      Explore Work Opportunities →
                    </button>
                  </article>
                )}

                {activePillar === 'Learn' && (
                  <article className="hfv-glass hfv-home-card hfv-pillar-hero-card">
                    <div className="hfv-card-tag bg-rose">LEARN & EARN</div>
                    <h3>Grandma’s Handmade with Love Academy</h3>
                    <p>Crochet courses and HOTS animated lessons for ages 2–14. Master yarn craft & sell directly.</p>
                    <div className="hfv-feed-quote">
                      🧠 <strong>HOTS Kids Interactive:</strong> Problem-solving quests for young curious minds.
                    </div>
                    <button type="button" className="hfv-btn primary mt-3" onClick={() => openNative('Learn')}>
                      Start Lesson →
                    </button>
                  </article>
                )}

                {/* PERSONALIZED OVERVIEW GRID */}
                <h2>Your HOWDI, personalized</h2>
                <div className="hfv-sub-cards">
                  {personalized.map(x => (
                    <article className="hfv-glass hfv-home-card" key={x}>
                      <div className="hfv-card-icon">{ICON[x]}</div>
                      <div>
                        <strong>{x} · {PILLAR_DESC[x][0]}</strong>
                        <p>{PILLAR_DESC[x][1]}</p>
                        <button type="button" className="hfv-link" onClick={() => openNative(x)}>
                          Open {x} →
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              {/* SIDE SUMMARY */}
              <aside className="hfv-glass hfv-home-side">
                <h3>My HOWDI</h3>
                <p>Public handle: <b>{user.public_username ? '@' + user.public_username : 'Not set'}</b></p>
                <p>Companion: <b>{nickname}</b> ({aura} aura)</p>
                <p>Priority Pillars: <b>{selected.length ? selected.join(', ') : 'All six'}</b></p>
                <button className="hfv-btn glass" onClick={() => go(FOUNDER_ROUTES.pillars)}>Edit preferences</button>
                <button className="hfv-btn text" onClick={clearAccount}>Sign out of this device</button>
              </aside>
            </div>
          </main>

          {/* LOCKED SIX-ITEM FLOATING BOTTOM DOCK: Connect, Shop, Spark, Move, Work, Learn */}
          <nav className="hfv-dock" aria-label="HOWDI six pillars">
            {PILLARS.map(x => <button key={x} type="button" className={`hfv-dock-item ${activePillar === x ? 'active' : ''} ${x === 'Spark' ? 'spark' : ''}`} onClick={() => setActivePillar(x)}>
              <span>{ICON[x]}</span>
              <b>{x}</b>
            </button>)}
          </nav>
        </section>}
      </div>

      {notice && (
        <div className="hfv-notice" role="alert">
          <span>{notice}</span>
          <button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button>
        </div>
      )}
    </div>
  );
}
