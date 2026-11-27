import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import HowdiDockV2, { requestHowdiDestination } from './components/HowdiDockV2.jsx';
import { ConnectionBanner } from './v8/lifecycle/LifecycleStatus.jsx';
import FounderOnboardingHome, { FOUNDER_ROUTES, isFounderRoute } from './v8/founder-flow/FounderOnboardingHome.jsx';
import { FounderDesktopHeader, FounderPillarDock, DESTINATIONS } from './v8/founder-flow/FounderDesktopShell.jsx';
import { applyPrefs } from './howdiNewPrefs.js';
import './App.css';
import './ux-recovery.css';
import './howdi-theme-v8.css';
import './howdi-shell-v2.css';
import { lazy, Suspense } from 'react';
// DEV-only synthetic display-state sheet for states without a backend (stripped from production builds by the DEV check)
const MessagingStates = import.meta.env.DEV ? lazy(() => import('./v8/connect/MessagingStates.jsx')) : null;
const showStates = Boolean(MessagingStates) && new URLSearchParams(window.location.search).get('zen-states') === 'messaging';

// Re-apply device-local accessibility / language preferences before the first paint.
applyPrefs();
// Auth V3 is mounted on its eight explicit routes and is the default customer experience at root.
// The isolated review flag is respected when explicitly specified; defaults to active.
const PROTECTED_HOWDI_DESTS = new Set(['profile', 'hpay', 'messages', 'wallet', 'account', 'settings']);
function hasStoredSession() {
  try {
    return Boolean(localStorage.getItem('howdiSessionToken'));
  } catch {
    return false;
  }
}

const founderDefault = import.meta.env.VITE_FOUNDER_AUTH_V3 === '1' || import.meta.env.VITE_FOUNDER_AUTH_V3 !== '0';
if (founderDefault) {
  const currentPath = window.location.pathname;
  if (currentPath === '/' || currentPath === '/home') {
    const initialParams = new URLSearchParams(window.location.search);
    const initialHowdiTo = (initialParams.get('howdiTo') || '').toLowerCase();
    const initialAuthError = initialParams.get('auth_error') || '';
    let hasSession = false;
    let seen = false;
    try {
      hasSession = Boolean(localStorage.getItem('howdiSessionToken'));
      seen = localStorage.getItem('howdiFounderWelcomeSeen') === '1';
      if (!hasSession) localStorage.removeItem('howdiUser');
    } catch { /* fail closed to the welcome flow */ }
    if ((currentPath === '/home' || PROTECTED_HOWDI_DESTS.has(initialHowdiTo)) && !hasSession) {
      window.history.replaceState({}, '', `${FOUNDER_ROUTES.login}?howdiTo=${encodeURIComponent(initialHowdiTo || 'home')}`);
    } else if (initialAuthError) {
      window.history.replaceState({}, '', `${FOUNDER_ROUTES.login}?auth_error=${encodeURIComponent(initialAuthError)}`);
    } else if (currentPath === '/') {
      window.history.replaceState({}, '', hasSession ? (initialHowdiTo ? `/?howdiTo=${encodeURIComponent(initialHowdiTo)}` : '/home') : seen ? FOUNDER_ROUTES.login : FOUNDER_ROUTES.welcome);
    }
  }
}

function FounderRouteSwitch() {
  const [founderPath, setFounderPath] = useState(() => {
    const dest = (new URLSearchParams(window.location.search).get('howdiTo') || '').toLowerCase();
    if (dest) {
      if (PROTECTED_HOWDI_DESTS.has(dest) && !hasStoredSession()) {
        return true;
      }
      return false;
    }
    const path = window.location.pathname;
    if (path === '/home') {
      return !hasStoredSession();
    }
    return isFounderRoute(path) || path === '/';
  });
  const [unavailable, setUnavailable] = useState('');
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('howdiThemeV3') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
  });
  const [activePillar, setActivePillar] = useState(() => {
    if (window.location.pathname === '/home') return '';
    const dest = (new URLSearchParams(window.location.search).get('howdiTo') || (typeof window !== 'undefined' && window.__howdiActiveDestination) || '').toLowerCase();
    if (dest === 'home' || dest === 'howdihome') return '';
    const entry = Object.entries(DESTINATIONS).find(([k, v]) => v.toLowerCase() === dest);
    return entry ? entry[0] : (dest === 'spark' ? 'Spark' : '');
  });

  useEffect(() => {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    try {
      document.documentElement.setAttribute('data-theme', resolved);
      const prev = JSON.parse(localStorage.getItem('howdi_v8_prefs') || '{}');
      localStorage.setItem('howdi_v8_prefs', JSON.stringify({ ...prev, theme: resolved }));
    } catch {}
  }, [theme]);

  useEffect(() => {
    const onPop = () => {
      const dest = new URLSearchParams(window.location.search).get('howdiTo');
      if (dest) {
        if (PROTECTED_HOWDI_DESTS.has(dest.toLowerCase()) && !hasStoredSession()) {
          try { localStorage.removeItem('howdiUser'); } catch { /* ignore */ }
          window.history.replaceState({}, '', `${FOUNDER_ROUTES.login}?howdiTo=${encodeURIComponent(dest.toLowerCase())}`);
          setFounderPath(true);
          return;
        }
        setFounderPath(false);
        const entry = Object.entries(DESTINATIONS).find(([k, v]) => v.toLowerCase() === dest.toLowerCase());
        setActivePillar(entry ? entry[0] : (dest.toLowerCase() === 'spark' ? 'Spark' : ''));
        requestHowdiDestination(dest.toLowerCase());
      } else if (window.location.pathname === '/home') {
        if (!hasStoredSession()) {
          window.history.replaceState({}, '', FOUNDER_ROUTES.login);
          setFounderPath(true);
        } else {
          setFounderPath(false);
          setActivePillar('');
          requestHowdiDestination('home');
        }
      } else {
        setFounderPath(isFounderRoute(window.location.pathname) || window.location.pathname === '/');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const onActive = (event) => {
      const dest = String(event.detail?.destination || '').toLowerCase();
      if (dest === 'home' || dest === 'howdihome') {
        setActivePillar('');
        return;
      }
      const entry = Object.entries(DESTINATIONS).find(([k, v]) => v.toLowerCase() === dest);
      if (entry) setActivePillar(entry[0]);
      else if (dest === 'spark') setActivePillar('Spark');
      else if (dest === 'profile') setActivePillar('');
    };
    window.addEventListener('howdi:active', onActive);
    return () => window.removeEventListener('howdi:active', onActive);
  }, []);

  useEffect(() => {
    if (founderPath) return undefined;
    const params = new URLSearchParams(window.location.search);
    const destination = params.get('howdiTo') || (window.location.pathname === '/home' ? 'home' : '');
    if (!destination) return undefined;
    const destKey = destination.toLowerCase();
    const queryParam = params.get('q') || '';
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      const handled = queryParam
        ? (() => {
            const detail = { destination: destKey, query: queryParam, handled: false };
            window.dispatchEvent(new CustomEvent('howdi:navigate', { detail }));
            return Boolean(detail.handled);
          })()
        : requestHowdiDestination(destKey);
      if (handled) {
        window.clearInterval(timer);
        const keepUrl = queryParam
          ? `/?howdiTo=${encodeURIComponent(destKey)}&q=${encodeURIComponent(queryParam)}`
          : destKey === 'home' || destKey === 'howdihome' ? '/home' : `/?howdiTo=${encodeURIComponent(destKey)}`;
        window.history.replaceState({}, '', keepUrl);
      } else if (attempts >= 18) {
        window.clearInterval(timer);
        setUnavailable(`This HOWDI destination is not available on the current build: ${destination}`);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [founderPath]);

  const openNative = (destination, query = '') => {
    const rawDest = String(destination || '').toLowerCase();
    if (rawDest === 'home' || rawDest === 'howdihome') {
      setActivePillar('');
      window.history.pushState({}, '', '/home');
      setUnavailable('');
      setFounderPath(false);
      requestHowdiDestination('home');
      return;
    }
    const entry = Object.entries(DESTINATIONS).find(([k, v]) => v.toLowerCase() === rawDest);
    setActivePillar(entry ? entry[0] : (rawDest === 'spark' ? 'Spark' : ''));
    const nextUrl = query ? `/?howdiTo=${encodeURIComponent(rawDest)}&q=${encodeURIComponent(query)}` : `/?howdiTo=${encodeURIComponent(rawDest)}`;
    window.history.pushState({}, '', nextUrl);
    setUnavailable('');
    setFounderPath(false);
    if (query) {
      const detail = { destination: rawDest, query, handled: false };
      window.dispatchEvent(new CustomEvent('howdi:navigate', { detail }));
    } else {
      requestHowdiDestination(rawDest);
    }
  };

  const handleThemeChange = (th) => {
    setTheme(th);
    try { localStorage.setItem('howdiThemeV3', th); } catch {}
    try {
      document.documentElement.setAttribute('data-theme', th === 'dark' ? 'dark' : 'light');
      const prev = JSON.parse(localStorage.getItem('howdi_v8_prefs') || '{}');
      localStorage.setItem('howdi_v8_prefs', JSON.stringify({ ...prev, theme: th === 'dark' ? 'dark' : 'light' }));
    } catch {}
  };

  const currentUser = (() => {
    try { return JSON.parse(localStorage.getItem('howdiUser') || 'null'); } catch { return null; }
  })();

  if (founderPath) return <FounderOnboardingHome onOpenNative={openNative} />;

  return (
    <div className={`howdi-founder-shell ${theme === 'dark' ? 'dark' : ''}`}>
      <FounderDesktopHeader
        user={currentUser}
        theme={theme}
        onThemeChange={handleThemeChange}
        onOpenNative={openNative}
      />
      <main className="howdi-founder-pillar-host">
        <App />
      </main>
      <FounderPillarDock
        active={activePillar}
        onOpenNative={openNative}
      />
      <div style={{ display: 'none' }}>
        <HowdiDockV2 fixedPillars />
        <ConnectionBanner />
      </div>
      {unavailable && (
        <div role="alert" className="hfv-native-route-note">
          {unavailable}
          <button type="button" onClick={() => setUnavailable('')}>Dismiss</button>
        </div>
      )}
    </div>
  );
}
// DEV-only review host for the Home "more" screens (X01-X30): /?zen-more=1#zen=X01 (stripped from production builds).
const ZenHomeDev = import.meta.env.DEV ? lazy(() => import('./v8/zen/home/ZenHome.jsx')) : null;
const showMore = Boolean(ZenHomeDev) && new URLSearchParams(window.location.search).get('zen-more') === '1';
const devCtx = { user: { full_name: 'Test User', phone: '9876543210', email: 'test@gmail.com' }, api: async () => { throw new Error('dev'); }, openArea: () => {}, openAccount: () => {}, openRoute: () => {}, openZen: () => {}, requireLogin: () => {}, headers: () => ({}), apiBase: '' };

// Vite may re-evaluate this entry during HMR. Reuse the existing React root
// so development updates do not call createRoot twice for the same element.
const rootKey = '__howdiCustomerReactRoot__';
const root = window[rootKey] || (window[rootKey] = createRoot(document.getElementById('root')));
root.render(
  <StrictMode>
    {showMore ? <Suspense fallback={null}><ZenHomeDev ctx={devCtx} /></Suspense> : showStates ? <Suspense fallback={null}><MessagingStates /></Suspense> : <FounderRouteSwitch />}
  </StrictMode>,
);
