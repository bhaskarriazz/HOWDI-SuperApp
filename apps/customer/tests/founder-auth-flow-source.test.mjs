import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root = new URL('../src/', import.meta.url);
const jsx = readFileSync(new URL('v8/founder-flow/FounderOnboardingHome.jsx',root),'utf8');
const css = readFileSync(new URL('v8/founder-flow/FounderOnboardingHome.css',root),'utf8');
const desktop = readFileSync(new URL('v8/founder-flow/FounderDesktopHome.jsx',root),'utf8');
const shell = readFileSync(new URL('v8/founder-flow/FounderDesktopShell.jsx',root),'utf8');
const desktopCss = readFileSync(new URL('v8/founder-flow/founder-onboarding-home.css',root),'utf8');
const entry = readFileSync(new URL('main.jsx',root),'utf8');
test('all 8 screens are defined; no developer stepper reaches production route',()=>{
  for(const route of ['/start','/welcome','/auth/signup','/auth/login','/onboarding/pillars','/onboarding/companion','/onboarding/pass','/home'])assert.ok(jsx.includes(route),route);
  assert.doesNotMatch(jsx,/HOWDI Flow: 1\.|1\. Splash|8\. Home|nav-pill/);
});
test('HMR reuses the mounted React root instead of creating a duplicate root', () => {
  assert.match(entry, /const rootKey = '__howdiCustomerReactRoot__'/);
  assert.match(entry, /window\[rootKey\] \|\| \(window\[rootKey\] = createRoot\(/);
  assert.match(entry, /root\.render\(/);
});
test('exact eight utility items, in order, and only six global dock pillars',()=>{
  assert.match(jsx,/<FounderDesktopHome user=\{user\} theme=\{theme\}/);
  assert.match(shell,/const UTILITIES = Object\.freeze\(\[\["Search", "search", "search"\].*\["Profile", "profile", "user"\]\]\)/);
  assert.match(shell,/UTILITIES\.map\(\(\[label, area, icon\]\)/);
  assert.match(shell,/className="fhv-brand"/);
  assert.match(shell,/HowdiRibbonMark/);
  assert.match(shell,/HowdiIcon name=\{ICON\[label\]\}/);
  assert.match(shell,/aria-label="HOWDI Home"/);
  assert.match(shell,/className="fhv-theme"/);
  assert.match(shell,/PILLARS\.map\(\(label, index\)/);
  assert.match(shell,/index === 2 \? "spark"/);
  assert.match(shell,/className="fhv-dock" aria-label="HOWDI pillars"/);
  assert.doesNotMatch(shell,/Khammam|pilot/);
  assert.match(desktop,/FounderDesktopHeader/);
  assert.match(desktop,/FounderPillarDock/);
  assert.match(desktopCss,/\.fhv-dock\{position:fixed/);
  assert.doesNotMatch(desktopCss,/\.fhv-rail|left-sidebar|desktop-pillar-bar/);
});
test('cash wallet, verified badge, drug sales and cryptocurrency stay unavailable; pillar descriptions match HOWDI',()=>{
  assert.doesNotMatch(jsx,/Escrow Active|All Unlocked|IDENTITY VERIFIED|Crypto Wallet|\\bBitcoin\\b/);
  assert.match(jsx,/HPay payments disabled in beta/);
  assert.match(jsx,/One identity\. Many opportunities\./i);
  assert.match(jsx,/Move: \['Mobility, rides and transport', 'Parcel journeys and delivery'\]/);
  assert.doesNotMatch(jsx,/Women Special is unavailable|no pharmacy products|HOTS animated lessons for ages 2–14/);
});
test('account preferences use the authenticated server and fail closed while storage is unavailable',()=>{
  assert.match(jsx,/api\.getHomePreferences\(requestToken/);
  assert.match(jsx,/api\.saveHomePreferences\(requestToken, preferences\)/);
  assert.match(jsx,/preferencesOwner !== requestToken/);
  assert.match(jsx,/preferencesReadyForSession = Boolean\(signedIn && preferencesReady && preferencesOwner === token\)/);
  assert.match(jsx,/disabled=\{busy \|\| !preferencesReadyForSession\}/);
  assert.doesNotMatch(jsx,/continuing with local choices/);
  assert.doesNotMatch(jsx,/howdiOnboardingSelectedPillars/, 'selections are not carried in a global localStorage draft');
  assert.match(jsx,/Account preference storage is unavailable; choices are not saved/);
  assert.match(jsx,/Loading account preferences/);
  assert.doesNotMatch(jsx,/howdiFounderPrefsV3|synced:\s*false/);
});
test('logout clears the local account boundary before waiting on the server',()=>{
  const logout=jsx.slice(jsx.indexOf('const clearAccount ='),jsx.indexOf('const changeDigit ='));
  assert.ok(logout.indexOf("localStorage.removeItem('howdiSessionToken')") < logout.indexOf('await api.logout(closingToken)'));
  assert.ok(logout.indexOf("setUser(null); setToken('')") < logout.indexOf('await api.logout(closingToken)'));
});
test('new route is behind explicit activation flag and native App still reachable',()=>{
  assert.match(entry,/VITE_FOUNDER_AUTH_V3 === '1'/);
  assert.match(entry,/<FounderOnboardingHome onOpenNative=/);
  assert.match(entry,/<App \/>/);
  assert.match(entry,/try \{\s*hasSession = Boolean\(localStorage\.getItem\('howdiSessionToken'\)\)/);
  assert.match(entry,/catch \{ \/\* fail closed to the welcome flow \*\/ \}/);
});
