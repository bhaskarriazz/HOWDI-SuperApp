import { StrictMode, lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import HowdiDockV2, { requestHowdiDestination } from './components/HowdiDockV2.jsx';
import HowdiLaunchIntro from './components/HowdiLaunchIntro.jsx';
import { ConnectionBanner } from './v8/lifecycle/LifecycleStatus.jsx';
import { applyPrefs } from './howdiNewPrefs.js';
import FounderOnboardingHome, { isFounderRoute, FOUNDER_ROUTES } from './v8/founder-flow/FounderOnboardingHome.jsx';
import './App.css';
import './ux-recovery.css';
import './howdi-theme-v8.css';
import './howdi-shell-v2.css';
import './connect-v5-shell.css';

// Preserve all previously accepted native Customer routes/components behind the
// founder-flow feature flag. Direct preview routes are always reachable on this
// isolated implementation branch; no protected production release is changed.
const founderDefault = import.meta.env.VITE_FOUNDER_AUTH_V3 === '1';
if (founderDefault && window.location.pathname === '/') {
  const hasSession = Boolean(localStorage.getItem('howdiSessionToken'));
  const seen = localStorage.getItem('howdiFounderWelcomeSeen') === '1';
  window.history.replaceState({}, '', hasSession ? FOUNDER_ROUTES.home : seen ? FOUNDER_ROUTES.login : FOUNDER_ROUTES.splash);
}
applyPrefs();

const MessagingStates = import.meta.env.DEV ? lazy(() => import('./v8/connect/MessagingStates.jsx')) : null;
const showStates = Boolean(MessagingStates) && new URLSearchParams(window.location.search).get('zen-states') === 'messaging';
const ZenHomeDev = import.meta.env.DEV ? lazy(() => import('./v8/zen/home/ZenHome.jsx')) : null;
const showMore = Boolean(ZenHomeDev) && new URLSearchParams(window.location.search).get('zen-more') === '1';
const devCtx = { user: { full_name: 'Test User', phone: '9876543210', email: 'test@gmail.com' }, api: async () => { throw new Error('dev'); }, openArea: () => {}, openAccount: () => {}, openRoute: () => {}, openZen: () => {}, requireLogin: () => {}, headers: () => ({}), apiBase: '' };

function FounderRouteSwitch() {
  const [founderPath, setFounderPath] = useState(() => isFounderRoute(window.location.pathname));
  const [unavailable, setUnavailable] = useState('');
  useEffect(() => {
    const onPop = () => setFounderPath(isFounderRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    if (founderPath) return undefined;
    const dest = new URLSearchParams(window.location.search).get('howdiTo');
    if (!dest) return undefined;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (requestHowdiDestination(dest.toLowerCase())) {
        window.clearInterval(timer);
        window.history.replaceState({}, '', '/');
      } else if (attempts >= 18) {
        window.clearInterval(timer);
        setUnavailable(`This HOWDI destination is not available on the current build: ${dest}`);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [founderPath]);
  const openNative = destination => {
    // Ask existing App's navigation controller after it has mounted, rather than
    // loading a second fake version of each pillar into the founder auth module.
    window.history.pushState({}, '', `/?howdiTo=${encodeURIComponent(destination)}`);
    setUnavailable(''); setFounderPath(false);
  };
  if (founderPath) return <FounderOnboardingHome onOpenNative={openNative} />;
  return <>
    <HowdiLaunchIntro><App /><HowdiDockV2 fixedPillars /></HowdiLaunchIntro>
    <ConnectionBanner />
    {unavailable && <div role="alert" className="hfv-native-route-note">{unavailable}<button type="button" onClick={() => setUnavailable('')}>Dismiss</button></div>}
  </>;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {showMore ? <Suspense fallback={null}><ZenHomeDev ctx={devCtx} /></Suspense>
      : showStates ? <Suspense fallback={null}><MessagingStates /></Suspense>
      : <FounderRouteSwitch />}
  </StrictMode>,
);
