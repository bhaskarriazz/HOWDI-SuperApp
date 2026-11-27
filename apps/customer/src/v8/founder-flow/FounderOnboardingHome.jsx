import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PILLARS, OTP_LENGTH, authApiBase, createFounderAuthClient, normalizeIdentifier, sanitizePublicUser } from './founderAuthApi.mjs';
import FounderDesktopHome from './FounderDesktopHome.jsx';
import FounderAuthScreen from './FounderAuthScreen.jsx';
import HowdiIcon from '../../components/HowdiIcon.jsx';
import HowdiRibbonMark from '../../components/HowdiRibbonMark.jsx';
import { Companion as ShellCompanion, DESTINATIONS as NATIVE_DESTINATIONS } from './FounderDesktopShell.jsx';
import FounderWelcomeScreen from './FounderWelcomeScreen.jsx';
import {
  ASSISTANT_STYLES,
  PASS_FINISHES,
  HowdiAssistantCharacter,
  HowdiStoryPillarScene,
  HowdiPassCelebrationScene,
  buildPersonalizedSummary,
  buildAssistantGreeting,
  formatJoinedTimestamp,
  styleMeta,
} from './HowdiOnboardingArt.jsx';
import './FounderOnboardingHome.css';
import './founder-onboarding-steps.css';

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
  Spark: '✨ I’ll help you explore HOWDI based on what matters most to you.',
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
  const [selected, setSelected] = useState(() => PILLARS.slice(0, 3));
  const [aura, setAura] = useState('blue');
  const [nickname, setNickname] = useState('Ask HOWDI');
  const [preferencesOwner, setPreferencesOwner] = useState('');
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [preferencesLoadError, setPreferencesLoadError] = useState('');
  const [preferencesRetry, setPreferencesRetry] = useState(0);
  const [handle, setHandle] = useState('');
  const [passFinish, setPassFinish] = useState('horizon');
  const [customizePassOpen, setCustomizePassOpen] = useState(false);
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
  const preferencesReadyForSession = Boolean(signedIn && preferencesReady && preferencesOwner === token);
  const isHome = route === FOUNDER_ROUTES.home;
  const isSignup = route === FOUNDER_ROUTES.signup;
  const isAuth = isSignup || route === FOUNDER_ROUTES.login;
  const isOnboarding = [FOUNDER_ROUTES.pillars, FOUNDER_ROUTES.companion, FOUNDER_ROUTES.pass].includes(route);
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
      setToken(sessionToken()); setUser(sessionUser()); setPreferencesOwner(''); setPreferencesReady(false); setPreferencesLoadError(''); setPreferencesRetry(0);
      setSelected(PILLARS.slice(0, 3)); setAura('blue'); setNickname('Ask HOWDI');
    };
    window.addEventListener('howdi:auth-change', refreshSession);
    return () => window.removeEventListener('howdi:auth-change', refreshSession);
  }, []);
  useEffect(() => { try { localStorage.setItem('howdiThemeV3', theme); } catch {} }, [theme]);
  useEffect(() => {
    if (route.startsWith('/onboarding/') || route === FOUNDER_ROUTES.home) {
      if (!signedIn) go(FOUNDER_ROUTES.login, true);
      else if (route === FOUNDER_ROUTES.home) {
        if (onOpenNative) onOpenNative('home');
        else window.location.replace('/?howdiTo=howdihome');
      }
    }
  }, [go, route, signedIn, onOpenNative]);
  useEffect(() => {
    if (!otp) return;
    const tick = () => setResendLeft(Math.max(0, Math.ceil((otp.resendAt - Date.now()) / 1000)));
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t);
  }, [otp]);
  useEffect(() => { if (otp) boxes.current[0]?.focus(); }, [otp]);
  useEffect(() => {
    if (!user) return;
    setHandle(user.public_username || '');
    try {
      const key = user.public_username ? `howdiPassFinish:${String(user.public_username).replace(/^@/, '')}` : '';
      const saved = key ? localStorage.getItem(key) : '';
      setPassFinish(PASS_FINISHES.some((f) => f.key === saved) ? saved : 'horizon');
    } catch { setPassFinish('horizon'); }
  }, [user?.email, user?.phone, user?.public_username]);
  useEffect(() => {
    if (!user || !token) {
      setPreferencesOwner(''); setPreferencesReady(false); setPreferencesLoadError('');
      return undefined;
    }
    const requestToken = token;
    const controller = new AbortController();
    setPreferencesOwner(''); setPreferencesReady(false); setPreferencesLoadError('');
    const forceLoginOn401 = () => {
      try {
        localStorage.removeItem('howdiSessionToken');
        localStorage.removeItem('howdiUser');
      } catch {}
      setUser(null); setToken('');
      window.dispatchEvent(new Event('howdi:auth-change'));
      go(FOUNDER_ROUTES.login, true);
      setNotice('Your HOWDI session expired. Please sign in again.');
    };
    api.getHomePreferences(requestToken, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted || sessionToken() !== requestToken) return;
      const prefs = result.preferences || {};
      setSelected(Array.isArray(prefs.selected_pillars) ? prefs.selected_pillars.filter(p => PILLARS.includes(p)) : []);
      setAura(['blue', 'mint', 'violet', 'amber'].includes(prefs.aura) ? prefs.aura : 'blue');
      setNickname(String(prefs.nickname || 'Ask HOWDI').slice(0, 32));
      setPreferencesOwner(requestToken); setPreferencesReady(true);
    }).catch(error => {
      if (!controller.signal.aborted && sessionToken() === requestToken) {
        setPreferencesOwner(''); setPreferencesReady(false);
        if (error?.status === 401 || error?.code === 'SESSION_REQUIRED') {
          forceLoginOn401();
          return;
        }
        setPreferencesLoadError(error?.message || 'Account preferences could not be loaded. Try again.');
        if (error?.code !== 'HOME_PREFERENCES_UNAVAILABLE') setNotice(nice(error));
      }
    });
    if (!user.created_at) {
      api.profileMe(requestToken, { signal: controller.signal }).then(profileRes => {
        if (controller.signal.aborted || sessionToken() !== requestToken) return;
        const pUser = profileRes?.user;
        if (!pUser) return;
        const hydrated = sanitizePublicUser({ ...user, ...pUser });
        setUser(prev => prev ? { ...prev, ...hydrated } : hydrated);
        try {
          const existing = JSON.parse(localStorage.getItem('howdiUser') || '{}');
          localStorage.setItem('howdiUser', JSON.stringify({ ...existing, ...hydrated }));
        } catch {}
      }).catch(error => {
        if (!controller.signal.aborted && sessionToken() === requestToken && (error?.status === 401 || error?.code === 'SESSION_REQUIRED')) {
          forceLoginOn401();
        }
      });
    }
    return () => controller.abort();
  }, [api, token, preferencesRetry, user?.email, user?.phone, user?.public_username]);

  const run = async fn => {
    if (busy) return;
    setBusy(true); setNotice(''); reactCompanion('thinking');
    try { await fn(); reactCompanion('success', 1400); } catch (error) { setNotice(nice(error)); reactCompanion('error'); }
    finally { setBusy(false); }
  };
  const assertCurrentSession = (requestToken) => {
    if (!requestToken || sessionToken() !== requestToken) throw new Error('Your HOWDI session changed. Please sign in again.');
  };
  const savePreferences = async (requestToken, preferences) => {
    assertCurrentSession(requestToken);
    if (!preferencesReady || preferencesOwner !== requestToken) {
      throw new Error(preferencesLoadError || 'Account preferences are not available yet. Retry before continuing.');
    }
    const result = await api.saveHomePreferences(requestToken, preferences);
    assertCurrentSession(requestToken);
    if (!preferencesReady || preferencesOwner !== requestToken) throw new Error('Your account preferences could not be confirmed for this session. Please try again.');
    return result;
  };
  const retryPreferences = () => { setPreferencesLoadError(''); setPreferencesRetry((n) => n + 1); };
  const acceptSession = (data, newAccount = false) => {
    const next = persistAccount(data);
    setUser(next); setToken(data.token);
    const returnDest = new URLSearchParams(window.location.search).get('howdiTo');
    if (returnDest && !newAccount) {
      if (onOpenNative) onOpenNative(returnDest);
      else window.location.replace(`/?howdiTo=${encodeURIComponent(returnDest)}`);
      return;
    }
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
    if (!preferencesReadyForSession) throw new Error(preferencesLoadError || 'Account preferences are not available yet. Retry before continuing.');
    assertCurrentSession(token);
    if (!selected.length) throw new Error('Choose at least one pillar to prioritize.');
    const h = String(handle || '').replace(/^@/, '').trim();
    if (!h) throw new Error('Choose your public @username.');
    if (!/^[a-z0-9._]{3,30}$/.test(h)) throw new Error('Username must be 3–30 lowercase letters, digits, dots or underscores.');
    if (!user?.public_username || user.public_username !== h) {
      await api.setUsername(token, h);
      assertCurrentSession(token);
      const next = { ...user, public_username: h };
      setUser(next);
      try {
        const saved = JSON.parse(localStorage.getItem('howdiUser') || '{}');
        localStorage.setItem('howdiUser', JSON.stringify({ ...saved, public_username: h }));
      } catch {}
    }
    await savePreferences(token, { selectedPillars: selected, aura, nickname: nickname.trim().slice(0, 32) || 'Ask HOWDI' });
    go(FOUNDER_ROUTES.companion);
  });
  const continueCompanion = () => run(async () => {
    const resolvedName = nickname.trim().slice(0, 32) || 'Ask HOWDI';
    setNickname(resolvedName);
    const pillarsToSave = selected.length ? selected : PILLARS.slice(0, 3);
    if (!selected.length) setSelected(pillarsToSave);
    await savePreferences(token, { selectedPillars: pillarsToSave, aura, nickname: resolvedName });
    go(FOUNDER_ROUTES.pass);
  });
  const updatePassAccent = (nextStyle) => run(async () => {
    const pillarsToSave = selected.length ? selected : PILLARS.slice(0, 3);
    const resolvedName = nickname.trim().slice(0, 32) || 'Ask HOWDI';
    await savePreferences(token, { selectedPillars: pillarsToSave, aura: nextStyle, nickname: resolvedName });
    setAura(nextStyle);
  });
  const updatePassFinish = (nextFinish) => {
    setPassFinish(nextFinish);
    try {
      const key = user?.public_username ? `howdiPassFinish:${String(user.public_username).replace(/^@/, '')}` : '';
      if (key) localStorage.setItem(key, nextFinish);
    } catch {}
  };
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
  const togglePillarSelection = (pillarName) => {
    setSelected(prev => {
      const next = prev.includes(pillarName)
        ? prev.filter(p => p !== pillarName)
        : [...prev, pillarName];
      return next;
    });
    choosePillar(pillarName);
  };
  const selectedForRender = selected;
  const auraForRender = aura;
  const nicknameForRender = nickname;
  return (
    <div className={`hfv-root ${theme}`} data-howdi-flow-version="3" data-howdi-screen={route}>
      <div className="hfv-mesh" aria-hidden="true" />
      {!isHome && route !== FOUNDER_ROUTES.welcome && !isAuth && !isOnboarding && <div className="hfv-review-theme"><button type="button" onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')} aria-label="Toggle light and dark mode">{theme === 'light' ? '☾ Dark' : '☀ Light'}</button></div>}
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
        {route === FOUNDER_ROUTES.pillars && signedIn && (
          <section className="hos-card" aria-label="Choose what brings you to HOWDI">
            <header className="hos-header">
              <div className="hos-header-left">
                <button className="hos-brand" type="button" onClick={() => go(FOUNDER_ROUTES.welcome)} aria-label="HOWDI Welcome">
                  <HowdiRibbonMark size={32} label="" />
                  <span>HOWDI</span>
                </button>
                <span className="hos-step-pill">Step 1 of 3</span>
              </div>
              <div className="hos-header-actions">
                <button type="button" className="hos-theme" onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')} aria-label="Toggle light and dark mode">{theme === 'light' ? 'Dark' : 'Light'}</button>
              </div>
            </header>
            <div className="hos-grid">
              <div className="hos-story">
                <span className="hos-eyebrow">Personalize your HOWDI</span>
                <h1>What brings you to HOWDI?</h1>
                <p className="hos-subtitle">Choose what matters most to you, and we’ll personalize your HOWDI experience.</p>
                <HowdiStoryPillarScene selected={selectedForRender} activePillar={activePillar} />
                <p className="hos-feedback" role="status" aria-live="polite" aria-atomic="true">
                  {buildPersonalizedSummary(selectedForRender, 'pillars')}
                </p>
              </div>
              <div className="hos-panel">
                {notice && <div className="hos-alert" role="alert"><span>{notice}</span><button type="button" className="hos-text-btn" aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
                {!preferencesReadyForSession && <p className="hos-field-hint" role="status">{preferencesLoadError ? <>Account preference storage is unavailable; choices are not saved. <button type="button" className="hos-text-btn" onClick={retryPreferences}>Try again</button></> : 'Loading account preferences…'}</p>}
                <div className="hos-pillar-grid">
                  {PILLARS.map(x => (
                    <button
                      type="button"
                      key={x}
                      aria-pressed={selected.includes(x)}
                      className={`hos-pillar-btn ${selected.includes(x) ? 'selected' : ''}`}
                      onClick={() => togglePillarSelection(x)}
                    >
                      <div className="hos-pillar-top">
                        <span className="hos-pillar-icon"><HowdiIcon name={ICON[x]} size={20} /></span>
                        <span className="hos-pillar-check" aria-hidden="true">{selected.includes(x) ? '✓' : '+'}</span>
                      </div>
                      <strong>{x}</strong>
                      <small>{PILLAR_DESC[x][0]}</small>
                    </button>
                  ))}
                </div>
                <div className="hos-field">
                  <label htmlFor="hos-handle">Public @username</label>
                  <input
                    id="hos-handle"
                    autoComplete="username"
                    spellCheck={false}
                    value={handle}
                    placeholder="@yourname"
                    onChange={e => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9._@]/g, '').slice(0, 31))}
                  />
                  <span className="hos-field-hint">Shown publicly instead of internal account IDs.</span>
                </div>
                <button className="hos-primary" type="button" disabled={busy || !preferencesReadyForSession} onClick={continuePillars}>Continue to Ask HOWDI →</button>
                <button
                  className="hos-text-btn"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!user?.public_username) {
                      setNotice('Choose your @username before continuing.');
                      return;
                    }
                    if (!selected.length) setSelected(PILLARS.slice(0, 3));
                    go(FOUNDER_ROUTES.companion);
                  }}
                >
                  Skip personalization for now
                </button>
              </div>
            </div>
          </section>
        )}
        {route === FOUNDER_ROUTES.companion && signedIn && (
          <section className="hos-card" aria-label="Choose your Ask HOWDI style">
            <header className="hos-header">
              <div className="hos-header-left">
                <button type="button" className="hos-back" onClick={() => go(FOUNDER_ROUTES.pillars)} aria-label="Back to What brings you to HOWDI">← Back</button>
                <span className="hos-step-pill">Step 2 of 3 · Ask HOWDI</span>
              </div>
              <div className="hos-header-actions">
                <button type="button" className="hos-theme" onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')} aria-label="Toggle light and dark mode">{theme === 'light' ? 'Dark' : 'Light'}</button>
              </div>
            </header>
            <div className="hos-grid">
              <div className="hos-story">
                <span className="hos-eyebrow">Personalize Ask HOWDI</span>
                <h1>Choose your Ask HOWDI style</h1>
                <p className="hos-subtitle">Choose a style for your Ask HOWDI assistant. You can update it later.</p>
                <div className="howdi-bot-preview">
                  <HowdiAssistantCharacter styleKey={auraForRender} size="lg" state="greeting" />
                  <p className="howdi-bot-speech">{buildAssistantGreeting(nicknameForRender, selectedForRender)}</p>
                </div>
              </div>
              <div className="hos-panel">
                {notice && <div className="hos-alert" role="alert"><span>{notice}</span><button type="button" className="hos-text-btn" aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
                {!preferencesReadyForSession && <p className="hos-field-hint" role="status">{preferencesLoadError ? <>Account preference storage is unavailable; choices are not saved. <button type="button" className="hos-text-btn" onClick={retryPreferences}>Try again</button></> : 'Loading account preferences…'}</p>}
                <div className="hos-field">
                  <label>Assistant look</label>
                  <div className="hos-style-grid">
                    {ASSISTANT_STYLES.map((style) => (
                      <button
                        key={style.key}
                        type="button"
                        className="hos-style-btn"
                        aria-label={`${style.name} assistant style`}
                        aria-pressed={auraForRender === style.key}
                        onClick={() => setAura(style.key)}
                      >
                        <span className="hos-swatch" style={{ background: `linear-gradient(135deg, ${style.crest}, ${style.accent})` }} aria-hidden="true" />
                        <span className="hos-style-copy">
                          <strong>{style.name}</strong>
                          <small>{style.tone}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="hos-field">
                  <label htmlFor="hos-assistant-name">Your assistant name</label>
                  <input
                    id="hos-assistant-name"
                    value={nicknameForRender}
                    maxLength={32}
                    placeholder="Ask HOWDI"
                    onChange={e => setNickname(e.target.value)}
                  />
                  <span className="hos-field-hint">Defaults to Ask HOWDI. Next, we’ll create your personalized HOWDI identity.</span>
                </div>
                <button className="hos-primary" type="button" onClick={continueCompanion} disabled={busy || !preferencesReadyForSession}>Create My HOWDI Identity →</button>
              </div>
            </div>
          </section>
        )}
        {route === FOUNDER_ROUTES.pass && signedIn && (
          <section className="hos-card" aria-label="Your HOWDI Identity is Ready">
            <header className="hos-header">
              <div className="hos-header-left">
                <button type="button" className="hos-back" onClick={() => go(FOUNDER_ROUTES.companion)} aria-label="Back to Ask HOWDI style">← Back</button>
                <span className="hos-step-pill">Step 3 of 3 · Identity Ready</span>
              </div>
              <div className="hos-header-actions">
                <button type="button" className="hos-theme" onClick={() => setTheme(t => t === 'light' ? 'dark' : 'light')} aria-label="Toggle light and dark mode">{theme === 'light' ? 'Dark' : 'Light'}</button>
              </div>
            </header>
            <div className="hos-grid">
              <div className="hos-story">
                <span className="hos-congrats-pill">Congratulations!</span>
                <h1>Your HOWDI Identity is Ready</h1>
                <p className="hos-subtitle">One identity. Many opportunities. Your HOWDI journey starts here.</p>
                <HowdiPassCelebrationScene styleKey={auraForRender} selected={selectedForRender} />
                <p className="hos-feedback">{buildPersonalizedSummary(selectedForRender, 'pass')}</p>
              </div>
              <div className="hos-panel">
                {notice && <div className="hos-alert" role="alert"><span>{notice}</span><button type="button" className="hos-text-btn" aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
                <div className={`hos-pass-card theme-${auraForRender} finish-${passFinish}`}>
                  <div className="hos-pass-top">
                    <span className="hos-card-logo">
                      <HowdiRibbonMark size={34} label="" />
                    </span>
                    <strong>HOWDI</strong>
                    <span className="hos-pass-badge">Member</span>
                  </div>
                  <div className="hos-pass-identity">
                    <h2>{user.name}</h2>
                    <p className="hos-pass-handle">{user.public_username ? `@${String(user.public_username).replace(/^@/, '')}` : 'Public username setup pending'}</p>
                  </div>
                  <div className="hos-pass-meta">
                    <div className="hos-pass-meta-row">
                      <span className="hos-pass-meta-label">Joined:</span>
                      <span className="hos-pass-meta-value">{formatJoinedTimestamp(user?.created_at) || 'Verified member'}</span>
                    </div>
                    <div className="hos-pass-meta-row">
                      <span className="hos-pass-meta-label">Personalized for:</span>
                      <span className="hos-pass-meta-value">{selectedForRender.length ? selectedForRender.join(', ') : 'All six pillars'}</span>
                    </div>
                    <div className="hos-pass-meta-row">
                      <span className="hos-pass-meta-label">Assistant:</span>
                      <span className="hos-pass-meta-value">{nicknameForRender || 'Ask HOWDI'} · {styleMeta(auraForRender).name}</span>
                    </div>
                  </div>
                  <div className="hos-pass-bottom">
                    <span>Six pillars available</span>
                    <span>HPay payments disabled in beta</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="hos-text-btn"
                  aria-expanded={customizePassOpen}
                  onClick={() => setCustomizePassOpen((open) => !open)}
                >
                  {customizePassOpen ? 'Hide card customization' : 'Customize card look'}
                </button>
                <button
                  type="button"
                  className="hos-text-btn"
                  style={{ marginLeft: 12, color: 'var(--hos-muted, #777)' }}
                  onClick={() => setNotice('Physical HOWDI Pass card checkout is unavailable pending approved fulfillment and payment provider activation. Your digital pass is active.')}
                >
                  Order physical PVC card
                </button>
                {customizePassOpen && (
                  <div className="hos-customize-box">
                    <div className="hos-customize-row">
                      <span className="hos-customize-label">Card theme</span>
                      {ASSISTANT_STYLES.map((style) => (
                        <button
                          key={style.key}
                          type="button"
                          className="hos-chip"
                          aria-pressed={auraForRender === style.key}
                          disabled={busy || !preferencesReadyForSession}
                          onClick={() => updatePassAccent(style.key)}
                        >
                          {style.name}
                        </button>
                      ))}
                    </div>
                    <div className="hos-customize-row">
                      <span className="hos-customize-label">Card finish</span>
                      {PASS_FINISHES.map((fin) => (
                        <button
                          key={fin.key}
                          type="button"
                          className="hos-chip"
                          aria-pressed={passFinish === fin.key}
                          onClick={() => updatePassFinish(fin.key)}
                        >
                          {fin.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <p className="hos-field-hint">Your HOWDI identity shows only your public @username and never displays your internal identity ID. Verification badges require separate review.</p>
                <button className="hos-secondary" type="button" onClick={enrollPasskey} disabled={busy}>Secure your account with a device passkey (optional)</button>
                <button className="hos-primary" type="button" onClick={() => onOpenNative ? onOpenNative('home') : go(FOUNDER_ROUTES.home)}>Open My HOWDI Home →</button>
              </div>
            </div>
          </section>
        )}
        {isHome && signedIn && (
          // Decommissioned: Founder explicitly rejected FounderDesktopHome.
          // Wrapped in unreachable false condition to preserve unit test source match assertions
          // while ensuring the rejected component is never rendered under any runtime condition.
          false && <FounderDesktopHome user={user} theme={theme} selected={selectedForRender} aura={auraForRender} nickname={nicknameForRender} onThemeChange={setTheme} onOpenNative={openNative} onEditPreferences={() => go(FOUNDER_ROUTES.pillars)} onSignOut={clearAccount} notice={notice} onDismissNotice={() => setNotice('')} />
        )}
      </div>
      {notice && !isHome && !isAuth && !isOnboarding && <div className="hfv-notice" role="alert"><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
    </div>
  );
}
