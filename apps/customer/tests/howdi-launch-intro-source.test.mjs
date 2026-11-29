import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = new URL('../src/', import.meta.url);
const main = readFileSync(new URL('main.jsx', src), 'utf8');
const intro = readFileSync(new URL('components/HowdiLaunchIntro.jsx', src), 'utf8');
const desktopShell = readFileSync(new URL('v8/founder-flow/FounderDesktopShell.jsx', src), 'utf8');

test('Founder Auth V3 is the root experience and native routes keep the existing six-pillar application', () => {
  assert.match(main, /founderDefault = import\.meta\.env\.VITE_FOUNDER_AUTH_V3 === '1' \|\| import\.meta\.env\.VITE_FOUNDER_AUTH_V3 !== '0'/);
  assert.match(main, /if \(founderPath\) return <FounderOnboardingHome/);
  assert.match(main, /<FounderRouteSwitch\s*\/>/);
  assert.doesNotMatch(main, /<HowdiLaunchIntro/);
  assert.match(main, /<main className="howdi-founder-pillar-host">\s*<App \/>\s*<\/main>/);
  assert.match(main, /<FounderPillarDock[\s\S]*?active=\{activePillar\}/);
  assert.match(desktopShell, /PILLARS = Object\.freeze\(\["Connect", "Shop", "Spark", "Move", "Work", "Learn"\]\)/);
  assert.equal(desktopShell.match(/"Spark"/g)?.length > 0, true, 'Spark remains in the canonical dock slot');
  assert.match(main, /const nextUrl = query \? `\/\?howdiTo=\$\{encodeURIComponent\(rawDest\)\}&q=\$\{encodeURIComponent\(query\)\}` : `\/\?howdiTo=\$\{encodeURIComponent\(rawDest\)\}`/);
  assert.match(main, /window\.history\.pushState\(\{\}, '', nextUrl\)/);
  assert.match(main, /requestHowdiDestination\(rawDest\)/);
});

test('the retired launch-intro wrapper is transparent and cannot delay the current route', () => {
  assert.match(intro, /Retired launch intro/);
  assert.match(intro, /export const INTRO_KEY = "howdiIntroSeen"/);
  assert.match(intro, /export function introAlreadySeen\(\) \{\s*return true;\s*\}/);
  assert.match(intro, /return children \|\| null/);
  assert.doesNotMatch(intro, /onEnded=|onError=|onClick=\{finish\}/);
});

test('fresh and returning users route through the approved Founder flow without an intro interstitial', () => {
  assert.match(main, /hasSession = Boolean\(localStorage\.getItem\('howdiSessionToken'\)\)/);
  assert.match(main, /seen = localStorage\.getItem\('howdiFounderWelcomeSeen'\) === '1'/);
  assert.match(main, /seen \? FOUNDER_ROUTES\.login : FOUNDER_ROUTES\.welcome/);
  assert.match(main, /\$\{FOUNDER_ROUTES\.login\}\?howdiTo=/);
  assert.doesNotMatch(main, /<HowdiLaunchIntro/);
});
