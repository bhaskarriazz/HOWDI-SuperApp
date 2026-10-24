// Kisan Home (K01) live profile read and honest states, in a real browser.
// Launch with a stored Kisan session. The app's restore reads /api/kisan/profile first; K01 then reads it itself.
// The route lets the first read (restore) through and applies the scenario to the second (K01's own read).
// H1 normal: language and area from the person's own profile; no sample figures.
// H2 slow: shared slow message, then content. H3 server error: shared message, no raw text, Try again recovers.
// H4 offline during the read: shared offline message, then automatic repeat when back online (no button).
// Env: OUT_DIR, KISAN_TOKEN, KISAN_USER (JSON), EXPECT_LANG (e.g. Tamil), EXPECT_AREA (e.g. Warangal).
const { chromium } = require('playwright-core');
const path = require('path'); const fs = require('fs');
const OUT = process.env.OUT_DIR || '.';
const TOK = process.env.KISAN_TOKEN; const USER = process.env.KISAN_USER;
const LANG = process.env.EXPECT_LANG || ''; const AREA = process.env.EXPECT_AREA || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; const rec = (n, ok, note = '') => { results.push({ name: n, ok: !!ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${n}${note ? ' | ' + note : ''}`); };
const has = (p, t, to = 35000) => p.waitForFunction((x) => document.body && document.body.innerText.includes(x), t, { timeout: to }).then(() => true).catch(() => false);
const leaks = async (p) => /Failed to fetch|TypeError|NetworkError|undefined|\[object/i.test(await p.locator('body').innerText().catch(() => ''));

(async () => {
  if (!TOK || !USER) throw new Error('KISAN_TOKEN and KISAN_USER are required');
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
  const pageErrors = [];
  const launch = async (mode) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(([t, u]) => { try { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('howdiSessionToken', t); localStorage.setItem('howdiUser', u); sessionStorage.setItem('seeded', '1'); } } catch {} }, [TOK, USER]);
    const p = await ctx.newPage(); p.setDefaultTimeout(35000); p.on('pageerror', (e) => pageErrors.push(e.message));
    const st = { n: 0, mode };
    await p.route('**/api/kisan/profile', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      st.n += 1;
      if (st.n < 2 || st.mode === 'ok') return route.continue();
      const m = st.mode; // stays in force until the test switches it off (dev StrictMode mounts effects twice)
      if (m === 'slow') { await sleep(4500); return route.continue(); }
      if (m === 'e500') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ status: 'error', message: 'x' }) });
      if (m === 'offline') { await ctx.setOffline(true); return route.abort('internetdisconnected'); }
      return route.continue();
    });
    await p.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
    return { ctx, p, st };
  };

  // H1 normal
  { const { ctx, p } = await launch('ok');
    rec('H1 Kisan Home opens (Namaskaram)', await has(p, 'Namaskaram', 60000));
    rec('H1 voice uses the profile language', LANG ? await has(p, `Speak in ${LANG}`) : true, LANG);
    rec('H1 area from the profile is shown', AREA ? await has(p, AREA) : true, AREA);
    const text = await p.locator('body').innerText();
    rec('H1 no sample figures on Kisan Home', !/₹7,150|₹2,203|Cotton — boll stage|sample mandi/i.test(text));
    rec('H1 unavailable services say so', /Live prices aren't available/.test(text) && /No crop calendar yet/.test(text));
    await p.screenshot({ path: path.join(OUT, 'kisan-home-live-profile.png') }).catch(() => {});
    await ctx.close(); }
  // H2 slow
  { const { ctx, p, st } = await launch('slow');
    rec('H2 slow read shows the shared slow message', await has(p, 'Taking a little longer', 60000));
    st.mode = 'ok';
    rec('H2 slow read then shows the profile language', LANG ? await has(p, `Speak in ${LANG}`) : true);
    await ctx.close(); }
  // H3 server error + Try again
  { const { ctx, p, st } = await launch('e500');
    rec('H3 server error shows the shared message', await has(p, 'Something went wrong on our side', 60000));
    rec('H3 no raw error text', !(await leaks(p)));
    const tryBtn = p.getByRole('button', { name: 'Try again' }).locator('visible=true').first();
    const ok = await tryBtn.waitFor({ state: 'visible', timeout: 20000 }).then(() => true).catch(() => false);
    rec('H3 Try again is offered', ok);
    st.mode = 'ok';
    if (ok) await tryBtn.click();
    rec('H3 Try again shows the profile language', LANG ? await has(p, `Speak in ${LANG}`) : true);
    await ctx.close(); }
  // H4 offline during the read, then back online
  { const { ctx, p, st } = await launch('offline');
    rec('H4 offline read shows the shared offline message', await has(p, "You're offline", 60000));
    st.mode = 'ok';
    await ctx.setOffline(false);
    rec('H4 back online: the read repeats without a button press', LANG ? await has(p, `Speak in ${LANG}`) : true);
    await ctx.close(); }

  rec('no page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
  fs.writeFileSync(path.join(OUT, 'kisan-home-states.json'), JSON.stringify({ results, pageErrors }, null, 2));
  await b.close();
  console.log(`SUMMARY ${results.filter((r) => r.ok).length} pass, ${results.filter((r) => !r.ok).length} fail | pageErrors=${pageErrors.length}`);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
