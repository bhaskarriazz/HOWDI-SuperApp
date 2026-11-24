import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import HowdiDockV2, { requestHowdiDestination } from './components/HowdiDockV2.jsx';
import HowdiLaunchIntro from './components/HowdiLaunchIntro.jsx';
import { ConnectionBanner } from './v8/lifecycle/LifecycleStatus.jsx';
import FounderAuthV3Adapter, { FOUNDER_ROUTES, founderScreenForPath, founderPathForScreen } from './v8/founder-flow/FounderAuthV3Adapter.jsx';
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
// Auth V3 is the integrated root experience. Set VITE_FOUNDER_AUTH_V3=0 or
// visit /?legacy=1 to keep the previous application shell available for review.
// The native app remains the owner of all six pillars after the flow hands off.
const founderDefault = import.meta.env.VITE_FOUNDER_AUTH_V3 !== '0';
const legacyRequested = new URLSearchParams(window.location.search).get('legacy') === '1';
function rootFounderPath() {
  // Storage can be disabled by browser privacy settings. Treat that as a guest
  // start and let the server-authenticated flow establish the real session.
  let hasSession = false;
  let seen = false;
  try {
    if (new URLSearchParams(window.location.search).has('auth_error')) return FOUNDER_ROUTES.login;
    const user = JSON.parse(localStorage.getItem('howdiUser') || 'null');
    hasSession = Boolean(localStorage.getItem('howdiSessionToken') && user && typeof user === 'object');
    seen = localStorage.getItem('howdiFounderWelcomeSeen') === '1';
  } catch { /* fail closed to the welcome flow */ }
  return hasSession ? FOUNDER_ROUTES.home : seen ? FOUNDER_ROUTES.login : FOUNDER_ROUTES.splash;
}
if (founderDefault && !legacyRequested && window.location.pathname === '/') {
  window.history.replaceState({}, '', rootFounderPath());
}

function FounderRouteSwitch() {
  const [founderScreen, setFounderScreen] = useState(() => founderScreenForPath(window.location.pathname));
  const [unavailable, setUnavailable] = useState('');
  useEffect(() => {
    const onPop = () => {
      let path = window.location.pathname;
      if (founderDefault && !new URLSearchParams(window.location.search).has('legacy') && path === '/') {
        path = rootFounderPath();
        window.history.replaceState({}, '', path);
      }
      setFounderScreen(founderScreenForPath(path));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    if (founderScreen) return undefined;
    const destination = new URLSearchParams(window.location.search).get('howdiTo');
    if (!destination) return undefined;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (requestHowdiDestination(destination.toLowerCase())) {
        window.clearInterval(timer);
        window.history.replaceState({}, '', '/');
      } else if (attempts >= 18) {
        window.clearInterval(timer);
        setUnavailable(`This HOWDI destination is not available on the current build: ${destination}`);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [founderScreen]);
  const navigateFounder = (screen, options = {}) => {
    const path = founderPathForScreen(screen);
    if (!path) return;
    if (options.replace) window.history.replaceState({}, '', path);
    else if (window.location.pathname !== path) window.history.pushState({}, '', path);
    setUnavailable('');
    setFounderScreen(screen);
  };
  const openNative = destination => {
    window.history.pushState({}, '', `/?howdiTo=${encodeURIComponent(destination)}`);
    setUnavailable('');
    setFounderScreen(null);
  };
  if (founderScreen) return <FounderAuthV3Adapter initialScreen={founderScreen} onNavigate={navigateFounder} onOpenNative={openNative} />;
  return <>
    <App />
    <HowdiDockV2 fixedPillars />
    <ConnectionBanner />
    {unavailable && <div role="alert" className="hfv-native-route-note">{unavailable}<button type="button" onClick={() => setUnavailable('')}>Dismiss</button></div>}
  </>;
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
