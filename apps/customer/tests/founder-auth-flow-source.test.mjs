import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root = new URL('../src/', import.meta.url);
const jsx = readFileSync(new URL('v8/founder-flow/FounderOnboardingHome.jsx',root),'utf8');
const css = readFileSync(new URL('v8/founder-flow/FounderOnboardingHome.css',root),'utf8');
const entry = readFileSync(new URL('main.jsx',root),'utf8');
test('all 8 screens are defined; no developer stepper reaches production route',()=>{
  for(const route of ['/start','/welcome','/auth/signup','/auth/login','/onboarding/pillars','/onboarding/companion','/onboarding/pass','/home'])assert.ok(jsx.includes(route),route);
  assert.doesNotMatch(jsx,/HOWDI Flow: 1\.|1\. Splash|8\. Home|nav-pill/);
});
test('exact eight utility items, in order, and only six global dock pillars',()=>{
  const header=jsx.slice(jsx.indexOf('<header className="hfv-top-utilities"'),jsx.indexOf('</header>',jsx.indexOf('<header className="hfv-top-utilities"')));
  const expected=['hfv-brand','title="Search"','title="Ask HOWDI"','title="Pilot location: Khammam"','title="Notifications"','title="Cart"','title="HPay — financial operations disabled"','title="Profile"'];
  let previous=-1;
  for(const text of expected){const at=header.indexOf(text);assert.ok(at>previous,text);previous=at;}
  assert.match(jsx,/\{PILLARS\.map\(x => <button key=\{x\} type="button" className=\{`hfv-dock-item/);
  assert.match(css,/\.hfv-dock\{position:fixed/);
  assert.doesNotMatch(css,/\.hfv-rail|left-sidebar|desktop-pillar-bar/);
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
