// Rendered Chromium regression gate for the Connect session-reset correction (ConnectHomeV2).
// Builds the harness with Vite, serves it, drives it with Playwright, and prints one PASS/FAIL line per assertion.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import http from "node:http";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, "..", "..", "..");
const out = mkdtempSync(join(tmpdir(), "connect-reset-"));
const pwPath = process.env.PLAYWRIGHT || "/home/claude/howdishop/node_modules/playwright/index.mjs";
const CHROME = process.env.CHROME || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";

await build({ root: here, configFile: false, logLevel: "warn", plugins: [react()], build: { outDir: out, emptyOutDir: true, minify: false } });

const server = http.createServer((req, res) => {
  const p = req.url.split("?")[0] === "/" ? "/index.html" : req.url.split("?")[0];
  const f = join(out, p);
  if (!existsSync(f)) { res.writeHead(404); res.end(); return; }
  const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }[extname(f)] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": type }); res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

const { chromium } = await import(pathToFileURL(pwPath).href);
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"} | ${name}${detail ? " | " + detail : ""}`); };

async function fresh(initialTok = null) {
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  if (initialTok) await page.addInitScript((t) => { window.__initialSession = t; }, initialTok);
  page.on("pageerror", (e) => check("no page errors", false, String(e.message).slice(0, 160)));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof window.__setSession === "function");
  return { browser, page };
}
const has = (page, text) => page.locator(`text=${text}`).first().isVisible().catch(() => false);
const waitFor = async (page, text, ms = 4000) => page.locator(`text=${text}`).first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
const waitGone = async (page, text, ms = 4000) => page.locator(`text=${text}`).first().waitFor({ state: "hidden", timeout: ms }).then(() => true, () => false);

const journeyOpen = (page, ms = 4000) => page.locator(".pv2-dark", { hasText: "Alice" }).first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
const journeyGone = (page, ms = 2000) => page.locator(".pv2-dark", { hasText: "Alice" }).first().waitFor({ state: "detached", timeout: ms }).then(() => true, () => false);
// Scenario 1: account A's open post disappears immediately on sign-out, and on switch to B.
{
  const { browser, page } = await fresh();
  await page.evaluate(() => window.__setSession("tok-a"));
  check("A: own feed loads", await waitFor(page, "ACCOUNT-A-POST"));
  await page.locator("text=ACCOUNT-A-POST").first().click();
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__setSession(null));
  check("sign-out removes open post of A", await waitGone(page, "ACCOUNT-A-POST", 2000));
  await browser.close();
}
{
  const { browser, page } = await fresh();
  await page.evaluate(() => window.__setSession("tok-a"));
  check("A: own feed loads (switch case)", await waitFor(page, "ACCOUNT-A-POST"));
  await page.locator("text=ACCOUNT-A-POST").first().click();
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__setSession("tok-b"));
  check("switch to B removes open post of A", await waitGone(page, "ACCOUNT-A-POST", 2000));
  check("B can load its own feed after switch", await waitFor(page, "ACCOUNT-B-POST"));
  await browser.close();
}
// Scenario 2: the Join-the-Vibe hub opened by A is removed by a switch to B.
{
  const { browser, page } = await fresh();
  await page.evaluate(() => window.__setSession("tok-a"));
  await waitFor(page, "ACCOUNT-A-POST");
  await page.locator("button.ch-story", { hasText: "Join the Vibe" }).first().click();
  const opened = await page.locator('[aria-label="Prompts"]').first().waitFor({ state: "visible", timeout: 4000 }).then(() => true, () => false);
  check("A opens the Join-the-Vibe hub (precondition)", opened);
  await page.evaluate(() => window.__setSession("tok-b"));
  check("hub overlay of A is removed by switch to B", await page.locator('[aria-label="Prompts"]').first().waitFor({ state: "detached", timeout: 3000 }).then(() => true, () => false));
  await browser.close();
}
// Scenario 3: Following reloads for B when the user stays on the Following tab across a switch.
{
  const { browser, page } = await fresh();
  await page.evaluate(() => window.__setSession("tok-a"));
  await waitFor(page, "ACCOUNT-A-POST");
  await page.locator("button", { hasText: /^Following$/ }).first().click().catch(() => {});
  check("A: Following loads", await waitFor(page, "FOLLOW-A-POST"));
  await page.evaluate(() => window.__setSession("tok-b"));
  check("B: Following reloads without leaving the tab", await waitFor(page, "FOLLOW-B-POST"));
  check("A's Following post is gone after switch", await waitGone(page, "FOLLOW-A-POST", 2000));
  await browser.close();
}
// Scenario 4: a refresh abandoned by a switch must not leave refresh permanently busy; B's refresh must really fetch.
{
  const { browser, page } = await fresh();
  await page.evaluate(() => { window.__holdFeed.tok = "tok-a"; window.__setSession("tok-a"); });
  await page.waitForTimeout(300);
  await page.locator("button", { hasText: /^For you$/ }).first().focus();
  await page.keyboard.press("r");
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.__holdFeed.tok = null; window.__setSession("tok-b"); });
  await waitFor(page, "ACCOUNT-B-POST");
  const before = await page.evaluate(() => window.__feedCalls["tok-b"] || 0);
  await page.locator("button", { hasText: /^For you$/ }).first().focus();
  await page.keyboard.press("r");
  await page.waitForTimeout(600);
  const after = await page.evaluate(() => window.__feedCalls["tok-b"] || 0);
  check("B's refresh after abandoned A refresh issues a new feed request", after > before, `feed calls for B: ${before} -> ${after}`);
  await browser.close();
}

// Gate A: account A's open Story/journey overlay is removed by sign-out and by switch; B never sees A's story.
{
  const { browser, page } = await fresh();
  await page.evaluate(() => window.__setSession("tok-a"));
  await waitFor(page, "ACCOUNT-A-POST");
  await page.locator("button.ch-story:has(span.l:text-is('You'))").first().click();
  check("A's Story overlay is open before the transition (precondition)", await journeyOpen(page, 4000));
  await page.evaluate(() => window.__setSession(null));
  check("sign-out removes A's Story overlay", await journeyGone(page, 2000));
  await browser.close();
}
{
  const { browser, page } = await fresh();
  await page.evaluate(() => window.__setSession("tok-a"));
  await waitFor(page, "ACCOUNT-A-POST");
  await page.locator("button.ch-story:has(span.l:text-is('You'))").first().click();
  check("A's Story overlay is open before switch (precondition)", await journeyOpen(page, 4000));
  await page.evaluate(() => window.__setSession("tok-b"));
  check("switch to B removes A's Story overlay", await journeyGone(page, 2000));
  check("B cannot see A's story ring", (await page.locator("button.ch-story:has(span.l:text-is('You'))").count()) === 0);
  await browser.close();
}
// Gate B: a session boundary change that lands before the host user object updates must not show A's account-scoped state to B.
{
  const { browser, page } = await fresh();
  await page.evaluate(() => window.__setSession("tok-a"));
  await waitFor(page, "ACCOUNT-A-POST");
  const mutedA = page.locator("button.ch-story:has(.in.soft)");
  check("A's muted list is shown in A's session (precondition)", await mutedA.first().waitFor({ state: "visible", timeout: 4000 }).then(() => true, () => false));
  await page.evaluate(() => window.__setSession("tok-b", "tok-a")); // boundary -> B, host user still A (lag)
  await page.waitForTimeout(800);
  check("lagging host user: B does not show A's muted list", (await mutedA.count()) === 0, `muted rings=${await mutedA.count()}`);
  await page.evaluate(() => window.__setSession("tok-b", "tok-b")); // host user catches up
  await page.waitForTimeout(800);
  check("after host user catches up, B still does not show A's muted list", (await mutedA.count()) === 0);
  await browser.close();
}

// P1-02 first-commit isolation. A MutationObserver records the overlay state of every committed DOM mutation batch.
// Frames are tagged with the phase set by the test just before a transition, so a stale overlay in the first commit of
// the new session is detected even if a later effect removes it. A zero-frame run is reported as FAIL, not a vacuous pass.
const FRAME_PROBE = `(() => {
  window.__frames = []; window.__phase = "pre";
  const snap = () => {
    const journey = [...document.querySelectorAll(".pv2-dark")].some((el) => /Alice|STORY-A/.test(el.textContent || ""));
    const post = [...document.querySelectorAll(".ch-in.post")].some((el) => /A-POST/.test(el.textContent || ""));
    const hub = !!document.querySelector('[aria-label="Prompts"]');
    const mutedRing = !!document.querySelector("button.ch-story .in.soft");
    const feedRow = [...document.querySelectorAll(".ch-card.ch-post")].some((el) => /A-POST/.test(el.textContent || ""));
    const ring = [...document.querySelectorAll("button.ch-story span.l")].some((el) => (el.textContent || "").trim() === "You");
    const txt = document.body.textContent || "";
    window.__frames.push({ phase: window.__phase, journey, post, hub, mutedRing, feedRow, ring, group: /GROUP-A/.test(txt), suggest: /SUGGEST-A/.test(txt), conv: /CONV-A/.test(txt), anyA: /ACCOUNT-A-POST|FOLLOW-A-POST/.test(txt), frames: window.__frames.length });
  };
  new MutationObserver(snap).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
})()`;
const phaseSwitch = async (page, phase, js) => page.evaluate(([ph, code]) => { window.__frames = []; window.__phase = ph; (0, eval)(code); }, [phase, js]);
const framesOf = (page, phase) => page.evaluate((ph) => window.__frames.filter((f) => f.phase === ph), phase);

// Scenario F1: A's open post overlay must not appear in any committed frame after a switch to B.
{
  const { browser, page } = await fresh();
  await page.evaluate(FRAME_PROBE);
  await page.evaluate(() => window.__setSession("tok-a"));
  await waitFor(page, "ACCOUNT-A-POST");
  await page.locator("text=ACCOUNT-A-POST").first().click();
  await page.waitForTimeout(300);
  check("F1 precondition: A's post overlay open", (await page.locator(".ch-in.post", { hasText: "ACCOUNT-A-POST" }).count()) > 0);
  await phaseSwitch(page, "switch", 'window.__setSession("tok-b")');
  await page.waitForTimeout(1000);
  const fr = await framesOf(page, "switch");
  check("F1 first-commit: A's post overlay absent from every committed frame after switch to B", fr.length > 0 && fr.every((f) => !f.post), `frames=${fr.length}, frames showing A's post=${fr.filter((f) => f.post).length}`);
  await browser.close();
}
// Scenario F2: A's Story (journey) overlay must not appear in any committed frame after a switch to B.
{
  const { browser, page } = await fresh();
  await page.evaluate(FRAME_PROBE);
  await page.evaluate(() => window.__setSession("tok-a"));
  await waitFor(page, "ACCOUNT-A-POST");
  await page.locator("button.ch-story:has(span.l:text-is('You'))").first().click();
  await page.waitForTimeout(300);
  check("F2 precondition: A's Story overlay open", await journeyOpen(page, 4000));
  await phaseSwitch(page, "switch", 'window.__setSession("tok-b")');
  await page.waitForTimeout(1000);
  const fr = await framesOf(page, "switch");
  check("F2 first-commit: A's Story overlay absent from every committed frame after switch to B", fr.length > 0 && fr.every((f) => !f.journey), `frames=${fr.length}, frames showing A's story=${fr.filter((f) => f.journey).length}`);
  await browser.close();
}
// Scenario F3: A's Join-the-Vibe hub must not appear in any committed frame after a switch to B.
{
  const { browser, page } = await fresh();
  await page.evaluate(FRAME_PROBE);
  await page.evaluate(() => window.__setSession("tok-a"));
  await waitFor(page, "ACCOUNT-A-POST");
  await page.locator("button.ch-story", { hasText: "Join the Vibe" }).first().click();
  await page.waitForTimeout(300);
  await phaseSwitch(page, "switch", 'window.__setSession("tok-b")');
  await page.waitForTimeout(1000);
  const fr = await framesOf(page, "switch");
  check("F3 first-commit: A's hub absent from every committed frame after switch to B", fr.length > 0 && fr.every((f) => !f.hub), `frames=${fr.length}, frames showing hub=${fr.filter((f) => f.hub).length}`);
  await browser.close();
}
// Scenario F4: logout then login. A's overlay must not reappear in any frame of the login, and no frame of the logout shows it.
{
  const { browser, page } = await fresh();
  await page.evaluate(FRAME_PROBE);
  await page.evaluate(() => window.__setSession("tok-a"));
  await waitFor(page, "ACCOUNT-A-POST");
  await page.locator("text=ACCOUNT-A-POST").first().click();
  await page.waitForTimeout(300);
  await phaseSwitch(page, "logout", 'window.__setSession(null)');
  await page.waitForTimeout(800);
  const out = await framesOf(page, "logout"); // read before the next phase resets the frame log
  await phaseSwitch(page, "login", 'window.__setSession("tok-a")');
  await page.waitForTimeout(1000);
  const inn = await framesOf(page, "login");
  check("F4 logout: A's post overlay absent from every committed frame", out.length > 0 && out.every((f) => !f.post), `frames=${out.length}`);
  check("F4 login: previous A overlay never reappears in the new session's frames", inn.length > 0 && inn.every((f) => !f.post), `frames=${inn.length}`);
  await browser.close();
}
// Scenario M1 (P2-01 first-frame): A's muted ring must not appear in any committed frame after a switch to B.
{
  const { browser, page } = await fresh();
  await page.evaluate(FRAME_PROBE);
  await page.evaluate(() => window.__setSession("tok-a"));
  await waitFor(page, "ACCOUNT-A-POST");
  await page.locator("button.ch-story:has(.in.soft)").first().waitFor({ state: "visible", timeout: 4000 }).catch(() => {});
  await phaseSwitch(page, "switch", 'window.__setSession("tok-b")');
  await page.waitForTimeout(1000);
  const fr = await framesOf(page, "switch");
  check("M1 first-commit: A's muted ring absent from every committed frame after switch to B", fr.length > 0 && fr.every((f) => !f.mutedRing), `frames=${fr.length}, frames showing A's muted ring=${fr.filter((f) => f.mutedRing).length}`);
  await browser.close();
}

// ---- R4 P1-01: feed rows, Story rings, groups, suggestions and conversations in the FIRST committed frame ----
const privateKinds = (fr) => ({ feed: fr.filter((f) => f.feedRow).length, ring: fr.filter((f) => f.ring).length, group: fr.filter((f) => f.group).length, suggest: fr.filter((f) => f.suggest).length, conv: fr.filter((f) => f.conv).length, anyA: fr.filter((f) => f.anyA).length });
const none = (k) => Object.values(k).every((n) => n === 0);
// Mounted already signed in as A (as in the real app), so side data (groups, conversations) loads on mount.
const loadedA = async (page) => { await page.evaluate(FRAME_PROBE); await waitFor(page, "ACCOUNT-A-POST"); await page.waitForTimeout(700); };
// R4-1: A's private data is present before the switch (precondition), then absent from every committed frame after A -> B.
{
  const { browser, page } = await fresh("tok-a"); await loadedA(page);
  const pre = await page.evaluate(() => ({ feed: [...document.querySelectorAll(".ch-card.ch-post")].some((el) => /A-POST/.test(el.textContent)), group: /GROUP-A/.test(document.body.textContent), conv: /CONV-A/.test(document.body.textContent), ring: [...document.querySelectorAll("button.ch-story span.l")].some((e) => e.textContent.trim() === "You") }));
  check("R4-1 precondition: A's feed row, group, conversation and Story ring are rendered", pre.feed && pre.group && pre.conv && pre.ring, JSON.stringify(pre));
  await phaseSwitch(page, "switch", 'window.__setSession("tok-b")'); await page.waitForTimeout(1200);
  const fr = await framesOf(page, "switch"); const k = privateKinds(fr);
  check("R4-1 first-commit: no previous-account feed rows, Story rings, groups, suggestions or conversations after A -> B", fr.length > 0 && none(k), `frames=${fr.length} leaks=${JSON.stringify(k)}`);
  check("R4-1 B's own feed, group and conversation appear after the switch", (await waitFor(page, "ACCOUNT-B-POST")) && (await page.waitForFunction(() => /GROUP-B/.test(document.body.textContent) && /CONV-B/.test(document.body.textContent), null, { timeout: 4000 }).then(() => true, () => false)));
  check("R4-3 stale posts cannot be opened: no A post row exists to click after the switch", (await page.locator(".ch-card.ch-post", { hasText: "A-POST" }).count()) === 0);
  await browser.close();
}
// R4-2: logout, then login as ANOTHER account.
{
  const { browser, page } = await fresh("tok-a"); await loadedA(page);
  await phaseSwitch(page, "logout", 'window.__setSession(null)'); await page.waitForTimeout(800);
  const out = await framesOf(page, "logout"); const ko = privateKinds(out);
  await phaseSwitch(page, "login-b", 'window.__setSession("tok-b")'); await page.waitForTimeout(1200);
  const inn = await framesOf(page, "login-b"); const ki = privateKinds(inn);
  check("R4-2 logout: no previous-account private data in any committed frame", out.length > 0 && none(ko), `frames=${out.length} leaks=${JSON.stringify(ko)}`);
  check("R4-2 login as another account: no previous-account private data in any committed frame", inn.length > 0 && none(ki), `frames=${inn.length} leaks=${JSON.stringify(ki)}`);
  await browser.close();
}
// R4-4: rapid switching A -> B -> A (fresh boundary) -> B. After the final switch to B no A row of ANY A session may appear.
{
  const { browser, page } = await fresh("tok-a"); await loadedA(page);
  await page.evaluate(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); window.__setSession("tok-b"); await w(40); window.__setSession("tok-a2"); await w(40); window.__frames = []; window.__phase = "final"; window.__setSession("tok-b"); });
  await page.waitForTimeout(1200);
  const fr = await framesOf(page, "final"); const k = privateKinds(fr);
  check("R4-4 rapid switching: no A data (either A boundary) in any committed frame after the final switch to B", fr.length > 0 && none(k), `frames=${fr.length} leaks=${JSON.stringify(k)}`);
  await browser.close();
}
// R4-5: B's feed is still loading (held) after A -> B: the loading state must show nothing from A.
{
  const { browser, page } = await fresh("tok-a"); await loadedA(page);
  await page.evaluate(() => { window.__holdFeed.tok = "tok-b"; });
  await phaseSwitch(page, "loading", 'window.__setSession("tok-b")'); await page.waitForTimeout(1200);
  const fr = await framesOf(page, "loading"); const k = privateKinds(fr);
  const stillLoadingNoA = await page.evaluate(() => !/ACCOUNT-A-POST|FOLLOW-A-POST|GROUP-A|CONV-A/.test(document.body.textContent) && !/ACCOUNT-B-POST/.test(document.body.textContent));
  check("R4-5 loading state: no previous-account data while B's feed is pending", fr.length > 0 && none(k) && stillLoadingNoA, `frames=${fr.length} leaks=${JSON.stringify(k)}`);
  await browser.close();
}

server.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`SUMMARY ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
