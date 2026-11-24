import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = new URL('../src/', import.meta.url);
const main = readFileSync(new URL('main.jsx', src), 'utf8');
const intro = readFileSync(new URL('components/HowdiLaunchIntro.jsx', src), 'utf8');

test('launch intro surrounds both the Auth V3 routes and native application route switch', () => {
  assert.match(main, /<HowdiLaunchIntro><FounderRouteSwitch\s*\/><\/HowdiLaunchIntro>/);
  assert.match(main, /if \(founderPath\) return <FounderOnboardingHome onOpenNative=\{openNative\} \/>/);
  assert.match(main, /hasSession \? FOUNDER_ROUTES\.home : seen \? FOUNDER_ROUTES\.login : FOUNDER_ROUTES\.splash/);
  assert.match(main, /<App \/>\s*<HowdiDockV2 fixedPillars \/>\s*<ConnectionBanner \/>/);
  assert.match(main, /window\.history\.pushState\(\{\}, '', `\/\?howdiTo=\$\{encodeURIComponent\(destination\)\}`\)/);
  assert.match(main, /requestHowdiDestination\(destination\.toLowerCase\(\)\)/);
});

test('first open, authenticated return, direct auth callbacks and manual replay keep distinct intro policies', () => {
  assert.match(intro, /export const INTRO_KEY = "howdiIntroSeen"/);
  assert.match(intro, /if \(new URLSearchParams\(window\.location\.search\)\.get\("intro"\) === "1"\) return false/);
  assert.match(intro, /if \(new URLSearchParams\(window\.location\.search\)\.get\("auth"\)\) return true/);
  assert.match(intro, /return window\.localStorage\.getItem\(INTRO_KEY\) === "1"/);
  assert.match(intro, /return true; \/\/ storage blocked: never trap the person behind an intro/);
});

test('Skip, Escape, playback completion, video failure and reduced motion all leave the intro safely', () => {
  assert.match(intro, /onClick=\{finish\}/);
  assert.match(intro, /if \(e\.key === "Escape"\) finish\(\)/);
  assert.match(intro, /onEnded=\{\(\) => finish\("natural"\)\}/);
  assert.match(intro, /onError=\{finish\}/);
  assert.match(intro, /const STALL_MS = 4000/);
  assert.ok(intro.includes('<img className="howdi-intro-still" src={introPoster} alt="HOWDI" />'));
  assert.ok(intro.includes('window.setTimeout(() => { if (reduce || !playing) finish(); }, reduce ? 1400 : STALL_MS)'));
  assert.match(intro, /if \(how === "natural" && !reduce\)/);
});
