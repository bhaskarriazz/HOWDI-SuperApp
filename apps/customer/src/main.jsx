import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import HowdiDockV2 from './components/HowdiDockV2.jsx';
import HowdiLaunchIntro from './components/HowdiLaunchIntro.jsx';
import { ConnectionBanner } from './v8/lifecycle/LifecycleStatus.jsx';
import { applyPrefs } from './howdiNewPrefs.js';
import './App.css';
import './ux-recovery.css';
import './howdi-theme-v8.css';
import './howdi-shell-v2.css';
import './connect-v5-shell.css';
import { lazy, Suspense } from 'react';
// DEV-only synthetic display-state sheet for states without a backend (stripped from production builds by the DEV check)
const MessagingStates = import.meta.env.DEV ? lazy(() => import('./v8/connect/MessagingStates.jsx')) : null;
const showStates = Boolean(MessagingStates) && new URLSearchParams(window.location.search).get('zen-states') === 'messaging';

// Re-apply device-local accessibility / language preferences before the first paint.
applyPrefs();
// DEV-only review host for the Home "more" screens (X01-X30): /?zen-more=1#zen=X01 (stripped from production builds).
const ZenHomeDev = import.meta.env.DEV ? lazy(() => import('./v8/zen/home/ZenHome.jsx')) : null;
const showMore = Boolean(ZenHomeDev) && new URLSearchParams(window.location.search).get('zen-more') === '1';
const devCtx = { user: { full_name: 'Test User', phone: '9876543210', email: 'test@gmail.com' }, api: async () => { throw new Error('dev'); }, openArea: () => {}, openAccount: () => {}, openRoute: () => {}, openZen: () => {}, requireLogin: () => {}, headers: () => ({}), apiBase: '' };

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {showMore ? <Suspense fallback={null}><ZenHomeDev ctx={devCtx} /></Suspense> : showStates ? <Suspense fallback={null}><MessagingStates /></Suspense> : <><HowdiLaunchIntro><App /><HowdiDockV2 fixedPillars /></HowdiLaunchIntro><ConnectionBanner /></>}
  </StrictMode>,
);
