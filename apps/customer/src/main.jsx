import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import HowdiDockV2, { requestHowdiDestination } from './components/HowdiDockV2.jsx';
import HowdiLaunchIntro from './components/HowdiLaunchIntro.jsx';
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
const founderDefault = import.meta.env.VITE_FOUNDER_AUTH_V3 === '1' || import.meta.env.VITE_FOUNDER_AUTH_V3 !== '0';
if (founderDefault && window.location.pathname === '/' && !new URLSearchParams(window.location.search).has('howdiTo')) {
  // Storage can be disabled by browser privacy settings. Treat that as a guest
  // start and let the server-authenticated flow establish the real session.
  let hasSession = false;
  let seen = false;
  try {
    hasSession = Boolean(localStorage.getItem('howdiSessionToken'));
    seen = localStorage.getItem('howdiFounderWelcomeSeen') === '1';
  } catch { /* fail closed to the welcome flow */ }
  window.history.replaceState({}, '', hasSession ? FOUNDER_ROUTES.home : seen ? FOUNDER_ROUTES.login : FOUNDER_ROUTES.splash);
}

function FounderRouteSwitch() {
  const [founderPath, setFounderPath] = useState(() => {
    const hasHowdiTo = Boolean(new URLSearchParams(window.location.search).get('howdiTo'));
    if (hasHowdiTo) return false;
    return isFounderRoute(window.location.pathname) || window.location.pathname === '/';
  });
  const [unavailable, setUnavailable] = useState('');
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('howdiThemeV3') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
  });
  const [activePillar, setActivePillar] = useState(() => {
    const dest = new URLSearchParams(window.location.search).get('howdiTo') || (typeof window !== 'undefined' && window.__howdiActiveDestination) || 'connect';
    const entry = Object.entries(DESTINATIONS).find(([k, v]) => v === dest.toLowerCase());
    return entry ? entry[0] : 'Connect';
  });

  useEffect(() => {
    const onPop = () => {
      const hasHowdiTo = Boolean(new URLSearchParams(window.location.search).get('howdiTo'));
      if (hasHowdiTo) {
        setFounderPath(false);
      } else {
        setFounderPath(isFounderRoute(window.location.pathname) || window.location.pathname === '/');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const onActive = (event) => {
      const dest = String(event.detail?.destination || '');
      const entry = Object.entries(DESTINATIONS).find(([k, v]) => v === dest.toLowerCase());
      if (entry) setActivePillar(entry[0]);
    };
    window.addEventListener('howdi:active', onActive);
    return () => window.removeEventListener('howdi:active', onActive);
  }, []);

  useEffect(() => {
    if (founderPath) return undefined;
    const destination = new URLSearchParams(window.location.search).get('howdiTo');
    if (!destination) return undefined;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (requestHowdiDestination(destination.toLowerCase())) {
        window.clearInterval(timer);
        window.history.replaceState({}, '', `/?howdiTo=${encodeURIComponent(destination.toLowerCase())}`);
      } else if (attempts >= 18) {
        window.clearInterval(timer);
        setUnavailable(`This HOWDI destination is not available on the current build: ${destination}`);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [founderPath]);

  const openNative = destination => {
    if (destination === 'home') {
      window.history.pushState({}, '', FOUNDER_ROUTES.home);
      setUnavailable('');
      setFounderPath(true);
      return;
    }
    const entry = Object.entries(DESTINATIONS).find(([k, v]) => v === destination.toLowerCase());
    if (entry) setActivePillar(entry[0]);
    window.history.pushState({}, '', `/?howdiTo=${encodeURIComponent(destination)}`);
    setUnavailable('');
    setFounderPath(false);
  };

  const handleThemeChange = (th) => {
    setTheme(th);
    try { localStorage.setItem('howdiThemeV3', th); } catch {}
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
    {showMore ? <Suspense fallback={null}><ZenHomeDev ctx={devCtx} /></Suspense> : showStates ? <Suspense fallback={null}><MessagingStates /></Suspense> : <HowdiLaunchIntro><FounderRouteSwitch /></HowdiLaunchIntro>}
  </StrictMode>,
);
