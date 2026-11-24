import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PILLARS, OTP_LENGTH, authApiBase, createFounderAuthClient, normalizeIdentifier, sanitizePublicUser } from './founderAuthApi.mjs';
import FounderDesktopHome from './FounderDesktopHome.jsx';
import HowdiIcon from '../../components/HowdiIcon.jsx';
import HowdiRibbonMark from '../../components/HowdiRibbonMark.jsx';
import { Companion as ShellCompanion, DESTINATIONS as NATIVE_DESTINATIONS } from './FounderDesktopShell.jsx';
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
const nice = error => error?.message || 'Unable to complete this step. Try again.';
const Logo = ({ size = 46 }) => <HowdiRibbonMark size={size} label="" />;
const Companion = ({ color = 'blue', small = false, state = 'idle', className = 'hfv-companion', onClick }) => <ShellCompanion aura={color} small={small} state={state} className={className} onClick={onClick} />;
const BRAND_IDENTITY = 'One identity. Many opportunities.';
const PILLAR_SUGGESTIONS = Object.freeze({
  Connect: ['Find communities', 'Share a Story', 'Connect with creators'],
  Shop: ['Handmade crochet', 'Local artisans', 'Creator storefronts'],
  Spark: ['How does HOWDI work?', 'Guide me through pillars', 'One identity benefits'],
  Move: ['Explore rides', 'Parcel delivery', 'City mobility'],
  Work: ['Find electricians', 'Offer my skills', 'Browse local jobs'],
  Learn: ['Skill courses', 'Vocational training', 'Interactive lessons'],
});
const PILLAR_DESC = Object.freeze({
  Connect: ['Social connections, creators & communities', 'Messaging, Stories and calls'],
  Shop: ['Products, local sellers & creators', 'Shopping and orders'],
  Spark: ['Contextual HOWDI assistant', 'Navigation and action guidance'],
  Move: ['Mobility, rides and transport', 'Parcel journeys and delivery'],
  Work: ['Local workers and services', 'Professional opportunities, jobs and bookings'],
  Learn: ['Education, courses and schools', 'Skills, assessments and opportunities'],
});
const PILLAR_FEEDBACK = Object.freeze({
  Connect: '👋 Meet people, join communities, share Stories and stay connected.',
  Shop: '🛍️ Discover products, local businesses and creator storefronts.',
  Spark: '✨ Ask me to help you explore HOWDI and find what you need.',
  Move: '🚗 Explore rides, transport and delivery journeys.',
  Work: '🧰 Find trusted services, workers and work opportunities.',
  Learn: '📚 Discover courses, schools and ways to build your skills.',
});
const ICON = { Connect: 'connect', Shop: 'shop', Spark: 'spark', Move: 'move', Work: 'works', Learn: 'learn' };
const SPARK_GUIDE_TERMS = Object.freeze({
  Connect: ['connect', 'friend', 'community', 'communities', 'story', 'stories', 'message', 'messages', 'call', 'creator', 'post'],
  Shop: ['shop', 'shopping', 'product', 'products', 'seller', 'sellers', 'storefront', 'order', 'orders', 'cart'],
  Spark: ['spark', 'ask howdi', 'assistant', 'help me explore'],
  Move: ['move', 'ride', 'rides', 'mobility', 'transport', 'parcel', 'delivery', 'deliveries'],
  Work: ['work', 'worker', 'workers', 'service', 'services', 'job', 'jobs', 'booking', 'bookings'],
  Learn: ['learn', 'learning', 'school', 'schools', 'course', 'courses', 'education', 'skill', 'skills', 'assessment'],
});
const sparkPillarFor = (query) => {
  const normalized = query.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!normalized) return null;
  return Object.entries(SPARK_GUIDE_TERMS).find(([, terms]) => terms.some(term => ` ${normalized} `.includes(` ${term} `)))?.[0] || null;
};
const Input = props => <input className="hfv-input" {...props} />;

export default function FounderOnboardingHome({ onOpenNative }) {
  const [route, setRoute] = useState(() => window.location.pathname);
  const [compactViewport, setCompactViewport] = useState(() => window.matchMedia?.('(max-width: 1280px)').matches ?? false);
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
  const [preferencesOwner, setPreferencesOwner] = useState('');
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [handle, setHandle] = useState('');
  const [activePillar, setActivePillar] = useState('Connect');
  const [companionState, setCompanionState] = useState('greeting');
  const [sparkQuery, setSparkQuery] = useState('');
  const [sparkBusy, setSparkBusy] = useState(false);
  const [sparkGuide, setSparkGuide] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const boxes = useRef([]);
  const sparkInput = useRef(null);
  const companionTimer = useRef(null);
  const sparkTimer = useRef(null);
  const reactCompanion = useCallback((state, resetAfter = 0) => {
    if (companionTimer.current) window.clearTimeout(companionTimer.current);
    companionTimer.current = null;
    setCompanionState(state);
    if (resetAfter > 0) companionTimer.current = window.setTimeout(() => setCompanionState('idle'), resetAfter);
  }, []);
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
  useEffect(() => {
    setSparkQuery(''); setSparkGuide(null); setSparkBusy(false);
    reactCompanion(route === FOUNDER_ROUTES.welcome ? 'greeting' : 'idle', route === FOUNDER_ROUTES.welcome ? 1800 : 0);
    return () => {
      if (companionTimer.current) window.clearTimeout(companionTimer.current);
      if (sparkTimer.current) window.clearTimeout(sparkTimer.current);
    };
  }, [route, reactCompanion]);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 1280px)');
    const update = () => setCompactViewport(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useLayoutEffect(() => {
    // Start each onboarding screen at its header after button navigation or browser Back/Forward.
    document.querySelector('.hfv-root[data-howdi-screen]')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, [route]);
  useEffect(() => {
    const refreshSession = () => {
      setToken(sessionToken()); setUser(sessionUser()); setPreferencesOwner(''); setPreferencesReady(false);
      setSelected(PILLARS.slice(0, 3)); setAura('blue'); setNickname('Ask HOWDI');
    };
    window.addEventListener('howdi:auth-change', refreshSession);
    return () => window.removeEventListener('howdi:auth-change', refreshSession);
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
    setHandle(user.public_username || '');
  }, [user?.email, user?.phone, user?.public_username]);
  useEffect(() => {
    if (!user || !token) {
      setPreferencesOwner(''); setPreferencesReady(false);
      return undefined;
    }
    const requestToken = token;
    const controller = new AbortController();
    setPreferencesOwner(''); setPreferencesReady(false);
    api.getHomePreferences(requestToken, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted || localStorage.getItem('howdiSessionToken') !== requestToken) return;
      const prefs = result.preferences || {};
      setSelected(Array.isArray(prefs.selected_pillars) ? prefs.selected_pillars.filter(p => PILLARS.includes(p)) : []);
      setAura(['blue', 'mint', 'violet', 'amber'].includes(prefs.aura) ? prefs.aura : 'blue');
      setNickname(String(prefs.nickname || 'Ask HOWDI').slice(0, 32));
      setPreferencesOwner(requestToken); setPreferencesReady(true);
    }).catch(error => {
      if (!controller.signal.aborted && localStorage.getItem('howdiSessionToken') === requestToken) {
        setPreferencesOwner(''); setPreferencesReady(false);
        if (error?.code !== 'HOME_PREFERENCES_UNAVAILABLE') setNotice(nice(error));
      }
    });
    return () => controller.abort();
  }, [api, token, user?.email, user?.phone, user?.public_username]);

  const run = async fn => {
    if (busy) return;
    setBusy(true); setNotice(''); reactCompanion('thinking');
    try { await fn(); reactCompanion('success', 1400); } catch (error) { setNotice(nice(error)); reactCompanion('error'); }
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
      if (id.kind === 'phone') {
        const capability = await api.phoneCapabilities();
        if (!capability.available || capability.delivery !== 'sms') {
          throw new Error('Phone code delivery is unavailable on this HOWDI environment because no approved SMS gateway is connected. WhatsApp delivery is also not connected. Use email or password instead.');
        }
      }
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
        // Never give an account session until the server completes the verified signup.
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
      if (otp.kind !== 'phoneSignup' && otp.kind !== 'email') {
        const capability = await api.phoneCapabilities();
        if (!capability.available || capability.delivery !== 'sms') throw new Error('Phone code delivery is unavailable because no approved SMS gateway is connected. WhatsApp delivery is not connected.');
      }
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
    if (!preferencesReady || preferencesOwner !== token) throw new Error('Your account preferences are still loading. Retry in a moment.');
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
    await api.saveHomePreferences(token, { selectedPillars: selected, aura, nickname });
    go(FOUNDER_ROUTES.companion);
  });
  const continueCompanion = () => run(async () => {
    if (!nickname.trim()) return setNotice('Choose a companion nickname.');
    if (!preferencesReady || preferencesOwner !== token) throw new Error('Your account preferences are still loading. Retry in a moment.');
    await api.saveHomePreferences(token, { selectedPillars: selected, aura, nickname: nickname.trim().slice(0, 32) });
    go(FOUNDER_ROUTES.pass);
  });
  const clearAccount = () => run(async () => {
    let remoteError = null;
    const closingToken = token;
    // Drop the local account boundary before awaiting the network so a slow or
    // offline logout cannot leave the prior account's Home content visible.
    sessionStorage.removeItem('howdiSignupToken');
    localStorage.removeItem('howdiSessionToken'); localStorage.removeItem('howdiUser');
    window.dispatchEvent(new Event('howdi:auth-change'));
    setUser(null); setToken(''); go(FOUNDER_ROUTES.login);
    try { await api.logout(closingToken); } catch (error) { remoteError = error; }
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
      <h3>{otp?.kind === 'email' ? 'Verify your email' : 'Verify your phone'}</h3>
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
    setNotice('This HOWDI destination cannot be opened from the current screen.');
    reactCompanion('error');
    return false;
  };
  const choosePillar = pillar => {
    if (!PILLARS.includes(pillar)) return;
    setActivePillar(pillar);
    setSparkGuide(null);
    reactCompanion(`pillar-${pillar.toLowerCase()}`);
  };
  const triggerGuideForQuestion = question => {
    const q = String(question || '').trim();
    if (!q) {
      sparkInput.current?.focus();
      setSparkGuide({ kind: 'error', text: 'Type a question or choose one of the six HOWDI pillars.' });
      reactCompanion('error');
      return;
    }
    setSparkBusy(true);
    setSparkGuide(null);
    reactCompanion('send');
    sparkTimer.current = window.setTimeout(() => {
      reactCompanion('thinking');
      sparkTimer.current = window.setTimeout(() => {
        try {
          const pillar = sparkPillarFor(q);
          if (pillar) {
            setSparkGuide({
              kind: 'suggestion',
              pillar,
              question: q,
              text: `${PILLAR_FEEDBACK[pillar]} This guide suggests a destination; no account action has been taken.`,
            });
            setActivePillar(pillar);
            reactCompanion(`pillar-${pillar.toLowerCase()}`);
          } else {
            setSparkGuide({
              kind: 'unavailable',
              question: q,
              text: 'I have not sent this to a live AI service. Open Spark in HOWDI for the existing contextual assistant and navigation experience.',
            });
            reactCompanion('error');
          }
        } catch {
          setSparkGuide({ kind: 'error', text: 'I could not prepare a local navigation suggestion. Try a pillar name such as Connect, Shop, Move, Work or Learn.' });
          reactCompanion('error');
        } finally {
          setSparkBusy(false);
          sparkTimer.current = null;
        }
      }, 180);
    }, 120);
  };
  const submitSparkGuide = event => {
    event.preventDefault();
    if (sparkBusy) return;
    triggerGuideForQuestion(sparkQuery);
  };
  const chooseSuggestion = text => {
    setSparkQuery(text);
    triggerGuideForQuestion(text);
  };
  const clickCompanion = () => {
    reactCompanion('greeting');
    setNotice('🐦 HOWDI Guide: Tap any suggestion chip or pillar below to explore!');
  };
  const openSparkGuideDestination = () => {
    const pillar = sparkGuide?.pillar || 'Spark';
    const destination = NATIVE_DESTINATIONS[pillar];
    if (!destination) {
      setSparkGuide({ kind: 'error', text: 'This HOWDI destination is not available from onboarding.' });
      reactCompanion('error');
      return;
    }
    openNative(destination);
  };
  const currentAccountPrefs = preferencesOwner === token;
  const selectedForRender = currentAccountPrefs ? selected : PILLARS.slice(0, 3);
  const auraForRender = currentAccountPrefs ? aura : 'blue';
  const nicknameForRender = currentAccountPrefs ? nickname : 'Ask HOWDI';
  return (
    <div className={`hfv-root ${theme}`} data-howdi-flow-version="3" data-howdi-screen={route}>
      <div className="hfv-mesh" aria-hidden="true" />
      {!isHome && <div className="hfv-review-theme"><button type="button" onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')} aria-label="Toggle light and dark mode">{theme === 'light' ? '☾ Dark' : '☀ Light'}</button></div>}
      <div className={`hfv-surface ${isHome ? 'home' : ''}`}>
        {route === FOUNDER_ROUTES.splash && <section className="hfv-flow hfv-center hfv-splash-flow" aria-label="HOWDI welcome">
          <Logo size={104} /><h1 className="hfv-wordmark">howdi</h1><p className="hfv-tagline" aria-label={BRAND_IDENTITY}><span className="hfv-wide-copy">{BRAND_IDENTITY}</span><span className="hfv-compact-copy">{BRAND_IDENTITY}</span></p>
          <div className="hfv-space"/><div className="hfv-splash-divider" aria-hidden="true"/><button className="hfv-btn primary" onClick={() => go(FOUNDER_ROUTES.welcome)}><span className="hfv-wide-copy">Get Started</span><span className="hfv-compact-copy">Enter World →</span></button>
          <button className="hfv-btn glass hfv-splash-existing" onClick={() => go(FOUNDER_ROUTES.login)}>I already have a HOWDI ID</button>
        </section>}
        {route === FOUNDER_ROUTES.welcome && <section className="hfv-flow hfv-welcome-flow" aria-label="Explore HOWDI">
          <header className="hfv-inline-header"><Logo size={42}/><strong>howdi</strong><span className="hfv-brand-identity">{BRAND_IDENTITY}</span><button className="hfv-link" onClick={() => go(FOUNDER_ROUTES.login)}>Sign in</button></header>
          <div className="hfv-welcome-title"><span className="hfv-welcome-bubble hfv-compact-copy">Ready to explore? 🚀</span><Companion state={companionState} onClick={clickCompanion}/><h1 className="hfv-wide-copy">Welcome to HOWDI</h1><p className="hfv-wide-copy">{BRAND_IDENTITY}</p><h1 className="hfv-tablet-copy">Welcome to HOWDI</h1><p className="hfv-tablet-copy">{BRAND_IDENTITY}</p></div>
          <div className="hfv-glass hfv-welcome-grid"><h1 className="hfv-compact-copy">Welcome to HOWDI</h1><p className="hfv-welcome-subtitle hfv-compact-copy">{BRAND_IDENTITY}</p><div className="hfv-pillar-grid">{PILLARS.map(x => <button type="button" key={x} aria-pressed={activePillar === x} onClick={() => choosePillar(x)} className={`hfv-pillar-tile ${activePillar === x ? 'selected' : ''}`}><span><HowdiIcon name={ICON[x]} size={22}/></span><strong>{x}</strong></button>)}</div><p className="hfv-preview"><b>{activePillar}</b> — {PILLAR_DESC[activePillar][0]}.</p><p className="hfv-pillar-feedback" role="status" aria-live="polite" aria-atomic="true">{PILLAR_FEEDBACK[activePillar]}</p><div className="hfv-welcome-mobile-actions hfv-compact-copy"><button className="hfv-btn primary" onClick={() => go(FOUNDER_ROUTES.signup)}>Create your HOWDI account →</button><button className="hfv-btn glass" onClick={() => go(FOUNDER_ROUTES.login)}>Sign in to existing account</button></div>
            <div className="hfv-spark-area">
              {sparkGuide && <div className={`hfv-spark-reply ${sparkGuide.kind}`} data-guide-state={sparkGuide.kind} role={sparkGuide.kind === 'error' ? 'alert' : 'status'} aria-live={sparkGuide.kind === 'error' ? 'assertive' : 'polite'} aria-atomic="true">
                <span className="hfv-spark-guide-label">HOWDI guide · local navigation · no live AI request</span>
                <p>{sparkGuide.text}</p>
                {(sparkGuide.pillar || sparkGuide.kind === 'unavailable') && <button type="button" className="hfv-spark-open" onClick={openSparkGuideDestination}>Open {sparkGuide.pillar || 'Spark'} in HOWDI <span aria-hidden="true">→</span></button>}
              </div>}
              {sparkBusy && <p className="hfv-spark-loading" role="status" aria-live="polite">Preparing a local navigation suggestion…</p>}
              <div className="hfv-word-drops" role="group" aria-label="Quick suggestions">
                <span className="hfv-word-drop-hint">💡 Suggestion:</span>
                {(PILLAR_SUGGESTIONS[activePillar] || PILLAR_SUGGESTIONS.Spark).map(s => (
                  <button key={s} type="button" className="hfv-word-chip" onClick={() => chooseSuggestion(s)} aria-label={`Ask: ${s}`}>
                    {s}
                  </button>
                ))}
              </div>
              <form className="hfv-spark-form" onSubmit={submitSparkGuide} aria-label="Ask the HOWDI guide" aria-busy={sparkBusy}>
                <label htmlFor="hfv-spark-question">Ask Spark about HOWDI</label>
                <div className="hfv-spark-input-wrap"><HowdiIcon name="spark" size={19}/><input ref={sparkInput} id="hfv-spark-question" type="text" autoComplete="off" value={sparkQuery} onFocus={() => reactCompanion('focus')} onBlur={() => { if (!sparkBusy) reactCompanion('idle'); }} onChange={event => { setSparkQuery(event.target.value); setSparkGuide(null); reactCompanion(event.target.value ? 'typing' : 'focus'); }} placeholder="Ask Spark about HOWDI…" aria-label="Ask Spark about HOWDI" aria-invalid={sparkGuide?.kind === 'error'} readOnly={sparkBusy}/><button type="submit" aria-label="Send question to HOWDI guide" aria-disabled={sparkBusy}>{sparkBusy ? '…' : '➤'}</button></div>
                <small>Guided navigation only. No AI request or account action happens here.</small>
              </form>
            </div>
          </div>
          <div className="hfv-space"/><button className="hfv-btn primary hfv-wide-copy" onClick={() => go(FOUNDER_ROUTES.signup)}>Create your HOWDI account</button>
          <button className="hfv-btn text hfv-wide-copy" onClick={() => go(FOUNDER_ROUTES.login)}>Already a member? Log in</button>
        </section>}
        {(route === FOUNDER_ROUTES.signup || route === FOUNDER_ROUTES.login) && <section className={`hfv-flow hfv-auth-flow ${route === FOUNDER_ROUTES.signup ? 'signup' : 'login'}`} aria-label={route === FOUNDER_ROUTES.signup ? 'Create your HOWDI account' : 'Welcome back'}>
          <header className="hfv-inline-header"><button className="hfv-back" onClick={() => { setOtp(null); go(FOUNDER_ROUTES.welcome); }}>←</button><span className="hfv-auth-tab"><button className={route === FOUNDER_ROUTES.signup ? 'selected' : ''} onClick={() => { setOtp(null); go(FOUNDER_ROUTES.signup); }}><span className="hfv-wide-copy">Sign up</span><span className="hfv-compact-copy">Sign Up</span></button><button className={route === FOUNDER_ROUTES.login ? 'selected' : ''} onClick={() => { setOtp(null); go(FOUNDER_ROUTES.login); }}><span className="hfv-wide-copy">Log in</span><span className="hfv-compact-copy">Log In</span></button></span></header>
          <div className="hfv-intro"><Companion small state={companionState}/><h1><span className="hfv-wide-copy">{route === FOUNDER_ROUTES.signup ? 'Create your HOWDI account' : 'Welcome back'}</span><span className="hfv-compact-copy">{route === FOUNDER_ROUTES.signup ? 'Create your HOWDI account' : 'Welcome back'}</span></h1><p><span className="hfv-wide-copy">{BRAND_IDENTITY}</span><span className="hfv-compact-copy">{BRAND_IDENTITY}</span></p></div>
          {otp ? otpInputs : <div className="hfv-glass hfv-auth-card">
            <div className="hfv-auth-brand hfv-compact-copy"><Logo size={route === FOUNDER_ROUTES.signup ? 44 : 62}/><div><h2>{route === FOUNDER_ROUTES.signup ? 'Create your HOWDI account' : 'Welcome back'}</h2><p>{BRAND_IDENTITY}</p></div></div>
            <form className="hfv-form" onSubmit={route === FOUNDER_ROUTES.login ? loginPassword : e => startOtp(e, true)}>
              {route === FOUNDER_ROUTES.signup && <label><span className="hfv-wide-copy">Full name</span><span className="hfv-compact-copy">NICKNAME / NAME</span><Input required autoComplete="name" placeholder="Your name" value={name} onFocus={() => reactCompanion('focus')} onBlur={() => reactCompanion('idle')} onChange={e => { setName(e.target.value); reactCompanion('typing'); }}/></label>}
              <label><span className="hfv-wide-copy">Mobile, email or @username</span><span className="hfv-compact-copy">{route === FOUNDER_ROUTES.signup ? 'EMAIL ADDRESS' : 'EMAIL OR USERNAME'}</span><Input required autoCapitalize="none" autoComplete="username" placeholder={compactViewport ? (route === FOUNDER_ROUTES.signup ? 'Email address or mobile' : 'Email or mobile') : 'Mobile, email or @username'} value={identifier} onFocus={() => reactCompanion('focus')} onBlur={() => reactCompanion('idle')} onChange={e => { setIdentifier(e.target.value); reactCompanion('typing'); }}/></label>
              <div className="hfv-password-field"><div className="hfv-password-label"><label htmlFor="howdi-onboarding-password"><span className="hfv-wide-copy">Password {route === FOUNDER_ROUTES.signup ? '(optional after OTP)' : ''}</span><span className="hfv-compact-copy">PASSWORD</span></label><Companion small state={companionState} className="hfv-companion hfv-password-companion"/>{route === FOUNDER_ROUTES.login && <button className="hfv-forgot hfv-compact-copy" type="button" disabled title="Password recovery is not available in this environment">Forgot?</button>}</div><div className="hfv-password"><Input id="howdi-onboarding-password" type={passwordVisible ? 'text' : 'password'} autoComplete={route === FOUNDER_ROUTES.signup ? 'new-password' : 'current-password'} value={password} onFocus={() => reactCompanion('privacy')} onBlur={() => reactCompanion('idle')} onChange={e => setPassword(e.target.value)} placeholder="Your password"/><button type="button" aria-label={passwordVisible ? 'Hide password' : 'Show password'} onClick={() => setPasswordVisible(v => !v)}>{passwordVisible ? 'Hide' : 'Show'}</button></div></div>
              {route === FOUNDER_ROUTES.signup && <p className="hfv-helper">New accounts require phone or email verification. Choose your @username after verification. A password is optional; if set, use 8+ characters with a letter and number.</p>}
              <button type="submit" className="hfv-btn primary" disabled={busy}><span className="hfv-wide-copy">{route === FOUNDER_ROUTES.login ? 'Sign in with password' : 'Verify & continue'}</span><span className="hfv-compact-copy">{route === FOUNDER_ROUTES.login ? 'Sign In to Home →' : 'Continue to Setup →'}</span></button>
              {route === FOUNDER_ROUTES.login && <button type="button" className="hfv-btn glass" disabled={busy} onClick={e => startOtp(e, false)}>Send a four-digit code</button>}
            </form>
            <div className="hfv-social"><div className="hfv-provider-row"><button type="button" className="hfv-btn glass hfv-apple-provider hfv-compact-copy" title="Apple sign-in is unavailable in this environment" onClick={() => setNotice('Apple sign-in isn’t connected yet. Use your mobile number, email or username.')}><svg className="hfv-provider-icon hfv-apple-mark" width="17" height="20" viewBox="0 0 17 20" aria-hidden="true"><path fill="currentColor" d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2.1-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM11.6 3c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3.1-1.5z"/></svg>Apple</button><button type="button" className="hfv-btn glass hfv-google-provider" disabled={busy} onClick={() => setNotice('Google sign-in is not connected in this local preview environment. Use your mobile number, email or password.')}><b className="hfv-provider-icon hfv-google-mark hfv-compact-copy" aria-hidden="true">G</b><span className="hfv-wide-copy">Continue with Google</span><span className="hfv-compact-copy">Google</span></button></div><p className="hfv-auth-divider hfv-compact-copy">{route === FOUNDER_ROUTES.signup ? 'OR EMAIL' : 'OR LOGIN WITH'}</p></div>
            <div className="hfv-social-extra">{route === FOUNDER_ROUTES.login && <button type="button" className="hfv-btn glass" disabled={busy} onClick={startPasskey}>Sign in with device passkey</button>}<small>Phone codes are offered only when the server confirms an approved SMS gateway. WhatsApp delivery is not connected on this environment.</small></div>
          </div>}
          <div className="hfv-space"/><p className="hfv-legal">By continuing, you agree to HOWDI's <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p>
        </section>}
        {route === FOUNDER_ROUTES.pillars && signedIn && <section className="hfv-flow" aria-label="Choose your pillars">
          <header className="hfv-inline-header"><Logo size={40}/><strong>Personalize your HOWDI</strong></header>
          <div className="hfv-intro"><h1>What brings you to HOWDI?</h1><p>Choose which worlds you want prioritized. All six remain available.</p></div>
          {!preferencesReady && <p className="hfv-helper" role="status">Account preference storage is loading or unavailable. Your changes will not continue until HOWDI confirms they are saved.</p>}
          <Companion small state={companionState}/><p className="hfv-pillar-feedback" role="status" aria-live="polite" aria-atomic="true">{PILLAR_FEEDBACK[activePillar]}</p>
          <div className="hfv-glass hfv-select-grid">{PILLARS.map(x => <button type="button" key={x} aria-pressed={selectedForRender.includes(x)} className={`hfv-choice ${selectedForRender.includes(x) ? 'selected' : ''}`} onClick={() => { setSelected(prev => prev.includes(x) ? prev.filter(p => p !== x) : [...prev, x]); choosePillar(x); }}><span><HowdiIcon name={ICON[x]} size={22}/></span><strong>{x}</strong><small>{PILLAR_DESC[x][0]}</small><i>{selectedForRender.includes(x) ? '✓' : '+'}</i></button>)}</div>
          <label className="hfv-handle">Public username (shown instead of internal HOWDI IDs)<Input autoComplete="username" spellCheck="false" value={handle} placeholder="@yourname" onChange={e => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9._@]/g, '').slice(0, 31))}/></label>
          <div className="hfv-space"/><button className="hfv-btn primary" disabled={busy} onClick={continuePillars}>Next: Customize Ask HOWDI</button><button className="hfv-btn text" onClick={() => { if (user?.public_username) go(FOUNDER_ROUTES.companion); else setNotice('Choose your @username before continuing.'); }}>Skip interests</button>
        </section>}
        {route === FOUNDER_ROUTES.companion && signedIn && <section className="hfv-flow hfv-center" aria-label="Companion aura">
          <header className="hfv-inline-header"><button className="hfv-back" onClick={() => go(FOUNDER_ROUTES.pillars)}>←</button><strong>Customize companion</strong></header>
          <h1>Meet Your Ask HOWDI</h1><p>Choose a companion aura that follows your preferences.</p>
          {!preferencesReady && <p className="hfv-helper" role="status">Account preference storage is loading or unavailable. Your changes will not continue until HOWDI confirms they are saved.</p>}
          <Companion color={auraForRender}/><div className="hfv-colors">{['blue','mint','violet','amber'].map(x => <button key={x} type="button" className={x} aria-label={`${x} aura`} aria-pressed={auraForRender === x} onClick={() => setAura(x)} />)}</div>
          <div className="hfv-glass hfv-nickname"><label>Assistant nickname<Input value={nicknameForRender} maxLength={32} onChange={e => setNickname(e.target.value)}/></label><small>Your companion settings are saved to your HOWDI account after the server confirms the update.</small></div>
          <div className="hfv-space"/><button className="hfv-btn primary" onClick={continueCompanion} disabled={busy || !preferencesReady}>Generate My HOWDI Pass</button>
        </section>}
        {route === FOUNDER_ROUTES.pass && signedIn && <section className="hfv-flow hfv-center" aria-label="HOWDI Pass">
          <Logo size={62}/><h1>Your HOWDI Pass is Ready</h1><p>One Identity. Many Opportunities.</p>
          <div className="hfv-pass"><div className="hfv-pass-top"><Logo size={40}/><strong>HOWDI PASS</strong><small>MEMBER</small></div><h2>{user.name}</h2><p>{user.public_username ? '@' + user.public_username : 'Public username setup pending'}</p><div className="hfv-pass-bottom"><span>Six pillars available</span><span>HPay payments disabled in beta</span></div></div>
          <p className="hfv-helper">Your public profile does not display internal identity IDs. Verification badges require a separate identity review.</p><button className="hfv-btn glass" onClick={enrollPasskey} disabled={busy}>Secure this account with a device passkey (optional)</button><div className="hfv-space"/><button className="hfv-btn primary" onClick={() => go(FOUNDER_ROUTES.home)}>Open My HOWDI Home</button>
        </section>}
        {isHome && signedIn && <FounderDesktopHome user={user} theme={theme} selected={selectedForRender} aura={auraForRender} nickname={nicknameForRender} onThemeChange={setTheme} onOpenNative={openNative} onEditPreferences={() => go(FOUNDER_ROUTES.pillars)} onSignOut={clearAccount} notice={notice} onDismissNotice={() => setNotice('')} />}
      </div>
      {notice && !isHome && <div className="hfv-notice" role="alert"><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
    </div>
  );
}
