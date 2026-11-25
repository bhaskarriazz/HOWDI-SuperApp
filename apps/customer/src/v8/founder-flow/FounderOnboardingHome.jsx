import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PILLARS, OTP_LENGTH, authApiBase, createFounderAuthClient, normalizeIdentifier, sanitizePublicUser } from './founderAuthApi.mjs';
import FounderDesktopHome from './FounderDesktopHome.jsx';
import FounderAuthScreen from './FounderAuthScreen.jsx';
import HowdiIcon from '../../components/HowdiIcon.jsx';
import HowdiRibbonMark from '../../components/HowdiRibbonMark.jsx';
import { Companion as ShellCompanion, DESTINATIONS as NATIVE_DESTINATIONS } from './FounderDesktopShell.jsx';
import FounderWelcomeScreen from './FounderWelcomeScreen.jsx';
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
  Connect: ['connect', 'friend', 'community', 'communities', 'story', 'stories', 'message', 'messages', 'call', 'creator', 'creators', 'post'],
  Shop: ['shop', 'shopping', 'product', 'products', 'seller', 'sellers', 'storefront', 'order', 'orders', 'cart', 'crochet', 'handmade', 'artisan', 'artisans', 'buy'],
  Spark: ['spark', 'ask howdi', 'assistant', 'help me explore', 'how does howdi'],
  Move: ['move', 'ride', 'rides', 'mobility', 'transport', 'parcel', 'delivery', 'deliveries'],
  Work: ['work', 'worker', 'workers', 'service', 'services', 'job', 'jobs', 'booking', 'bookings', 'electrician', 'plumber', 'repair', 'hire'],
  Learn: ['learn', 'learning', 'school', 'schools', 'course', 'courses', 'education', 'skill', 'skills', 'assessment', 'lesson', 'lessons', 'teacher', 'teachers', 'vocational', 'training'],
});
const sparkPillarFor = (query) => {
  const normalized = query.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!normalized) return null;
  return Object.entries(SPARK_GUIDE_TERMS).find(([, terms]) => terms.some(term => ` ${normalized} `.includes(` ${term} `)))?.[0] || null;
};
const Input = props => <input className="hfv-input" {...props} />;

export default function FounderOnboardingHome({ onOpenNative }) {
  const [route, setRoute] = useState(() => window.location.pathname);
  const [theme, setTheme] = useState(themeFromStorage);
  const [user, setUser] = useState(sessionUser);
  const [token, setToken] = useState(sessionToken);
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState(null);
  const [digits, setDigits] = useState(Array(OTP_LENGTH).fill(''));
  const [resendLeft, setResendLeft] = useState(0);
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
  const isSignup = route === FOUNDER_ROUTES.signup;
  const isAuth = isSignup || route === FOUNDER_ROUTES.login;
  const go = useCallback((to, replace = false) => {
    if (!isFounderRoute(to)) return;
    if ([FOUNDER_ROUTES.welcome, FOUNDER_ROUTES.signup, FOUNDER_ROUTES.login].includes(to)) { try { localStorage.setItem('howdiFounderWelcomeSeen', '1'); } catch {} }
    if (replace) window.history.replaceState({}, '', to);
    else window.history.pushState({}, '', to);
    setRoute(to); setNotice(''); setOtp(null); setDigits(Array(OTP_LENGTH).fill('')); setPassword('');
  }, []);

  useEffect(() => {
    const pop = () => { setRoute(window.location.pathname); setNotice(''); setOtp(null); setDigits(Array(OTP_LENGTH).fill('')); setPassword(''); };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authErr = params.get('auth_error');
    if (!authErr) return;
    const msgMap = {
      google_cancelled: 'Google sign-in was cancelled.',
      google_state_invalid: 'Google sign-in expired or could not be verified. Please try again.',
      google_not_configured: 'Google sign-in is not configured on this server.',
      google_exchange_failed: 'Could not complete Google sign-in. Please try again.',
      google_link_unavailable: 'An account with this email already exists with another sign-in method. Sign in with your verified email first.',
      session_required: 'Please sign in to open that HOWDI screen.',
    };
    setNotice(msgMap[authErr] || 'Sign-in could not be completed. Please try again.');
    params.delete('auth_error');
    const nextSearch = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash || ''}`);
  }, []);
  useEffect(() => {
    setSparkQuery(''); setSparkGuide(null); setSparkBusy(false);
    reactCompanion(route === FOUNDER_ROUTES.welcome ? 'greeting' : 'idle', route === FOUNDER_ROUTES.welcome ? 1800 : 0);
    return () => {
      if (companionTimer.current) window.clearTimeout(companionTimer.current);
      if (sparkTimer.current) window.clearTimeout(sparkTimer.current);
    };
  }, [route, reactCompanion]);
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
  useEffect(() => { if (otp) boxes.current[0]?.focus(); }, [otp]);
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
        if (error?.status === 401 || error?.code === 'SESSION_REQUIRED') {
          try {
            localStorage.removeItem('howdiSessionToken');
            localStorage.removeItem('howdiUser');
          } catch {}
          setUser(null); setToken('');
          window.dispatchEvent(new Event('howdi:auth-change'));
          go(FOUNDER_ROUTES.login, true);
          setNotice('Your HOWDI session expired. Please sign in again.');
          return;
        }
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
  const startOtp = async (event) => {
    event.preventDefault();
    await run(async () => {
      if (isSignup && !name.trim()) throw new Error('Enter your name to create an account.');
      const id = normalizeIdentifier(identifier);
      if (id.kind !== 'email') throw new Error('Enter a valid email address. Phone verification is unavailable.');
      const result = await api.emailCode(id.value);
      setOtp({ address: id.value, resendAt: Date.now() + (Number(result.resend_after_seconds) || 60) * 1000 });
      setDigits(Array(OTP_LENGTH).fill(''));
    });
  };
  const verifyOtp = event => {
    event.preventDefault();
    if (!otp) return;
    run(async () => {
      const code = digits.join('');
      if (!/^\d{4}$/.test(code)) throw new Error('Enter your four-digit verification code.');
      const result = await api.verifyEmail(otp.address, code, isSignup ? name.trim() : '');
      acceptSession(result, result.is_new_user === true);
    });
  };
  const resend = () => {
    if (!otp || resendLeft || busy) return;
    run(async () => {
      const result = await api.emailCode(otp.address);
      setOtp({ address: otp.address, resendAt: Date.now() + (Number(result.resend_after_seconds) || 60) * 1000 });
      setDigits(Array(OTP_LENGTH).fill(''));
    });
  };
  const loginPassword = event => {
    event.preventDefault();
    run(async () => {
      if (!password) throw new Error('Enter your password.');
      if (normalizeIdentifier(identifier).kind === 'phone') throw new Error('Use your email address or @username to sign in.');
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
      {!isHome && route !== FOUNDER_ROUTES.welcome && !isAuth && <div className="hfv-review-theme"><button type="button" onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')} aria-label="Toggle light and dark mode">{theme === 'light' ? '☾ Dark' : '☀ Light'}</button></div>}
      <div className={`hfv-surface ${isHome ? 'home' : ''}`}>
        {route === FOUNDER_ROUTES.splash && <section className="hfv-flow hfv-center hfv-splash-flow" aria-label="HOWDI welcome">
          <Logo size={104} /><h1 className="hfv-wordmark">howdi</h1><p className="hfv-tagline" aria-label={BRAND_IDENTITY}><span className="hfv-wide-copy">{BRAND_IDENTITY}</span><span className="hfv-compact-copy">{BRAND_IDENTITY}</span></p>
          <div className="hfv-space"/><div className="hfv-splash-divider" aria-hidden="true"/><button className="hfv-btn primary" onClick={() => go(FOUNDER_ROUTES.welcome)}><span className="hfv-wide-copy">Get Started</span><span className="hfv-compact-copy">Enter World →</span></button>
          <button className="hfv-btn glass hfv-splash-existing" onClick={() => go(FOUNDER_ROUTES.login)}>I already have a HOWDI ID</button>
        </section>}
        {route === FOUNDER_ROUTES.welcome && (
          <FounderWelcomeScreen
            theme={theme}
            onToggleTheme={() => setTheme(t => t === 'light' ? 'dark' : 'light')}
            pillars={PILLARS}
            pillarIcons={ICON}
            pillarDesc={PILLAR_DESC}
            pillarSuggestions={PILLAR_SUGGESTIONS}
            brandIdentity={BRAND_IDENTITY}
            onSignIn={() => go(FOUNDER_ROUTES.login)}
            onCreateAccount={() => go(FOUNDER_ROUTES.signup)}
            onSelectPillar={choosePillar}
            sparkInputRef={sparkInput}
            sparkQuery={sparkQuery}
            sparkBusy={sparkBusy}
            sparkGuide={sparkGuide}
            onSparkFocus={() => reactCompanion('focus')}
            onSparkBlur={() => { if (!sparkBusy) reactCompanion('idle'); }}
            onSparkQueryChange={(value) => { setSparkQuery(value); setSparkGuide(null); reactCompanion(value ? 'typing' : 'focus'); }}
            onSubmitSparkGuide={submitSparkGuide}
            onChooseSuggestion={chooseSuggestion}
            onOpenSparkDestination={openSparkGuideDestination}
            onNotice={setNotice}
          />
        )}
        {isAuth && (
          <FounderAuthScreen
            key={route}
            signup={isSignup}
            theme={theme}
            onToggleTheme={() => setTheme(t => t === 'light' ? 'dark' : 'light')}
            onWelcome={() => go(FOUNDER_ROUTES.welcome)}
            onSwitchScreen={() => go(isSignup ? FOUNDER_ROUTES.login : FOUNDER_ROUTES.signup)}
            googleHref={api.googleUrl()}
            onPasskey={startPasskey}
            name={name}
            onNameChange={setName}
            identifier={identifier}
            onIdentifierChange={setIdentifier}
            password={password}
            onPasswordChange={setPassword}
            busy={busy}
            notice={notice}
            onDismissNotice={() => setNotice('')}
            onEmailCode={startOtp}
            onPasswordLogin={loginPassword}
            challenge={otp}
            digits={digits}
            boxes={boxes}
            onDigitChange={changeDigit}
            onVerify={verifyOtp}
            onResend={resend}
            resendLeft={resendLeft}
            onChangeEmail={() => { setOtp(null); setDigits(Array(OTP_LENGTH).fill('')); setNotice(''); }}
          />
        )}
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
      {notice && !isHome && !isAuth && <div className="hfv-notice" role="alert"><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
    </div>
  );
}
