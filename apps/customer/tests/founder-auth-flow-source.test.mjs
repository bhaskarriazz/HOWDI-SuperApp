import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root = new URL('../src/', import.meta.url);
const jsx = readFileSync(new URL('v8/founder-flow/FounderOnboardingHome.jsx',root),'utf8');
const css = readFileSync(new URL('v8/founder-flow/FounderOnboardingHome.css',root),'utf8');
const desktop = readFileSync(new URL('v8/founder-flow/FounderDesktopHome.jsx',root),'utf8');
const desktopCss = readFileSync(new URL('v8/founder-flow/founder-onboarding-home.css',root),'utf8');
const entry = readFileSync(new URL('main.jsx',root),'utf8');
test('all 8 screens are defined; no developer stepper reaches production route',()=>{
  for(const route of ['/start','/welcome','/auth/signup','/auth/login','/onboarding/pillars','/onboarding/companion','/onboarding/pass','/home'])assert.ok(jsx.includes(route),route);
  assert.doesNotMatch(jsx,/HOWDI Flow: 1\.|1\. Splash|8\. Home|nav-pill/);
});
test('exact eight utility items, in order, and only six global dock pillars',()=>{
  assert.match(jsx,/<FounderDesktopHome user=\{user\} theme=\{theme\}/);
  assert.match(desktop,/const UTILITIES = Object\.freeze\(\[\["Search".*\["Profile", "profile", "●"\]\]\)/);
  assert.match(desktop,/UTILITIES\.map\(\(\[label, area, icon\]\)/);
  assert.match(desktop,/className="fhv-brand"[^>]*aria-label="HOWDI Home"/);
  assert.match(desktop,/className="fhv-theme"/);
  assert.match(desktop,/PILLARS\.map\(\(label, index\)/);
  assert.match(desktop,/index === 2 \? "spark"/);
  assert.match(desktop,/className="fhv-dock" aria-label="HOWDI pillars"/);
  assert.match(desktopCss,/\.fhv-dock\{position:fixed/);
  assert.doesNotMatch(desktopCss,/\.fhv-rail|left-sidebar|desktop-pillar-bar/);
});
test('cash wallet, verified badge, drug sales and cryptocurrency are not mocked active',()=>{
  assert.doesNotMatch(jsx,/Escrow Active|All Unlocked|IDENTITY VERIFIED|Crypto Wallet|\\bBitcoin\\b/);
  assert.match(jsx,/HPay payments disabled in beta/);
  assert.match(jsx,/Women Special is unavailable until the backend can verify eligible female drivers; no fallback is offered/);
  assert.match(jsx,/no pharmacy products/);
  assert.match(jsx,/HOTS animated lessons for ages 2–14/);
});
test('account preferences use the authenticated server and fail closed while storage is unavailable',()=>{
  assert.match(jsx,/api\.getHomePreferences\(requestToken/);
  assert.match(jsx,/api\.saveHomePreferences\(token/);
  assert.match(jsx,/preferencesOwner !== token/);
  assert.match(jsx,/Account preference storage is loading or unavailable/);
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
