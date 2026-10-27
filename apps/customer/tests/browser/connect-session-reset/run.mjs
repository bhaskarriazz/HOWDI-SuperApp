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

async function fresh() {
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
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
    window.__frames.push({ phase: window.__phase, journey, post, hub, mutedRing, frames: window.__frames.length });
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

server.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`SUMMARY ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
