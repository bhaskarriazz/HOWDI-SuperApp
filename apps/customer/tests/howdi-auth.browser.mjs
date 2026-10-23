// HOWDI Auth — browser gate against the built customer app (Batch 0, 23 Oct 2026: re-targeted from the superseded 7 Oct layout
// to the approved Zen V2 journey, HowdiAuthV2.jsx + HowdiOnboardingV2.jsx; founder board 01–12).
//   npm run build && PLAYWRIGHT=/path/to/playwright/index.mjs node apps/customer/tests/howdi-auth.browser.mjs
// Signed-out visitor. Mocks only the existing auth APIs: /api/auth/otp/request, /api/auth/otp/verify, /api/auth/login, /api/auth/register.
import { fileURLToPath } from "node:url";
import { preview } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const SHOTS = process.env.SV_SHOTS || "";
const server = await preview({ root: fileURLToPath(new URL("..", import.meta.url)), preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const ok = (w, n, c, x = "") => results.push(`${c ? "PASS" : "FAIL"}  [${w}] ${n}${x ? `  — ${x}` : ""}`);
const USER = { id: 7, full_name: "Lakshmi Devi", public_username: "lakshmi" };
const CALLS = [];
const LEGACY = /Made by hand|Made with heart|neighbourhood journey|Choose Your Door|Georgia|Playfair/i;

async function open(width, { theme = "light", firstOpen = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme }); const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript((first) => { try { localStorage.setItem("howdiIntroSeen", "1"); if (!first) localStorage.setItem("howdiWelcomeSeen", "1"); } catch { /* ignore */ } }, firstOpen);
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, (route) => {
    const req = route.request(); const p = new URL(req.url()).pathname; const body = req.postData() || "";
    CALLS.push({ m: req.method(), p, body });
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(b) });
    if (p === "/api/auth/otp/request") return json({ status: "success", message: "If this mobile number has a HOWDI account, a 4-digit code is issued for it.", code_length: 4, expires_in: 180, delivery: "not_connected" });
    if (p === "/api/auth/otp/verify") return /"code":"4321"/.test(body) ? json({ status: "success", user: USER, token: "t-otp" }) : json({ status: "error", code: "OTP_INVALID", message: "That code didn't work. Check it, or request a new one." }, 401);
    if (p === "/api/auth/login") return /"password":"right"/.test(body) ? json({ status: "success", user: USER, token: "t-pw" }) : json({ status: "error", message: "Invalid email/phone or password" }, 401);
    if (p === "/api/auth/register") return json({ status: "success", user: { ...USER, id: 8, full_name: "New Person" }, token: "t-new" });
    const authed = /Bearer t-/.test(JSON.stringify(req.headers()));
    if (p === "/api/profile/me") return authed ? json({ status: "success", user: USER, profile: USER }) : json({ status: "error" }, 401);
    return json({ status: "success", items: [], posts: [], products: [], sections: {}, stories: [], notifications: [] });
  });
  await page.goto(`${BASE}/`); await page.locator(".howdi-dock-v2").waitFor({ timeout: 20000, state: "attached" });
  return { ctx, page, errs };
}
const shot = (page, name, w, t = "light") => SHOTS ? page.screenshot({ path: `${SHOTS}/auth-${name}-${w}-${t}.png` }) : null;
const visible = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0; }, sel);

for (const width of (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number)) for (const theme of ["light", "dark"]) {
  const tag = `${width}/${theme}`;
  CALLS.length = 0;
  // ---- first open: 02–04 welcome, Skip opens 05 Sign in
  { const { ctx, page } = await open(width, { theme, firstOpen: true });
    ok(tag, "first open shows the approved welcome screens (02)", await visible(page, "[data-howdi-welcome]"));
    await page.getByRole("button", { name: "Skip" }).click();
    ok(tag, "Skip opens 05 Sign in", await visible(page, "[data-howdi-auth][data-stage=login]"));
    await ctx.close(); }
  const { ctx, page, errs } = await open(width, { theme });
  // ---- returning guest: header 'Sign in' opens the full-screen Zen V2 auth
  const signin = page.locator("header .howdi-global-account");
  ok(tag, "header profile slot is the ‘Sign in’ trigger for guests", (await signin.getAttribute("aria-label")) === "Sign in");
  await signin.click(); const auth = page.locator("[data-howdi-auth]"); await auth.waitFor();
  const geo = await page.evaluate(() => { const a = document.querySelector("[data-howdi-auth]").getBoundingClientRect(); const d = document.querySelector(".howdi-dock-v2");
    return { full: a.top <= 0 && a.left <= 0 && a.right >= innerWidth - 1 && a.bottom >= innerHeight - 1, dock: !!d && getComputedStyle(d).display !== "none", overflow: document.documentElement.scrollWidth > innerWidth + 1 }; });
  ok(tag, "auth is full screen: no Home content behind it", geo.full, JSON.stringify(geo));
  ok(tag, "floating dock hidden during auth", !geo.dock);
  ok(tag, "no horizontal overflow", !geo.overflow);
  ok(tag, "05 ‘Welcome back’ with phone / email / @username + password + Log in", (await auth.locator("h1").innerText()).trim() === "Welcome back" && (await auth.locator("#hv2-id").count()) === 1 && (await auth.locator("#hv2-pw").count()) === 1 && (await auth.getByRole("button", { name: "Log in", exact: true }).count()) === 1);
  ok(tag, "laptop/desktop brand panel only at ≥1100 px", (await visible(page, ".hv2-brand")) === (width >= 1100));
  ok(tag, "no legacy auth artwork, copy or serif typography", !LEGACY.test(await auth.innerText()) && await page.evaluate(() => [...document.querySelectorAll("[data-howdi-auth] *")].every((e) => !/georgia|playfair|times|cursive/i.test(getComputedStyle(e).fontFamily))));
  await shot(page, "05-login", width, theme);
  // ---- email + password
  await auth.locator("#hv2-id").fill("lakshmi@example.com"); await auth.locator("#hv2-pw").fill("wrong"); await auth.getByRole("button", { name: "Log in", exact: true }).click(); await page.waitForTimeout(300);
  ok(tag, "wrong password shows the server message", /Invalid email\/phone or password/.test(await auth.locator(".hv2-note").innerText()));
  ok(tag, "identifier sent as email", CALLS.some((c) => c.p === "/api/auth/login" && /"email":"lakshmi@example.com"/.test(c.body)));
  // ---- @username sent as username
  await auth.locator("#hv2-id").fill("@lakshmi"); await auth.locator("#hv2-pw").fill("wrong"); await auth.getByRole("button", { name: "Log in", exact: true }).click(); await page.waitForTimeout(300);
  ok(tag, "@handle sent as username", CALLS.some((c) => c.p === "/api/auth/login" && /"username":"@lakshmi"/.test(c.body)));
  // ---- one-time code (07): 4 boxes from the server's code_length
  await auth.getByRole("button", { name: "Get a one-time code instead" }).click();
  await auth.locator("#hv2-op").fill("98765 43210"); await auth.getByRole("button", { name: "Send code" }).click();
  await auth.locator(".hv2-code .box").first().waitFor();
  ok(tag, "code request sends the 10-digit phone", CALLS.some((c) => c.p === "/api/auth/otp/request" && /"phone":"9876543210"/.test(c.body)));
  ok(tag, "approved 4-digit code: 4 boxes; first box supports one-time-code autofill", (await auth.locator(".hv2-code .box").count()) === 4 && (await auth.locator(".hv2-code .box").first().getAttribute("autocomplete")) === "one-time-code");
  ok(tag, "copy never claims a message was delivered", !/We sent/i.test(await auth.innerText()));
  await shot(page, "07-code", width, theme);
  await auth.locator(".hv2-code .box").first().fill("1111"); await auth.getByRole("button", { name: "Verify" }).click(); await page.waitForTimeout(300);
  ok(tag, "wrong code shows the generic server message", /didn't work/.test(await auth.locator(".hv2-note").innerText()));
  await auth.locator(".hv2-code .box").first().fill("4321"); await auth.getByRole("button", { name: "Verify" }).click(); await page.waitForTimeout(1200);
  const done = { open: await page.locator("[data-howdi-auth]").count(), token: await page.evaluate(() => localStorage.getItem("howdiSessionToken")) };
  ok(tag, "correct code signs in and closes auth", done.open === 0 && done.token === "t-otp", JSON.stringify(done));
  ok(tag, "dock returns after sign-in", await visible(page, ".howdi-dock-v2"));
  ok(tag, "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  await ctx.close();
  // ---- create account (06 → 08 → registration API)
  { const { ctx: c4, page: p4 } = await open(width, { theme });
    await p4.locator("header .howdi-global-account").click(); const a4 = p4.locator("[data-howdi-auth]");
    await a4.getByRole("button", { name: "Create an account" }).click();
    ok(tag, "06 choose: Google and WhatsApp labelled ‘Not connected yet’", (await a4.getByText("Not connected yet").count()) === 2);
    await a4.getByRole("button", { name: "Continue with Google" }).click();
    ok(tag, "Google is honest: not connected yet", /isn't connected yet/.test(await a4.locator(".hv2-note").innerText()));
    await a4.getByRole("button", { name: "Continue with phone number" }).click();
    await a4.locator("#hv2-nm").fill("New Person"); await a4.locator("#hv2-ph").fill("9123456780"); await a4.locator("#hv2-tc").check();
    await a4.getByRole("button", { name: "Continue", exact: true }).click();
    ok(tag, "08 set password step", (await a4.locator("h1").innerText()).trim() === "Set your password");
    await a4.locator("#hv2-p1").fill("Zen2Synthetic9"); await a4.locator("#hv2-p2").fill("Zen2Synthetic9");
    await a4.getByRole("button", { name: "Create account" }).click(); await p4.waitForTimeout(2500);
    ok(tag, "registration API called with name, phone and password", CALLS.some((c) => c.p === "/api/auth/register" && /9123456780/.test(c.body) && /Zen2Synthetic9/.test(c.body)));
    ok(tag, "new account continues to 09 Choose your handle", await visible(p4, "[data-howdi-onboarding=handle]"));
    await c4.close(); }
}
await browser.close(); await server.close();
const failed = results.filter((r) => r.startsWith("FAIL")).length;
console.log(results.join("\n")); console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
