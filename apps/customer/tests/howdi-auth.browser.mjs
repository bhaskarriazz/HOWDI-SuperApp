// HOWDI Auth (approved Auth visual 2026-10-07) — browser gate against the built customer app.
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/howdi-auth.browser.mjs
// Signed-out visitor. Mocks only the existing auth APIs: /api/auth/otp/request, /api/auth/otp/verify, /api/auth/login.
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.SV_SHOTS || "";
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { full_name: "Lakshmi Devi", public_username: "lakshmi" };
const CALLS = [];

async function open(width, { codeLength } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } }); const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, (route) => {
    const req = route.request(); const p = new URL(req.url()).pathname; const body = req.postData() || "";
    CALLS.push({ m: req.method(), p, body });
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(b) });
    if (p === "/api/auth/otp/request") return json(codeLength ? { status: "success", message: "Code sent.", code_length: codeLength, dev_otp: "4321".slice(0, codeLength) } : { status: "success", message: "If this mobile number has a HOWDI account, a 6-digit code was sent to it.", expires_in: 300, dev_otp: "654321" });
    if (p === "/api/auth/otp/verify") return json({ status: "success", user: USER, token: "t-otp" });
    if (p === "/api/auth/login") return /"password":"right"/.test(body) ? json({ status: "success", user: USER, token: "t-pw" }) : json({ status: "error", message: "Invalid credentials" }, 401);
    const authed = /Bearer t-|t-otp|t-pw/.test(JSON.stringify(req.headers()));
    if (p === "/api/profile/me") return authed ? json({ status: "success", user: USER, profile: USER }) : json({ status: "error" }, 401);
    return json({ status: "success", items: [], posts: [], products: [], sections: {}, stories: [], notifications: [] });
  });
  await page.goto(`${BASE}/`); await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000 });
  await page.locator("header .brand").first().click(); await page.locator("[data-howdi-home]").waitFor();
  return { ctx, page, errs };
}
const shot = (page, name, w) => SHOTS ? page.screenshot({ path: `${SHOTS}/auth-${name}-${w}.png` }) : null;
const LEGACY = /Made by hand|Made with heart|crochet-era|Georgia|Playfair/i;

for (const width of (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number)) {
  CALLS.length = 0;
  const { ctx, page, errs } = await open(width);
  // Guest Home is unchanged; the header's profile slot reads "Sign in" for guests and opens the Auth screen.
  ok(width, "guest HOWDI Home is the default landing (unchanged)", (await page.locator("[data-howdi-home]").count()) === 1);
  const signin = page.locator("header .howdi-global-account");
  ok(width, "header profile slot is the ‘Sign in’ trigger for guests (text pill; icon at phone width), not clipped", (await signin.getAttribute("aria-label")) === "Sign in" && (width <= 600 || await signin.evaluate((b) => { const t = b.querySelector(".howdi-global-signin"); return t.innerText.trim() === "Sign in" && t.scrollWidth <= t.clientWidth + 1 && b.scrollWidth <= b.clientWidth + 1; })));
  await signin.click(); const auth = page.locator("[data-howdi-auth]"); await auth.waitFor();
  const geo = await page.evaluate(() => { const h = document.querySelector("header.header").getBoundingClientRect(); const a = document.querySelector("[data-howdi-auth]").getBoundingClientRect(); const d = document.querySelector(".howdi-dock-v2");
    return { below: Math.abs(a.top - h.bottom) <= 2, dock: !!d && getComputedStyle(d).display !== "none", overflow: document.documentElement.scrollWidth > innerWidth + 1 }; });
  ok(width, "Auth screen is a dedicated screen under the locked header (header stays)", geo.below, JSON.stringify(geo));
  ok(width, "floating dock untouched", geo.dock);
  ok(width, "no horizontal overflow", !geo.overflow);
  const card = auth.locator(".hauth-card");
  ok(width, "card: identifier ‘Mobile / Email / Username’ + Continue", (await card.locator("input[placeholder='Mobile / Email / Username']").count()) === 1 && (await card.locator(".hauth-primary").innerText()).includes("Continue"));
  ok(width, "card: Google · Apple · Passkey alternatives and ‘Create an account’", (await card.locator(".hauth-alts button span").allInnerTexts()).map((t) => t.trim()).join("|") === "Google|Apple|Passkey" && (await card.locator(".hauth-secondary", { hasText: "Create an account" }).count()) === 1);
  {
    ok(width, "hero: ‘People. Opportunities. Skills. A kinder, brighter you.’ + search", /People\.\s*Opportunities\.\s*Skills\. A kinder,\s*brighter you\./.test(await auth.locator(".hauth-hero h1").innerText()) && (await auth.locator(".hauth-search input").isVisible()));
    ok(width, "eight ecosystem pillars: Shop · Works · Learn & Earn · Vendors · Move · HPay · Spark · Connect", (await auth.locator(".hauth-pillars b").allInnerTexts()).join("|") === "Shop|Works|Learn & Earn|Vendors|Move|HPay|Spark|Connect");
    ok(width, "Welcome back heading", (await card.locator("h2.hauth-welcome").innerText()).trim() === "Welcome back");
  }
  // Phone/tablet composition (approved tablet/phone frame, Founder 08 Oct): headline left of the collage, search full width,
  // pillars 4 × 2, then the Welcome back card with ‘New to HOWDI?’ beside ‘Create an account’.
  if (width < 700) {
    const ph = await page.evaluate(() => { const r = (s) => document.querySelector(`[data-howdi-auth] ${s}`).getBoundingClientRect(); const h = r(".hauth-hero h1"), c = r(".hauth-collage"), s = r(".hauth-search"), card = r(".hauth-card");
      const tops = [...document.querySelectorAll("[data-howdi-auth] .hauth-pillars > *")].map((e) => Math.round(e.getBoundingClientRect().top)); const hh = document.querySelector("[data-howdi-auth] .hauth-hero h1");
      return { side: h.right <= c.left + 1 && c.top < h.bottom, fits: hh.scrollWidth <= hh.clientWidth + 1, search: s.top >= Math.max(h.bottom, c.bottom) - 1, rows: [...new Set(tops)].length, cols: tops.filter((t) => t === tops[0]).length, card: card.top >= s.bottom }; });
    ok(width, "phone: approved composition — headline beside collage, search, pillars 4×2, then the card", ph.side && ph.fits && ph.search && ph.rows === 2 && ph.cols === 4 && ph.card, JSON.stringify(ph));
  }
  ok(width, "no legacy Auth artwork, copy or serif typography", !LEGACY.test(await auth.innerText()) && await page.evaluate(() => [...document.querySelectorAll("[data-howdi-auth] *")].every((e) => !/georgia|playfair|times|cursive/i.test(getComputedStyle(e).fontFamily))));
  await shot(page, "1-login", width);
  // Unconnected providers say so; nothing pretends to sign in.
  await card.locator(".hauth-alts button", { hasText: "Apple" }).click();
  ok(width, "Apple is honest: not connected yet", /isn’t connected yet/.test(await card.locator(".hauth-notice").innerText()));
  // 2 · number (country auto-suggested, editable)
  await card.locator("input[placeholder='Mobile / Email / Username']").fill("98765 43210"); await card.locator(".hauth-primary").click();
  await card.locator("h2", { hasText: "Enter your mobile number" }).waitFor();
  ok(width, "number step: country code selector (editable) + prefilled number", (await card.locator(".hauth-cc select").count()) === 1 && (await card.locator("input[autocomplete='tel-national']").inputValue()).replace(/\D/g, "") === "9876543210");
  await shot(page, "2-number", width);
  await card.locator(".hauth-primary").click(); await card.locator("h2", { hasText: "Send code via" }).waitFor();
  const ch = await card.locator(".hauth-channels button").allInnerTexts();
  ok(width, "compact WhatsApp (Recommended) / SMS selector", ch.length === 2 && /WhatsApp[\s\S]*Recommended/.test(ch[0]) && /SMS/.test(ch[1]) && (await card.locator(".hauth-channels button[aria-checked='true']").innerText()).includes("WhatsApp"));
  await shot(page, "3-method", width);
  await card.locator(".hauth-primary").click(); await card.locator(".hauth-otp").waitFor();
  ok(width, "code request sends phone + chosen channel (whatsapp)", CALLS.some((c) => c.p === "/api/auth/otp/request" && /"phone":"9876543210"/.test(c.body) && /"channel":"whatsapp"/.test(c.body)));
  const otp = card.locator(".hauth-otp input");
  ok(width, "OTP input supports OS/browser autofill (one-time-code, numeric)", (await otp.getAttribute("autocomplete")) === "one-time-code" && (await otp.getAttribute("inputmode")) === "numeric");
  ok(width, "code length follows the server (legacy backend: 6 boxes until it switches to 4)", (await card.locator(".hauth-otp-boxes i").count()) === 6 && /Enter the 6-digit code/.test(await card.locator("h2").innerText()));
  ok(width, "‘Try via SMS instead’ fallback offered for WhatsApp", (await card.locator(".hauth-link", { hasText: "Try via SMS instead" }).count()) === 1);
  await shot(page, "4-code", width);
  await otp.pressSequentially("654321", { delay: 20 }); // continuous typing, no per-box taps
  await card.locator("h2", { hasText: "Number verified!" }).waitFor({ timeout: 8000 });
  ok(width, "continuous typing auto-verifies → Number verified!", CALLS.some((c) => c.p === "/api/auth/otp/verify" && /"code":"654321"/.test(c.body)));
  await shot(page, "5-success", width);
  await card.locator(".hauth-primary", { hasText: "Continue" }).click();
  await card.locator("[data-hauth-optional='location']").waitFor();
  ok(width, "optional location step after verification (Allow location / Choose manually)", (await card.locator(".hauth-primary").innerText()).includes("Allow location") && (await card.locator(".hauth-secondary").innerText()).includes("Choose manually"));
  await shot(page, "6-location", width);
  await card.locator(".hauth-primary").click(); await card.locator("[data-hauth-optional='security']").waitFor();
  ok(width, "optional security setup: honest ‘Not available yet’ rows + Skip for now", (await card.locator(".hauth-security li em").allInnerTexts()).every((t) => t.includes("Not available yet")) && (await card.locator(".hauth-security li").count()) === 5);
  await shot(page, "7-security", width);
  await card.locator(".hauth-secondary", { hasText: "Skip for now" }).click(); await page.waitForTimeout(400);
  const done = { open: await page.locator("[data-howdi-auth]").count(), token: await page.evaluate(() => localStorage.getItem("howdiSessionToken")), onb: await page.locator(".howdi-onb-root").count() };
  ok(width, "Skip finishes: Auth screen closed, member signed in", done.open === 0 && done.token === "t-otp", JSON.stringify(done));
  ok(width, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();

  // 4-digit contract: when the server issues 4 digits the UI shows 4 boxes.
  { const { ctx: c2, page: p2 } = await open(width, { codeLength: 4 });
    await p2.locator("header .howdi-global-account").click(); const cd = p2.locator("[data-howdi-auth] .hauth-card");
    await cd.locator("input[placeholder='Mobile / Email / Username']").fill("9876543210"); await cd.locator(".hauth-primary").click();
    await cd.locator(".hauth-primary").click(); await cd.locator(".hauth-primary").click(); await cd.locator(".hauth-otp").waitFor();
    ok(width, "approved 4-digit code: 4 boxes when the server issues 4 digits", (await cd.locator(".hauth-otp-boxes i").count()) === 4 && /Enter the 4-digit code/.test(await cd.locator("h2").innerText()));
    if (width === 390 || width === 1440) await shot(p2, "4-code-4digit", width);
    await c2.close(); }
  // Email + password path.
  { const { ctx: c3, page: p3 } = await open(width);
    await p3.locator("header .howdi-global-account").click(); const cd = p3.locator("[data-howdi-auth] .hauth-card");
    await cd.locator("input[placeholder='Mobile / Email / Username']").fill("lakshmi@example.com"); await cd.locator(".hauth-primary").click();
    await cd.locator("h2", { hasText: "Enter your password" }).waitFor();
    await cd.locator("input[type='password']").fill("wrong"); await cd.locator(".hauth-primary").click(); await p3.waitForTimeout(300);
    ok(width, "wrong password shows the server message", /Invalid credentials/.test(await cd.locator(".hauth-notice").innerText()));
    await cd.locator("input[type='password']").fill("right"); await cd.locator(".hauth-primary").click(); await p3.waitForTimeout(1200);
    ok(width, "email + password signs in (identifier sent as email) and returns to the app", (await p3.locator("[data-howdi-auth]").count()) === 0 && CALLS.some((c) => c.p === "/api/auth/login" && /"email":"lakshmi@example.com"/.test(c.body)));
    await c3.close(); }
  // Create account opens the existing registration (name · mobile · password).
  { const { ctx: c4, page: p4 } = await open(width);
    await p4.locator("header .howdi-global-account").click(); const cd = p4.locator("[data-howdi-auth] .hauth-card");
    await cd.locator(".hauth-secondary", { hasText: "Create an account" }).click(); await cd.locator("h2", { hasText: "Create your account" }).waitFor();
    ok(width, "Create an account: name · mobile · password (existing registration API)", (await cd.locator("input[autocomplete='name']").count()) === 1 && (await cd.locator("input[autocomplete='new-password']").count()) === 1);
    if (width === 390 || width === 1440) await shot(p4, "signup", width);
    await p4.locator(".howdi-dock-v2 .howdi-dock-v2-item[data-destination='shop']").first().click(); await p4.waitForTimeout(500);
    ok(width, "navigating with the dock leaves the Auth screen", (await p4.locator("[data-howdi-auth]").count()) === 0);
    await c4.close(); }
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
