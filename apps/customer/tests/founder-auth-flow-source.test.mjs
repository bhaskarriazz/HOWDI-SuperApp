import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = new URL('../src/', import.meta.url);
const flow = readFileSync(new URL('v8/founder-flow/FounderOnboardingHome.jsx', src), 'utf8');
const adapter = readFileSync(new URL('v8/founder-flow/FounderAuthV3Adapter.jsx', src), 'utf8');
const api = readFileSync(new URL('v8/founder-flow/founderAuthApi.mjs', src), 'utf8');
const entry = readFileSync(new URL('main.jsx', src), 'utf8');

test('Auth V3 exposes the approved eight screens and puts the experience at the default root', () => {
  assert.match(flow, /\["splash", "welcome", "signup", "login", "pillars", "companion", "pass", "home"\]/);
  assert.match(entry, /const founderDefault = import\.meta\.env\.VITE_FOUNDER_AUTH_V3 !== '0'/);
  assert.match(entry, /hasSession \? FOUNDER_ROUTES\.home : seen \? FOUNDER_ROUTES\.login : FOUNDER_ROUTES\.splash/);
  assert.match(entry, /founderDefault && !legacyRequested && window\.location\.pathname === '\/'/);
  assert.match(entry, /legacyRequested.*legacy.*1/);
});

test('HMR reuses the mounted React root instead of creating a duplicate root', () => {
  assert.match(entry, /const rootKey = '__howdiCustomerReactRoot__'/);
  assert.match(entry, /window\[rootKey\] \|\| \(window\[rootKey\] = createRoot\(/);
  assert.match(entry, /root\.render\(/);
});

test('the six canonical pillars retain their order and Spark is the fixed third dock item', () => {
  assert.match(flow, /HOWDI_PILLARS = Object\.freeze\(\["Connect", "Shop", "Spark", "Move", "Work", "Learn"\]\)/);
  assert.match(flow, /index === 2 \? "spark"/);
  assert.match(flow, /aria-label="HOWDI pillars"/);
});

test('flow transitions synchronize the React screen with the host route and browser history', () => {
  assert.match(flow, /onNavigate,\s*initialScreen/);
  assert.match(flow, /onNavigate\?\.\(next, \{ replace \}\)/);
  assert.match(flow, /onNavigate\?\.\(previous\)/);
  assert.match(flow, /if \(initialScreen\) setScreen\(initialScreen\)/);
  assert.match(adapter, /FOUNDER_ROUTES = Object\.freeze/);
  assert.match(entry, /window\.history\.pushState/);
  assert.match(entry, /window\.addEventListener\('popstate'/);
});

test('signup, OTP, password, passkey, Google and username actions call existing HOWDI endpoints', () => {
  for (const method of ['login', 'phoneCapabilities', 'startSignup', 'phoneCode', 'emailCode', 'verifySignup', 'completeSignup', 'verifyEmail', 'verifyPhone', 'resendSignup', 'setUsername', 'passkeyLogin', 'googleUrl']) {
    assert.match(adapter, new RegExp(`${method}:`), `${method} adapter`);
  }
  assert.match(flow, /Continue with Google/);
  assert.match(flow, /window\.location\.assign\(target\.href\)/);
  assert.match(flow, /!\/\^\\d\{4\}\$\//);
  assert.match(api, /OTP_LENGTH = 4/);
  assert.match(api, /\/api\/auth\/google\/start/);
});

test('new account session is validated, persisted through the shared HOWDI keys, and broadcast', () => {
  assert.match(adapter, /if \(!result\?\.token \|\| !result\?\.user\)/);
  assert.match(adapter, /localStorage\.setItem\("howdiSessionToken"/);
  assert.match(adapter, /localStorage\.setItem\("howdiUser"/);
  assert.match(adapter, /howdi:auth-change/);
  assert.match(flow, /onSessionChange\(result, reason\)/);
});

test('onboarding preferences are token-scoped and must be confirmed by the backend', () => {
  assert.match(api, /\/api\/customer\/home-preferences/);
  assert.match(adapter, /api\.getHomePreferences\(requestToken, \{ signal: controller\.signal \}\)/);
  assert.match(adapter, /readSession\(\)\?\.token !== requestToken/);
  assert.match(adapter, /api\.saveHomePreferences\(session\.token, next\)/);
  assert.match(flow, /result\?\.ok === true/);
  assert.match(flow, /preference storage is unavailable/);
});

test('logout clears the account boundary before the best-effort server revocation', () => {
  const logout = adapter.slice(adapter.indexOf('const signOut ='), adapter.indexOf('useEffect(() => {\n    const refresh'));
  assert.ok(logout.indexOf('localStorage.removeItem("howdiSessionToken")') < logout.indexOf('api.logout(closingToken)'));
  assert.ok(logout.indexOf('setSession(null)') < logout.indexOf('api.logout(closingToken)'));
  assert.match(logout, /onNavigate\?\.\("login", \{ replace: true \}\)/);
});

test('legacy native application remains mounted as the handoff target and the legacy URL remains available', () => {
  assert.match(entry, /<App \/>/);
  assert.match(entry, /<HowdiDockV2 fixedPillars \/>/);
  assert.match(entry, /requestHowdiDestination\(destination\.toLowerCase\(\)\)/);
  assert.match(entry, /if \(founderScreen\) return <FounderAuthV3Adapter/);
});

test('ephemeral OTP links fail safely after reload instead of showing a tokenless verification form', () => {
  assert.match(adapter, /path === FOUNDER_ROUTES\.otp \? "login"/);
  assert.match(adapter, /\/auth\/verify/);
});

test('direct onboarding and Home routes render login immediately when no Customer session exists', () => {
  assert.match(adapter, /protectedRouteWithoutSession = SESSION_REQUIRED\.has\(initialScreen\) && !session\?\.token/);
  assert.match(adapter, /if \(protectedRouteWithoutSession\) onNavigate\?\.\("login", \{ replace: true \}\)/);
  assert.match(adapter, /initialScreen=\{protectedRouteWithoutSession \? "login" : initialScreen\}/);
});
