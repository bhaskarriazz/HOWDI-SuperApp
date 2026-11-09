// Q-012B customer journey fixtures (full app, default Zen V2 route). Fixture browser: the backend at localhost:5000 is a stateful
// in-memory mock. NOT authenticated HTTP or PostgreSQL evidence: it proves what the client sends and shows, not server behaviour.
//   PLAYWRIGHT=/abs/path/playwright/index.mjs node apps/customer/tests/q012b-regression/run-journeys.mjs
// Optional: WIDTHS=390,1280 (default)  ONLY=J1,J5 (journey groups)  UI=card|authv2 (default: detected from the build)
//           DIST=<prebuilt dist> skips the build. It may be the build of ANOTHER checkout (for example the beta candidate): the
//           journeys then measure that build. A result for one build says nothing about another build.
// The same journeys run against either sign-in the app can be built with:
//   card    single-card sign-in (HowdiAuthScreen, 7 Oct). Create account has no code step. First run = interests.
//   authv2  Auth & Onboarding V2 (HowdiAuthV2 + HowdiOnboardingV2, founder board 23 Oct). Create account -> four-digit code ->
//           password -> handle -> role -> area -> interests.
// Journeys: J1 guest -> sign up -> original screen · J1b sign up -> sign out -> four-digit code sign-in -> original screen ·
// J2 four-digit code sign-in -> original screen · J3 My HOWDI account, space and sessions · J4 sign-in failure, expired session,
// logout, account switch · J5 bearer token on every authenticated request · J6 pending return destination and account data never
// pass from one account to the next · J7 dock (six pillars) · J8 a session that ends while the app is open · J9 Account recovery
// (G16) never offers a second sign-in · J10 Zen Shop bag between accounts · J11 persona: My roles and turning a role on ·
// J12 guest bag -> Checkout -> sign-in -> back on the bag · J13 first-run choices (role, area) between accounts (authv2 only).
import { build, preview } from "vite";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ACCOUNT_CACHE_KEYS, ACCOUNT_CACHE_PREFIXES } from "../../src/howdiAccountCache.js";
const root = fileURLToPath(new URL("../..", import.meta.url));
if (!process.env.PLAYWRIGHT) { console.error("set PLAYWRIGHT to playwright's index.mjs"); process.exit(2); }
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT).href);
let outDir = process.env.DIST;
if (!outDir) { outDir = fs.mkdtempSync(path.join(os.tmpdir(), "q012b-journeys-")); await build({ root, logLevel: "error", build: { outDir, emptyOutDir: true } }); }
const server = await preview({ root, logLevel: "error", build: { outDir }, preview: { host: "127.0.0.1", port: 0 } });
const BASE = server.resolvedUrls.local[0].replace(/\/$/, "");
const WIDTHS = (process.env.WIDTHS || "390,1280").split(",").map(Number);
const ONLY = (process.env.ONLY || "").split(",").filter(Boolean);
// Which sign-in the build contains (the Auth V2 root class is only in builds that mount HowdiAuthV2).
const bundle = (() => { try { const d = path.join(outDir, "assets"); return fs.readdirSync(d).filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(path.join(d, f), "utf8")).join("\n"); } catch { return ""; } })();
const UI = process.env.UI || (bundle.includes("hv2-root") ? "authv2" : "card");
const V2 = UI === "authv2";
console.log(`BUILD: ${outDir} | sign-in: ${V2 ? "authv2 (Auth & Onboarding V2)" : "card (single-card sign-in)"} | widths: ${WIDTHS.join(",")}${ONLY.length ? ` | only: ${ONLY.join(",")}` : ""}`);
const results = []; const failedBy = {};
const ok = (w, group, name, cond, extra = "") => { results.push(!!cond); if (!cond) failedBy[group] = (failedBy[group] || 0) + 1; console.log(`${cond ? "PASS" : "FAIL"} | ${w} | ${group} | ${name}${extra ? " | " + String(extra).slice(0, 260) : ""}`); };
const info = (w, group, text) => console.log(`INFO | ${w} | ${group} | ${text}`);
// A defect that is recorded and waiting for a release of a protected file. It is printed as KNOWN (or FIXED once corrected) and does
// not change the exit code, so the suite still fails on any NEW failure. Remove the entry from KNOWN when the fix lands.
const KNOWN = {
  "Q012B-D2": "pending destination survives when sign-in is abandoned by navigating away (App.jsx authReturnRef; protected file)",
  "Q012B-D3": "delivery-address cache howdiAddresses_<handle> and the device-wide Zen Shop bag survive sign-out (fixed by 404b5b9, Q-005 D1, held)",
};
const knownSeen = [];
const known = (w, group, name, cond, id) => { knownSeen.push({ id, fixed: !!cond }); console.log(`${cond ? "FIXED" : "KNOWN"} | ${w} | ${group} | ${name} | ${id}: ${KNOWN[id]}`); };
const DOCK = ["Open Connect", "Open Shop", "Open Spark", "Open Move", "Open Work", "Open Learn"];
const AUTH_ENDPOINT = /^\/api\/auth\/(login|register|otp\/request|otp\/verify|signup\/(start|verify|complete|resend|status))$/;
const SESSIONS_PATH = V2 ? "/api/auth/sessions/me" : "/api/security/sessions/me"; // the endpoint each lineage's G20 reads
const ADR1_GUEST = /Sign in to (manage|see) your addresses/;
const ONBOARDING_KEYS = ["howdiOnboardingStep", "howdiOnboardingArea", "howdiOnboardingRole", "howdiOnboardingRoles"];

// ---- stateful fixture backend ---------------------------------------------------------------------------------------------------
function fixture() {
  const S = { tokens: new Map(), revoked: new Set(), log: [], n: 0, expect: null, violations: [], phones: new Map(), signups: new Map(), otpLength: 4 };
  const mk = (token, user, extra = {}) => { const a = { token, user, addresses: [], sessions: [], ...extra }; S.tokens.set(token, a); if (user.phone) S.phones.set(user.phone, a); return a; };
  const device = (id, name, type) => ({ id, ref: id, device_name: name, device_type: type, browser_name: "Chrome", is_current: true, current: true, is_active: true, last_seen_at: new Date().toISOString() });
  S.A = mk("t-A", { full_name: "Asha Rao", name: "Asha Rao", email: "a@example.com", phone: "9000000011", public_username: "asha_a", role: "customer" },
    { addresses: [{ id: 11, label: "Home", full_name: "Asha Rao", phone: "9000000011", address_line1: "11 Alpha Street", city: "Mysuru", state: "Karnataka", pincode: "570001", country: "India", is_default: true }],
      sessions: [device("sa", "Asha Pixel", "mobile")],
      roles: [{ code: "CREATOR", status: "ACTIVE" }, { code: "VENDOR", status: "PENDING" }] });
  S.B = mk("t-B", { full_name: "Bilal Khan", name: "Bilal Khan", email: "b@example.com", phone: "9000000022", public_username: "bilal_b", role: "customer" },
    { addresses: [{ id: 22, label: "Work", full_name: "Bilal Khan", phone: "9000000022", address_line1: "22 Bravo Road", city: "Kochi", state: "Kerala", pincode: "682001", country: "India", is_default: true }],
      sessions: [device("sb", "Bilal ThinkPad", "desktop")] });
  // A new account has no public handle yet and no internal id (the server never sends one to the client).
  const newAccount = (name, phone, email = null) => mk(`t-N${++S.n}`, { full_name: name, name, email, phone, public_username: null, role: "customer" });
  S.handle = (route) => {
    const req = route.request(); const url = new URL(req.url()); const p = url.pathname; const m = req.method();
    let body = {}; try { body = JSON.parse(req.postData() || "{}"); } catch { /* not JSON */ }
    const bearer = (/^Bearer (.+)$/.exec(req.headers().authorization || "") || [])[1] || "";
    S.log.push({ m, p, bearer, body, at: Date.now() });
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(b) });
    if (m === "OPTIONS") return route.fulfill({ status: 204 });
    // -- sign-in and account creation (never authenticated)
    if (p === "/api/auth/register") { // card lineage: one request, no code step
      const phone = String(body.phone || "");
      if (S.phones.has(phone)) return json({ status: "error", message: "An account with this mobile number already exists." }, 409);
      const a = newAccount(body.full_name, phone, body.email); return json({ status: "success", user: a.user, token: a.token });
    }
    if (p === "/api/auth/signup/start") { // authv2 lineage: phone -> four-digit code -> password -> account
      const phone = String(body.phone || "");
      if (S.phones.has(phone)) return json({ status: "error", message: "This mobile number already has a HOWDI account. Log in instead." }, 409);
      const token = `su-${S.signups.size + 1}`; S.signups.set(token, { phone, verified: false });
      return json({ status: "success", signup_token: token, code_length: S.otpLength, resend_after_seconds: 60 });
    }
    if (p === "/api/auth/signup/verify") {
      const su = S.signups.get(String(body.signup_token || ""));
      if (!su || String(body.code) !== "4321".slice(0, S.otpLength)) return json({ status: "error", message: "That code is not correct. Check it and try again." }, 400);
      su.verified = true; return json({ status: "success" });
    }
    if (p === "/api/auth/signup/complete") {
      const su = S.signups.get(String(body.signup_token || ""));
      if (!su || !su.verified) return json({ status: "error", message: "Verify your phone number first." }, 400);
      S.signups.delete(String(body.signup_token)); const a = newAccount(body.name, su.phone); return json({ status: "success", user: a.user, token: a.token });
    }
    if (p === "/api/auth/signup/status") { const su = S.signups.get(req.headers()["x-signup-token"] || ""); return su ? json({ status: "success", stage: su.verified ? "verified" : "code_sent" }) : json({ status: "error" }, 404); }
    if (p === "/api/auth/signup/resend") return json({ status: "success", resend_after_seconds: 60 });
    if (p === "/api/auth/login") {
      const handle = String(body.username || "").replace(/^@/, "");
      const a = [...S.tokens.values()].find((x) => (body.email && x.user.email === body.email) || (handle && x.user.public_username === handle) || (body.phone && x.user.phone === String(body.phone)));
      if (!a || body.password !== "right") return json({ status: "error", message: "Invalid email/phone or password" }, 401);
      S.revoked.delete(a.token); return json({ status: "success", user: a.user, token: a.token });
    }
    if (p === "/api/auth/otp/request") return json({ status: "success", message: `If this mobile number has a HOWDI account, a ${S.otpLength}-digit code has been sent.`, code_length: S.otpLength });
    if (p === "/api/auth/otp/verify") {
      const a = S.phones.get(String(body.phone || ""));
      if (!a || String(body.code) !== "4321".slice(0, S.otpLength)) return json({ status: "error", message: "That code is not correct. Check it and try again." }, 401);
      S.revoked.delete(a.token); return json({ status: "success", user: a.user, token: a.token });
    }
    const acct = bearer && !S.revoked.has(bearer) ? S.tokens.get(bearer) : null;
    // J5: every request that carries a bearer must carry the token of the account that is signed in at that moment.
    if (bearer && S.expect !== null && bearer !== S.expect) S.violations.push(`${m} ${p} sent ${bearer}, expected ${S.expect || "no token"}`);
    if (p === "/api/auth/logout") { if (bearer) S.revoked.add(bearer); return json({ status: "success" }); }
    if (S.refuse && p === S.refuse) return json({ status: "error", message: "Not allowed" }, 401); // one refused endpoint; the session itself stays valid
    if (p === "/api/health") return json({ status: "success" });
    // Zen Shop catalogue (public) and price check. One product so a bag line can be added through the real SH01 -> SH03 -> Add to bag path.
    const PRODUCT = { id: 501, name: "Asha crochet tote", price: { current: 499 }, variants: [], images: [], availability: { state: "in_stock" }, creator: { display_name: "Meena Makes", public_username: "meena_m" } };
    if (p === "/api/shop/catalogue/products") return json({ status: "success", products: [PRODUCT] });
    if (p === "/api/shop/catalogue/products/501") return json({ status: "success", product: PRODUCT });
    if (p === "/api/shop/cart/validate") return json({ status: "success", lines: (body.items || []).map(() => ({ status: "ok", unitPrice: 499 })) });
    // First-run (authv2): handle availability is a public lookup (404 = free); the handle and persona writes need the session.
    { const h = /^\/api\/connect\/public-profile\/username\/([^/]+)$/.exec(p);
      if (h && m === "GET") return [...S.tokens.values()].some((x) => x.user.public_username === decodeURIComponent(h[1])) ? json({ status: "success" }) : json({ status: "error", message: "Not found" }, 404); }
    if (p === "/api/connect/social-profile" && m === "PATCH") { if (!acct) return json({ status: "error", message: "Sign in required" }, 401); acct.user.public_username = String(body.publicUsername || ""); return json({ status: "success" }); }
    if (p === "/api/onboarding/persona" && m === "PUT") { if (!acct) return json({ status: "error", message: "Sign in required" }, 401); acct.persona = body.persona; return json({ status: "success", persona: body.persona }); }
    if (p === "/api/profile/me") return acct ? json({ status: "success", user: acct.user, profile: acct.user }) : json({ status: "error", message: "Session expired" }, 401);
    if (p === "/api/addresses/me") return acct ? json({ status: "success", addresses: acct.addresses }) : json({ status: "error", message: "Sign in required" }, 401);
    if (p === "/api/security/sessions/me" || p === "/api/auth/sessions/me") return acct ? json({ status: "success", sessions: acct.sessions }) : json({ status: "error", message: "Sign in required" }, 401);
    if (p === "/api/my-howdi/roles") return acct ? json({ status: "success", roles: acct.roles || [] }) : json({ status: "error", message: "Sign in required" }, 401);
    { const r = /^\/api\/my-howdi\/roles\/([A-Z]+)\/activate$/.exec(p);
      if (r && m === "POST") { if (!acct) return json({ status: "error", message: "Sign in required" }, 401);
        acct.roles = [...(acct.roles || []).filter((x) => x.code !== r[1]), { code: r[1], status: "ACTIVE" }]; return json({ status: "success", message: "Creator is on." }); } }
    if (bearer && !acct) return json({ status: "error", message: "Session expired" }, 401);
    return json({ status: "success", items: [], addresses: [], sessions: [], posts: [], products: [], sections: {}, stories: [], notifications: [], events: [], orders: [] });
  };
  S.authed = (since = 0) => S.log.filter((c) => c.at >= since && c.bearer);
  S.calls = (p, since = 0) => S.log.filter((c) => c.p === p && c.at >= since);
  return S;
}

// ---- page helpers (the same on both lineages) --------------------------------------------------------------------------------------
async function open(browser, width, S, hash = "") {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "en-IN" }); const page = await ctx.newPage(); const errs = [];
  // A returning visitor on this device: the launch animation and the first-open welcome slides were already seen.
  await ctx.addInitScript(() => { try { localStorage.setItem("howdiIntroSeen", "1"); localStorage.setItem("howdiWelcomeSeen", "1"); } catch { /* storage blocked */ } });
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route(/fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.route(/^http:\/\/localhost:5000\//, S.handle);
  await page.goto(`${BASE}/${hash}`); await appReady(page); await page.waitForTimeout(700);
  return { ctx, page, errs };
}
// The dock is in the page on both lineages; the full-screen Auth V2 covers it, so "attached" (not "visible") is the ready signal.
const appReady = (page) => page.locator(".howdi-dock-v2").first().waitFor({ state: "attached", timeout: 30000 });
const authRoot = (page) => page.locator(V2 ? ".hv2-root" : "[data-howdi-auth] .hauth-card");
const authText = (page) => authRoot(page).innerText().catch(() => "");
const authOpen = (page) => page.locator("[data-howdi-auth]").count().then((n) => n > 0);
const zen = (page, id, ms = 8000) => page.locator(`[data-testid="${id}"]`).first().waitFor({ state: "attached", timeout: ms }).then(() => true, () => false);
const zenIds = (page) => page.evaluate(() => [...document.querySelectorAll("[data-testid]")].map((e) => e.dataset.testid).filter((t) => /^[A-Z]{1,4}\d{0,3}$/.test(t)));
const bodyText = (page) => page.evaluate(() => document.body.innerText);
const stored = (page) => page.evaluate(() => ({ token: localStorage.getItem("howdiSessionToken"), user: localStorage.getItem("howdiUser") }));
const SIGNED_OUT = JSON.stringify({ token: null, user: null });
const dock = async (page, label) => { await page.keyboard.press("Escape"); await page.locator(`.howdi-dock-v2 [aria-label='${label}']`).first().click({ force: true }); await page.waitForTimeout(900); };
const zenSignIn = async (page) => { const b = page.locator(".zk button", { hasText: /^Sign in$/ }).first(); await b.scrollIntoViewIfNeeded(); await b.click(); await authRoot(page).waitFor({ timeout: 8000 }); };
const headerAccount = (page) => page.locator("header .howdi-global-account").click();
const hash = async (page, h) => { await page.evaluate((x) => { window.location.hash = x; }, h); await page.waitForTimeout(900); };
const want = (g) => !ONLY.length || ONLY.includes(g);
// A tap that opens a screen. A tap landing while the screen it is on is still settling is swallowed, which is a real thing a finger
// also meets, so the journey taps again once and only then calls it a failure. Returns whether the screen opened.
const tapTo = async (page, locator, screenId) => {
  for (let i = 0; i < 2; i++) {
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await locator.click({ timeout: 10000 }).catch(() => {});
    if (await zen(page, screenId, 10000)) return true;
  }
  return false;
};
const bagLabel = (page) => page.locator(".zs-bagbtn").first().getAttribute("aria-label").then(String);
// Device storage that belongs to one account: the account cache keys and prefixes (howdiAccountCache.js), the cache owner, the session
// itself, any key that names the account (handle or phone), the delivery-address cache and the Zen Shop bag.
// Keys holding an empty value ("", [], {}, null) are skipped: the guest page re-creates some lists empty on start-up.
const leftovers = (page, needles) => page.evaluate(({ keys, prefixes, needles }) => Object.keys(localStorage).filter((k) =>
  !["", "[]", "{}", "null"].includes(String(localStorage.getItem(k)).trim()) &&
  (keys.includes(k) || prefixes.some((p) => k.startsWith(p)) || ["howdiCacheOwner", "howdiSessionToken", "howdiUser"].includes(k) || k.startsWith("howdi.zen.shop.bag.") || k.startsWith("howdiAddresses_") || needles.some((n) => k.toLowerCase().includes(n)))),
  { keys: ACCOUNT_CACHE_KEYS, prefixes: ACCOUNT_CACHE_PREFIXES, needles: [].concat(needles).filter(Boolean).map((n) => String(n).toLowerCase()) });
// Leftovers covered by the recorded defect Q012B-D3 (address cache and bag) versus anything else (a NEW failure).
const d3Key = (k) => k.startsWith("howdiAddresses_") || k.startsWith("howdi.zen.shop.bag.");
// withD3 = false where the journey never wrote an address or a bag line (a clean result there would prove nothing about Q012B-D3).
async function storageChecks(w, group, page, needles, who, { withD3 = true } = {}) {
  const left = await leftovers(page, needles); const d3 = left.filter(d3Key); const other = left.filter((k) => !d3Key(k));
  ok(w, group, `no account-scoped storage of ${who} remains (account caches, cache owner, session, ${who}'s handle)`, other.length === 0, other.join(","));
  if (withD3) known(w, group, `${who}'s delivery-address cache and bag are removed from the device`, d3.length === 0, "Q012B-D3");
}
const owner = (page) => page.evaluate(() => localStorage.getItem("howdiCacheOwner"));

// ---- sign-in adapter: one set of journeys, either sign-in ---------------------------------------------------------------------------
async function passwordSignIn(page, id, password = "right") {
  const r = authRoot(page); await r.waitFor({ timeout: 8000 });
  if (V2) {
    if (!(await r.locator("#hv2-id").count())) await r.getByRole("button", { name: "Log in", exact: true }).first().click(); // opened on the create-account side
    await r.locator("#hv2-id").fill(id); await r.locator("#hv2-pw").fill(password); await r.locator("button[type='submit']").click();
  } else {
    await r.locator("input[placeholder='Mobile / Email / Username']").fill(id); await r.locator(".hauth-primary").click();
    await r.locator("h2", { hasText: "Enter your password" }).waitFor({ timeout: 8000 });
    await r.locator("input[type='password']").fill(password); await r.locator(".hauth-primary").click();
  }
  await page.waitForTimeout(1500);
}
async function retryPassword(page, password) {
  const r = authRoot(page);
  if (V2) { await r.locator("#hv2-pw").fill(password); await r.locator("button[type='submit']").click(); }
  else { await r.locator("input[type='password']").fill(password); await r.locator(".hauth-primary").click(); }
  await page.waitForTimeout(1500);
}
// Creates an account through the build's own sign-up, up to the request that creates it. `weak` is tried first when given.
async function signUp(page, S, { name, phone, password = "Secret12pass", weak = null }) {
  const r = authRoot(page); await r.waitFor({ timeout: 8000 }); const out = { weakRefused: null, boxes: null };
  if (V2) {
    if (await r.locator("#hv2-id").count()) await r.getByRole("button", { name: "Create an account" }).click();   // Log in -> Welcome
    await r.getByRole("button", { name: "Continue with phone number" }).click();                                    // Welcome -> Create your account
    await r.locator("#hv2-nm").fill(name); await r.locator("#hv2-ph").fill(phone); await r.locator("#hv2-tc").check();
    await r.getByRole("button", { name: "Continue", exact: true }).click();                                         // signup/start -> Enter the code
    const box = r.locator(".hv2-code .box"); await box.first().waitFor({ timeout: 8000 }); out.boxes = await box.count();
    await box.first().fill("4321".slice(0, out.boxes)); await r.getByRole("button", { name: "Verify" }).click();    // signup/verify -> Set your password
    await r.locator("#hv2-p1").waitFor({ timeout: 8000 });
    if (weak) {
      await r.locator("#hv2-p1").fill(weak); await r.locator("#hv2-p2").fill(weak); await r.getByRole("button", { name: "Create account" }).click(); await page.waitForTimeout(400);
      out.weakRefused = S.calls("/api/auth/signup/complete").length === 0 && /at least 8 characters/.test(await authText(page));
    }
    await r.locator("#hv2-p1").fill(password); await r.locator("#hv2-p2").fill(password);
    await r.getByRole("button", { name: "Create account" }).click();                                                 // signup/complete
  } else {
    await r.locator(".hauth-secondary", { hasText: "Create an account" }).click(); await r.locator("h2", { hasText: "Create your account" }).waitFor();
    await r.locator("input[autocomplete='name']").fill(name); await r.locator("input[autocomplete='tel-national']").fill(phone);
    if (weak) {
      await r.locator("input[autocomplete='new-password']").fill(weak); await r.locator(".hauth-primary").click(); await page.waitForTimeout(400);
      out.weakRefused = S.calls("/api/auth/register").length === 0 && /at least 6/.test(await authText(page));
    }
    await r.locator("input[autocomplete='new-password']").fill(password); await r.locator(".hauth-primary").click();   // register
  }
  return out;
}
// What the sign-up sent to the server, checked against the lineage's own contract. No sign-up request may carry a bearer token.
function signUpRequests(S, { name, phone }) {
  const sent = S.log.filter((c) => /^\/api\/auth\/(register|signup\/(start|verify|complete))$/.test(c.p));
  const seq = sent.map((c) => c.p.replace("/api/auth/", "")).join(" > ");
  const noBearer = sent.every((c) => !c.bearer);
  if (V2) {
    const [st, vf, cp] = ["start", "verify", "complete"].map((x) => sent.filter((c) => c.p.endsWith(`/signup/${x}`)));
    const good = seq === "signup/start > signup/verify > signup/complete" && st[0].body.phone === phone && vf[0].body.code === "4321" && vf[0].body.signup_token === cp[0].body.signup_token && cp[0].body.name === name && !!cp[0].body.password;
    return { good: good && noBearer, seq };
  }
  const reg = sent[0]?.body || {};
  return { good: seq === "register" && reg.full_name === name && reg.phone === phone && !!reg.password && noBearer, seq };
}
// First-run steps after a new account. Returns the steps shown, in order. onStep(name) runs when a step is on screen, before it is used.
async function onboard(page, { handle, role = "Personal", area = "", onStep = null } = {}) {
  const seen = []; const at = async (n) => { seen.push(n); if (onStep) await onStep(n); };
  if (V2) {
    const step = (n) => page.locator(`[data-howdi-onboarding='${n}']`);
    await step("handle").waitFor({ timeout: 10000 }); await at("handle");
    await page.locator("#onb-h").fill(handle); await page.getByText(`@${handle} is available`).waitFor({ timeout: 6000 });
    await step("handle").getByRole("button", { name: "Continue" }).click();
    await step("role").waitFor({ timeout: 8000 }); await at("role");
    await step("role").getByRole("radio", { name: role, exact: true }).click(); await step("role").getByRole("button", { name: "Continue" }).click();
    await step("area").waitFor({ timeout: 8000 }); await at("area");
    if (area) await page.locator("#onb-area").fill(area);
    await step("area").getByRole("button", { name: "Finish and continue" }).click();
  }
  await page.locator(".howdi-onb-root").waitFor({ timeout: 10000 }); await at("interests");
  await page.locator(".howdi-onb-root button", { hasText: /^Skip$/ }).click(); await page.waitForTimeout(1200);
  return seen;
}
const FIRST_RUN = V2 ? "handle > role > area > interests" : "interests";
// One-time code sign-in for an existing account. beforeRight() runs after the wrong attempt and before the right code is entered.
async function codeSignIn(page, phone, { wrongFirst = false, beforeRight = null } = {}) {
  const r = authRoot(page); await r.waitFor({ timeout: 8000 }); const out = { boxes: 0, heading: "", wrongShown: null, tokenAfterWrong: undefined, digitsKept: null };
  if (V2) {
    await r.getByRole("button", { name: "Get a one-time code instead" }).click();
    await r.locator("#hv2-op").fill(phone); await r.getByRole("button", { name: "Send code" }).click();
    const box = r.locator(".hv2-code .box"); await box.first().waitFor({ timeout: 8000 });
    out.boxes = await box.count(); out.heading = await r.locator(".hv2-sub").first().innerText();
    if (wrongFirst) {
      await box.first().fill("00000000"); out.digitsKept = (await box.evaluateAll((els) => els.map((e) => e.value).join(""))).length;
      await r.getByRole("button", { name: "Verify" }).click(); await page.waitForTimeout(900);
      out.wrongShown = /not correct/.test(await authText(page)); out.tokenAfterWrong = (await stored(page)).token;
    }
    if (beforeRight) await beforeRight();
    await box.first().fill("4321"); await r.getByRole("button", { name: "Verify" }).click(); await page.waitForTimeout(1500);
  } else {
    await r.locator("input[placeholder='Mobile / Email / Username']").fill(phone); await r.locator(".hauth-primary").click();
    await r.locator("h2", { hasText: "Enter your mobile number" }).waitFor(); await r.locator(".hauth-primary").click();
    await r.locator("h2", { hasText: "Send code via" }).waitFor(); await r.locator(".hauth-primary").click(); await r.locator(".hauth-otp").waitFor();
    out.boxes = await r.locator(".hauth-otp-boxes i").count(); out.heading = await r.locator("h2").innerText();
    const otp = r.locator(".hauth-otp input");
    if (wrongFirst) {
      await otp.pressSequentially("0000", { delay: 20 }); await page.waitForTimeout(900);
      out.wrongShown = /not correct/.test(await authText(page)); out.tokenAfterWrong = (await stored(page)).token;
      await otp.pressSequentially("0000", { delay: 20 }); out.digitsKept = (await otp.inputValue()).replace(/\D/g, "").length; await otp.fill("");
    }
    if (beforeRight) await beforeRight();
    await otp.pressSequentially("4321", { delay: 20 });
    await r.locator("h2", { hasText: "Number verified!" }).waitFor({ timeout: 8000 }).catch(() => {});
    await r.locator(".hauth-primary", { hasText: "Continue" }).click().catch(() => {});
    // Optional steps (location, security) appear once per device; both can be skipped.
    for (let i = 0; i < 3 && await authOpen(page); i++) {
      if (await r.locator("[data-hauth-optional='security']").count()) await r.locator(".hauth-secondary", { hasText: "Skip for now" }).click();
      else if (await r.locator("[data-hauth-optional='location']").count()) await r.locator(".hauth-primary").click();
      await page.waitForTimeout(600);
    }
  }
  return out;
}
// Sign out from My HOWDI (G06) through the build's own confirmation. Both lineages revoke the session and reload onto sign-in.
async function signOut(page) {
  await headerAccount(page); await zen(page, "G06");
  if (V2) {
    const row = page.locator('[data-testid="G06"] button', { hasText: "Sign out of this device" }).first(); await row.scrollIntoViewIfNeeded(); await row.click(); await page.waitForTimeout(400);
    await Promise.all([page.waitForNavigation({ timeout: 15000 }), page.getByRole("button", { name: "Sign out", exact: true }).last().click()]);
  } else {
    const so = page.getByRole("button", { name: /^Sign out/ }).first(); await so.scrollIntoViewIfNeeded(); await so.click(); await page.waitForTimeout(400);
    const dlg = page.getByRole("dialog", { name: "Log out of HOWDI" });
    await Promise.all([page.waitForNavigation({ timeout: 15000 }), dlg.getByRole("button", { name: /Log out|Sign out/ }).last().click()]);
  }
  await appReady(page); await page.waitForTimeout(900);
}
// Leaves the sign-in screen without signing in. Returns how. "navigating away": the first step has no close control at this width
// (card lineage, desktop), so the person leaves through the dock; the caller does that navigation.
async function abandonSignIn(page) {
  if (V2) { await authRoot(page).locator(".hv2-back").first().click(); await page.waitForTimeout(500); return "back button"; }
  const closeBtn = authRoot(page).locator(".hauth-back").first();
  if (await closeBtn.isVisible()) { await closeBtn.click(); await page.waitForTimeout(500); return "close button"; }
  return "navigating away";
}
const openSignIn = async (page) => { if (!(await authOpen(page))) await headerAccount(page); await authRoot(page).waitFor({ timeout: 8000 }); };

const browser = await chromium.launch({ args: ["--no-sandbox"] });
for (const w of WIDTHS) {
  // ---- J7 dock + J1 guest -> sign up -> original screen ------------------------------------------------------------------------
  if (want("J1")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    const labels = await page.evaluate(() => [...document.querySelectorAll(".howdi-dock-v2 button, .howdi-dock-v2 a")].map((b) => (b.getAttribute("aria-label") || "").trim()).filter(Boolean));
    ok(w, "J7", "dock has exactly the six frozen pillars in order (Connect, Shop, Spark, Move, Work, Learn)", JSON.stringify(labels) === JSON.stringify(DOCK), JSON.stringify(labels));
    ok(w, "J1", "a guest sends no bearer token while browsing", S.authed().length === 0, S.authed().map((c) => c.p).join(","));
    await dock(page, "Open Work"); ok(w, "J1", "guest opens Work (W01) from the dock", await zen(page, "W01"));
    await zenSignIn(page);
    ok(w, "J1", "Sign in on W01 opens the sign-in screen", await authOpen(page));
    S.expect = "t-N1"; const t0 = Date.now();
    const su = await signUp(page, S, { name: "Nila New", phone: "9000000033", weak: V2 ? "short1" : "12345" });
    ok(w, "J1", "a weak password is refused on the device and no account-creation request is sent", su.weakRefused === true);
    if (V2) ok(w, "J1", "create account verifies the phone with a four-digit code (4 boxes from the server's code length)", su.boxes === 4, `boxes=${su.boxes}`);
    const steps = (await onboard(page, { handle: "nila_new" })).join(" > ");
    const rq = signUpRequests(S, { name: "Nila New", phone: "9000000033" });
    ok(w, "J1", `sign-up sends the lineage's requests once, in order, with no bearer token (${V2 ? "start > verify > complete" : "register"})`, rq.good, rq.seq);
    ok(w, "J1", "the new session token is stored after sign-up", (await stored(page)).token === "t-N1");
    ok(w, "J1", `a new account goes through the first-run steps (${FIRST_RUN})`, steps === FIRST_RUN, steps);
    ok(w, "J1", "after sign-up and the first-run steps the person is back on the screen they started from (W01)", !(await authOpen(page)) && (await zenIds(page)).includes("W01"), JSON.stringify(await zenIds(page)));
    ok(w, "J1", "the screen no longer asks a signed-in member to sign in", (await page.locator(".zk button", { hasText: /^Sign in$/ }).count()) === 0);
    const sent = S.authed(t0);
    ok(w, "J5", "after sign-up every authenticated request carries the new account's bearer token", sent.length > 0 && sent.every((c) => c.bearer === "t-N1") && S.violations.length === 0, `${sent.length} requests; ${S.violations.slice(0, 2).join("; ")}`);
    ok(w, "J1", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J2 guest -> four-digit code sign-in -> original screen ---------------------------------------------------------------------
  if (want("J2")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    await dock(page, "Open Learn"); ok(w, "J2", "guest opens Learn (L01) from the dock", await zen(page, "L01"));
    await zenSignIn(page); let t0 = 0;
    const cs = await codeSignIn(page, "9000000011", { wrongFirst: true, beforeRight: () => { S.expect = "t-A"; t0 = Date.now(); } });
    const rq = S.calls("/api/auth/otp/request")[0];
    ok(w, "J2", "the code request sends the mobile number and channel, with no bearer token", !!rq && rq.body.phone === "9000000011" && !!rq.body.channel && !rq.bearer, JSON.stringify(rq?.body || {}));
    ok(w, "J2", "four boxes and a four-digit prompt when the server issues four digits", cs.boxes === 4 && /Enter the 4-digit code/.test(cs.heading), `boxes=${cs.boxes}; ${cs.heading.slice(0, 60)}`);
    ok(w, "J2", "a wrong code shows the server's message and does not sign in", cs.wrongShown === true && cs.tokenAfterWrong === null);
    ok(w, "J2", "the code field keeps at most four digits", cs.digitsKept !== null && cs.digitsKept <= 4, `kept=${cs.digitsKept}`);
    const vf = S.calls("/api/auth/otp/verify");
    ok(w, "J2", "the correct four-digit code verifies (two verify calls: wrong, then right)", vf.length === 2 && vf[1].body.code === "4321" && vf[1].body.phone === "9000000011", JSON.stringify(vf.map((x) => x.body)));
    ok(w, "J2", "the session token of the verified account is stored", (await stored(page)).token === "t-A");
    ok(w, "J2", "after the code sign-in the person is back on the screen they started from (L01)", !(await authOpen(page)) && (await zenIds(page)).includes("L01"), JSON.stringify(await zenIds(page)));
    const sent = S.authed(t0);
    ok(w, "J5", "after code sign-in every authenticated request carries that account's bearer token", sent.length > 0 && sent.every((x) => x.bearer === "t-A") && S.violations.length === 0, `${sent.length} requests; ${S.violations.slice(0, 2).join("; ")}`);
    ok(w, "J2", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J3 My HOWDI: account, personal space, sessions, addresses --------------------------------------------------------------------
  if (want("J3")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    await headerAccount(page); S.expect = "t-A"; const t0 = Date.now(); await passwordSignIn(page, "a@example.com");
    ok(w, "J3", "password sign-in as A closes the sign-in screen", !(await authOpen(page)));
    await headerAccount(page); ok(w, "J3", "the header account opens My HOWDI (G06) with A's name", (await zen(page, "G06")) && /Asha/.test(await bodyText(page)));
    const onG05 = await tapTo(page, page.locator('[data-testid="G06"] .zh-mh').first(), "G05");
    // The profile loads A's name after the screen opens, so the name is waited for rather than read the instant the screen appears.
    const nameOnG05 = onG05 && await page.locator('[data-testid="G05"]').first().getByText(/Asha/).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
    ok(w, "J3", "My HOWDI opens the profile (G05) for A", onG05 && nameOnG05, onG05 ? "" : "the profile screen did not open");
    await hash(page, "#zenmod=home&zen=G08");
    ok(w, "J3", "Personal vs organisation (G08) opens and shows the Personal space", (await zen(page, "G08")) && /Personal/.test(await bodyText(page)));
    await hash(page, "#zenmod=home&zen=G20"); await page.getByText("Asha Pixel").first().waitFor({ timeout: 6000 }).catch(() => {});
    ok(w, "J3", "Security & recovery (G20) lists A's signed-in device", (await zen(page, "G20")) && /Asha Pixel/.test(await bodyText(page)) && /This device/.test(await bodyText(page)));
    await hash(page, "#zenmod=home&zen=ADR1"); await page.getByText("11 Alpha Street").first().waitFor({ timeout: 6000 }).catch(() => {});
    ok(w, "J3", "Address book (ADR1) lists A's saved address", /11 Alpha Street/.test(await bodyText(page)));
    const sent = S.authed(t0); const need = ["/api/profile/me", SESSIONS_PATH, "/api/addresses/me"];
    ok(w, "J5", "profile, sessions and addresses are each requested with A's bearer token", need.every((p) => sent.some((x) => x.p === p && x.bearer === "t-A")), need.filter((p) => !sent.some((x) => x.p === p && x.bearer === "t-A")).join(","));
    ok(w, "J5", "no authenticated request in the session carries any other token", sent.every((x) => x.bearer === "t-A") && S.violations.length === 0, S.violations.slice(0, 2).join("; "));
    ok(w, "J3", "no horizontal overflow on the account screens", !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
    ok(w, "J3", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J4 sign-in failure, logout, account switch, expired session ---------------------------------------------------------------
  if (want("J4")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    await headerAccount(page); await passwordSignIn(page, "a@example.com", "wrong");
    ok(w, "J4", "a wrong password shows the server's message and keeps the sign-in screen open", (await authOpen(page)) && /Invalid email\/phone or password/.test(await authText(page)));
    ok(w, "J4", "a failed sign-in stores no session and sends no bearer token", JSON.stringify(await stored(page)) === SIGNED_OUT && S.authed().length === 0);
    S.expect = "t-A"; await retryPassword(page, "right");
    ok(w, "J4", "the right password signs A in after the failure", (await stored(page)).token === "t-A" && !(await authOpen(page)));
    await hash(page, "#zenmod=home&zen=ADR1"); await page.getByText("11 Alpha Street").first().waitFor({ timeout: 6000 }).catch(() => {});
    ok(w, "J4", "A sees A's address before signing out", /11 Alpha Street/.test(await bodyText(page)));
    ok(w, "J4", "before logout the device's account caches belong to A (cache owner)", (await owner(page)) === "asha_a", String(await owner(page)));
    await hash(page, ""); await signOut(page); S.expect = "";
    const lo = S.calls("/api/auth/logout");
    ok(w, "J4", "logout revokes the session on the server with A's bearer token", lo.length === 1 && lo[0].bearer === "t-A" && S.revoked.has("t-A"));
    ok(w, "J4", "after logout the token and stored user are gone", JSON.stringify(await stored(page)) === SIGNED_OUT);
    await storageChecks(w, "J4", page, "asha_a", "A");
    ok(w, "J4", "after logout A's name and address are not on screen", !/Asha|Alpha Street/.test(await bodyText(page)));
    const tOut = Date.now(); await page.waitForTimeout(800);
    ok(w, "J5", "after logout no request carries A's token", S.authed(tOut).length === 0, S.authed(tOut).map((x) => x.p).join(","));
    // account switch A -> B
    await openSignIn(page);
    S.expect = "t-B"; const tB = Date.now(); await passwordSignIn(page, "b@example.com");
    await hash(page, "#zenmod=home&zen=ADR1"); await page.getByText("22 Bravo Road").first().waitFor({ timeout: 6000 }).catch(() => {});
    let t = await bodyText(page);
    ok(w, "J4", "account switch A -> B: B sees B's address and never A's", /22 Bravo Road/.test(t) && !/Alpha Street|Asha/.test(t));
    ok(w, "J5", "after the switch every authenticated request carries B's bearer token", S.authed(tB).length > 0 && S.authed(tB).every((x) => x.bearer === "t-B") && S.violations.length === 0, S.violations.slice(0, 2).join("; "));
    // expired session: the server revokes B's session; on the next load the app must sign B out and show nothing of B.
    S.revoked.add("t-B"); S.expect = null; await page.reload(); await appReady(page);
    await page.waitForFunction(() => localStorage.getItem("howdiSessionToken") === null, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(600); t = await bodyText(page);
    ok(w, "J4", "expired session: the token and stored user are removed", JSON.stringify(await stored(page)) === SIGNED_OUT);
    ok(w, "J4", "expired session: B's name and address are no longer shown", !/Bilal|Bravo Road/.test(t), t.match(/Bilal[^\n]*|22 Bravo Road/)?.[0] || "");
    ok(w, "J4", "expired session: the address book asks for sign-in", ADR1_GUEST.test(t));
    // A signs in on the same page WITHOUT a reload (the path that does not go through logout).
    const tExp = Date.now(); S.expect = "t-A"; await zenSignIn(page); await passwordSignIn(page, "a@example.com");
    await page.getByText("11 Alpha Street").first().waitFor({ timeout: 6000 }).catch(() => {}); t = await bodyText(page);
    ok(w, "J4", "after an expired session, A signs in without a reload and sees only A's address", /11 Alpha Street/.test(t) && !/Bravo Road|Bilal/.test(t));
    ok(w, "J5", "after the expired session no request reuses the expired token", S.authed(tExp).every((x) => x.bearer === "t-A") && S.violations.length === 0, S.violations.slice(0, 2).join("; "));
    ok(w, "J4", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J6 pending return destination and account data never pass from one account to the next ------------------------------------
  if (want("J6")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    // (a) a destination that was asked for and then abandoned is forgotten.
    await dock(page, "Open Work"); await zen(page, "W01"); await zenSignIn(page);
    const how = await abandonSignIn(page);
    await dock(page, "Open Learn"); await zen(page, "L01");
    ok(w, "J6", `abandoning sign-in (${how}) leaves the sign-in screen and keeps the guest signed out`, !(await authOpen(page)) && (await stored(page)).token === null);
    await headerAccount(page); await passwordSignIn(page, "a@example.com");
    const idsA = await zenIds(page); const notW01 = !idsA.includes("W01");
    if (how === "navigating away") known(w, "J6", "after navigating away, a later sign-in from the header does not jump to the abandoned destination (W01)", notW01, "Q012B-D2");
    else ok(w, "J6", `after the ${how}, a later sign-in from the header does not jump to the abandoned destination (W01)`, notW01, JSON.stringify(idsA));
    // (b) A's completed destination is not replayed for B after logout.
    await signOut(page); await openSignIn(page);
    await passwordSignIn(page, "b@example.com"); await page.waitForTimeout(600);
    const idsB = await zenIds(page);
    ok(w, "J6", "after A logs out, B's sign-in opens no screen from A's session (not W01 or L01)", !idsB.includes("W01") && !idsB.includes("L01"), JSON.stringify(idsB));
    ok(w, "J6", "B's session shows nothing of A", !/Asha|Alpha Street/.test(await bodyText(page)));
    // (c) two new accounts on the same device are two different accounts (a new account has no id, and no handle until first run).
    await signOut(page); await openSignIn(page);
    await signUp(page, S, { name: "Nila New", phone: "9000000033" }); await onboard(page, { handle: "nila_new" });
    const n1 = S.tokens.get("t-N1");
    n1.addresses = [{ id: 31, label: "Home", full_name: "Nila New", phone: "9000000033", address_line1: "31 November Lane", city: "Pune", state: "Maharashtra", pincode: "411001", country: "India", is_default: true }];
    await hash(page, "#zenmod=home&zen=ADR1"); await page.getByText("31 November Lane").first().waitFor({ timeout: 6000 }).catch(() => {});
    ok(w, "J6", "new account N1 sees its own address", /31 November Lane/.test(await bodyText(page)));
    // N1's session expires; the stale token is still on the device at the next load. A second new account then signs up.
    S.revoked.add("t-N1"); await page.reload(); await appReady(page);
    await page.waitForFunction(() => localStorage.getItem("howdiSessionToken") === null, null, { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(500);
    await zenSignIn(page); const tN2 = Date.now();
    await signUp(page, S, { name: "Omar Other", phone: "9000000044" }); await onboard(page, { handle: "omar_other" }); await page.waitForTimeout(900);
    const frames = await page.evaluate(() => new Promise((res) => { const seen = []; const t0 = performance.now(); const step = () => { seen.push(/31 November Lane|Nila New/.test(document.body.innerText)); if (performance.now() - t0 < 1500) requestAnimationFrame(step); else res(seen.filter(Boolean).length); }; step(); }));
    const t2 = await bodyText(page);
    ok(w, "J6", "new account N2 never sees N1's address or name (sampled every frame for 1.5 s)", frames === 0 && !/31 November Lane|Nila New/.test(t2), `frames=${frames}`);
    ok(w, "J6", "N2's requests carry N2's token only", S.authed(tN2).length > 0 && S.authed(tN2).every((x) => x.bearer === "t-N2"), [...new Set(S.authed(tN2).map((x) => x.bearer))].join(","));
    ok(w, "J6", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J8 session ends while the app is open (revoked or expired on the server) ---------------------------------------------------
  if (want("J8")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    await headerAccount(page); S.expect = "t-A"; await passwordSignIn(page, "a@example.com");
    await hash(page, "#zenmod=home&zen=ADR1"); await page.getByText("11 Alpha Street").first().waitFor({ timeout: 6000 }).catch(() => {});
    ok(w, "J8", "A is signed in and sees A's address", /11 Alpha Street/.test(await bodyText(page)));
    // (a) one endpoint refuses while the session is still valid: the member is NOT signed out.
    S.refuse = SESSIONS_PATH; let t0 = Date.now();
    await hash(page, "#zenmod=home&zen=G20"); await page.waitForTimeout(1500);
    const chk = S.calls("/api/profile/me", t0); const refused = S.calls(SESSIONS_PATH, t0);
    // A refused read asks the server once whether the session is still valid, and two refused reads never produce more than two
    // checks: the check is serialised, so it is bounded by the refusals and never multiplies into a storm. How many refused reads a
    // screen makes is the screen's business (one lineage's Security screen reads the endpoint twice), so the bound is what is checked.
    ok(w, "J8", "a refused read asks the server whether the session is still valid, with A's token, at most once per refusal", chk.length >= 1 && chk.length <= Math.max(1, refused.length) && chk.every((c) => c.bearer === "t-A"), `checks=${chk.length}, refused reads=${refused.length}`);
    ok(w, "J8", "the session is still valid, so A stays signed in (token kept, no reload to sign-in)", (await stored(page)).token === "t-A" && !(await authOpen(page)));
    S.refuse = null;
    // (b) the server ends A's session while the app is open.
    await hash(page, "#zenmod=home&zen=ADR1"); await page.getByText("11 Alpha Street").first().waitFor({ timeout: 6000 }).catch(() => {});
    S.revoked.add("t-A"); S.expect = null; t0 = Date.now();
    await Promise.all([page.waitForNavigation({ timeout: 10000 }).catch(() => {}), hash(page, "#zenmod=home&zen=G20")]);
    await appReady(page); await page.waitForTimeout(1200);
    let t = await bodyText(page);
    ok(w, "J8", "ended session: the token and stored member are removed from the device", JSON.stringify(await stored(page)) === SIGNED_OUT, JSON.stringify(await stored(page)).slice(0, 80));
    ok(w, "J8", "ended session: the sign-in screen opens and says the member was signed out", (await authOpen(page)) && (await page.locator('[data-howdi-mh-state="logged-out"]').count()) === 1);
    ok(w, "J8", "ended session: nothing of A stays on screen (name, address, device)", !/Asha|Alpha Street/.test(t), t.match(/Asha[^\n]*|11 Alpha Street/)?.[0] || "");
    await storageChecks(w, "J8", page, "asha_a", "A");
    ok(w, "J8", "ended session: the header no longer shows A as signed in", (await page.locator("header .howdi-global-account").getAttribute("aria-label")) === "Sign in");
    ok(w, "J8", "ended session: no 'Session expired · Try again' loop is left on screen", !/Session expired/.test(t));
    const tEnd = Date.now(); await page.waitForTimeout(800);
    ok(w, "J5", "after the session ends no request carries the ended token", S.authed(tEnd).length === 0, S.authed(tEnd).map((x) => x.p).slice(0, 4).join(","));
    // (c) B signs in next on the same device.
    if (await authOpen(page)) {
      S.expect = "t-B"; const tB = Date.now(); await passwordSignIn(page, "b@example.com");
      await hash(page, "#zenmod=home&zen=ADR1"); await page.getByText("22 Bravo Road").first().waitFor({ timeout: 6000 }).catch(() => {}); t = await bodyText(page);
      ok(w, "J8", "after A's session ended, B signs in and sees only B's address", /22 Bravo Road/.test(t) && !/Alpha Street|Asha/.test(t));
      ok(w, "J5", "B's requests carry B's token only", S.authed(tB).length > 0 && S.authed(tB).every((x) => x.bearer === "t-B") && S.violations.length === 0, S.violations.slice(0, 2).join("; "));
    } else ok(w, "J8", "after A's session ended, B can sign in on the sign-in screen", false, "the sign-in screen did not open, so the next sign-in could not start from a clean device");
    ok(w, "J8", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J8b the session ends while the member is in another module (Work loads bookings with the member's token) -------------------
  if (want("J8")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    await headerAccount(page); S.expect = "t-A"; await passwordSignIn(page, "a@example.com");
    await dock(page, "Open Work"); await zen(page, "W01"); await page.waitForTimeout(800);
    ok(w, "J8", "Work (W01) loads A's bookings with A's token (before the session ends)", S.log.some((x) => x.p.startsWith("/api/v8/works/") && x.bearer === "t-A"));
    S.revoked.add("t-A"); S.expect = null;
    await Promise.all([page.waitForNavigation({ timeout: 10000 }).catch(() => {}), page.locator(".zk button", { hasText: /^Saved$/ }).first().click()]); // the Saved tab reloads with the member's token
    await appReady(page); await page.waitForTimeout(1200);
    ok(w, "J8", "ended session in Work: signed out on the device (token and member removed)", JSON.stringify(await stored(page)) === SIGNED_OUT, JSON.stringify(await stored(page)).slice(0, 80));
    ok(w, "J8", "ended session in Work: the sign-in screen opens; the header shows Sign in; nothing of A on screen", (await authOpen(page)) && (await page.locator("header .howdi-global-account").getAttribute("aria-label")) === "Sign in" && !/Asha/.test(await bodyText(page)));
    ok(w, "J8", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J1b the full sequence: guest -> sign up -> sign out -> four-digit code sign-in -> original screen -------------------------------
  if (want("J1")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    await dock(page, "Open Learn"); await zen(page, "L01"); await zenSignIn(page);
    S.expect = "t-N1"; await signUp(page, S, { name: "Nila New", phone: "9000000033" }); await onboard(page, { handle: "nila_new" });
    ok(w, "J1b", "sign-up from Learn returns the new member to L01", (await zenIds(page)).includes("L01") && (await stored(page)).token === "t-N1", JSON.stringify(await zenIds(page)));
    await signOut(page); S.expect = "";
    ok(w, "J1b", "after signing out, the new account's name is not on screen", !/Nila/.test(await bodyText(page)));
    await storageChecks(w, "J1b", page, ["9000000033", "nila_new"], "the new account", { withD3: false });
    await dock(page, "Open Work"); await zen(page, "W01"); await zenSignIn(page);
    S.expect = "t-N1"; const t0 = Date.now(); const cs = await codeSignIn(page, "9000000033");
    ok(w, "J1b", "the new account signs in with a four-digit code (4 boxes; code sent once to the registered number)", cs.boxes === 4 && S.calls("/api/auth/otp/verify").filter((x) => x.body.phone === "9000000033" && x.body.code === "4321").length === 1);
    ok(w, "J1b", "after the code sign-in the member is back on the screen they started from (W01)", !(await authOpen(page)) && (await zenIds(page)).includes("W01") && (await stored(page)).token === "t-N1", JSON.stringify(await zenIds(page)));
    ok(w, "J5", "after the code sign-in every authenticated request carries the new account's token", S.authed(t0).length > 0 && S.authed(t0).every((x) => x.bearer === "t-N1") && S.violations.length === 0, S.violations.slice(0, 2).join("; "));
    ok(w, "J1b", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J9 Account recovery (G16): a signed-in member is never offered a second sign-in ------------------------------------------------
  // The fix is the absence of the control (no copy or control is added). Another account is reached through My HOWDI > Sign out (J4).
  if (want("J9")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    const offer = () => page.getByRole("button", { name: "Sign in with phone code" }).count();
    await hash(page, "#zenmod=home&zen=G16"); await zen(page, "G16");
    if (V2) info(w, "J9", `this lineage's G16 has ${await offer() ? "a" : "no"} phone-code sign-in control for guests (its recovery screen is a different implementation)`);
    else ok(w, "J9", "guest on G16 is offered sign-in with a phone code", (await offer()) === 1);
    await hash(page, ""); await headerAccount(page); S.expect = "t-A"; await passwordSignIn(page, "a@example.com");
    await hash(page, "#zenmod=home&zen=G16");
    ok(w, "J9", "signed-in A opens Account recovery (G16)", await zen(page, "G16"));
    ok(w, "J9", "signed-in A is not offered a second sign-in on G16 (it would switch accounts without clearing the device)", (await offer()) === 0);
    ok(w, "J9", "A is still signed in after visiting G16 and no sign-in screen opened", (await stored(page)).token === "t-A" && !(await authOpen(page)));
    ok(w, "J5", "A's requests carry A's token only", S.authed().every((x) => x.bearer === "t-A") && S.violations.length === 0, S.violations.slice(0, 2).join("; "));
    ok(w, "J9", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J10 Zen Shop bag: one account's bag never reaches the next account on the same device -------------------------------------
  if (want("J10")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    await headerAccount(page); S.expect = "t-A"; await passwordSignIn(page, "a@example.com");
    await dock(page, "Open Shop"); await zen(page, "SH01");
    await page.getByText("Asha crochet tote").first().click(); await zen(page, "SH03");
    await page.getByRole("button", { name: "Add to bag" }).click(); await page.waitForTimeout(700);
    ok(w, "J10", "A adds a product to the Zen Shop bag (SH03 -> Add to bag, price checked with A's token)", /Bag, 1 item/.test(await bagLabel(page)) && S.calls("/api/shop/cart/validate").some((x) => x.bearer === "t-A"), await bagLabel(page));
    await signOut(page); S.expect = ""; await openSignIn(page);
    S.expect = "t-B"; await passwordSignIn(page, "b@example.com");
    await dock(page, "Open Shop"); await zen(page, "SH01"); await page.waitForTimeout(500);
    known(w, "J10", "after A signs out, B's Zen Shop bag is empty (A's bag never reaches B)", /Bag, 0 items/.test(await bagLabel(page)), "Q012B-D3");
    ok(w, "J10", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J11 persona: My roles (G07) and turning a role on (G09) belong to the signed-in account only -------------------------------
  if (want("J11")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    const roleStatus = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-role]")].map((e) => [e.dataset.role, e.dataset.roleStatus])));
    await headerAccount(page); S.expect = "t-A"; await passwordSignIn(page, "a@example.com");
    await hash(page, "#zenmod=home&zen=G07"); await zen(page, "G07"); await page.waitForTimeout(600);
    let rs = await roleStatus();
    ok(w, "J11", "My roles (G07) shows A's roles: Creator active, Seller in review", rs.creator === "ACTIVE" && rs.seller === "PENDING", JSON.stringify(rs));
    ok(w, "J5", "A's roles are requested with A's token", S.calls("/api/my-howdi/roles").some((x) => x.bearer === "t-A"));
    await hash(page, ""); await signOut(page); S.expect = ""; await openSignIn(page);
    S.expect = "t-B"; const tB = Date.now(); await passwordSignIn(page, "b@example.com");
    await hash(page, "#zenmod=home&zen=G07"); await zen(page, "G07"); await page.waitForTimeout(600);
    rs = await roleStatus();
    // Read every copy of the screen. Reached by #zenmod=, the deep-link review host can render the module over a pillar module that
    // the same hash already pushed to G07, so the screen may be in the page more than once. Checking all copies is the stricter test;
    // the tap goes to the topmost copy, which is the one a finger would reach (the copy underneath has its pointer events intercepted).
    const strips = (await page.locator('[data-testid="G07"] .zh-strip').allInnerTexts()).join("\n");
    ok(w, "J11", "after A signs out, B's G07 shows none of A's roles (no Creator or Seller status)", rs.creator !== "ACTIVE" && rs.seller !== "PENDING" && !/in review|Active/i.test(strips), JSON.stringify(rs));
    await page.locator('[data-testid="G07"] [data-role="creator"]').last().click(); await zen(page, "G09");
    await page.getByRole("button", { name: "Turn on Creator" }).last().click(); await page.waitForTimeout(900);
    const act = S.calls("/api/my-howdi/roles/CREATOR/activate");
    ok(w, "J11", "B turns Creator on from G09: one activation request with B's token", act.length === 1 && act[0].m === "POST" && act[0].bearer === "t-B", JSON.stringify(act.map((x) => [x.m, x.bearer])));
    ok(w, "J11", "G09 then says the role is active on B's account", /This role is active on your account\./.test(await bodyText(page)));
    ok(w, "J11", "A's roles are unchanged on the server by B's activation", JSON.stringify(S.A.roles) === JSON.stringify([{ code: "CREATOR", status: "ACTIVE" }, { code: "VENDOR", status: "PENDING" }]));
    ok(w, "J5", "B's requests carry B's token only", S.authed(tB).length > 0 && S.authed(tB).every((x) => x.bearer === "t-B") && S.violations.length === 0, S.violations.slice(0, 2).join("; "));
    ok(w, "J11", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J12 guest bag -> Checkout -> sign-in -> back on the bag (the action the person attempted) ----------------------------------------
  if (want("J12")) {
    const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
    await dock(page, "Open Shop"); await zen(page, "SH01");
    await page.getByText("Asha crochet tote").first().click(); await zen(page, "SH03");
    await page.getByRole("button", { name: "Add to bag" }).click(); await page.waitForTimeout(700);
    ok(w, "J12", "a guest adds a product to the bag; the price check carries no bearer token", /Bag, 1 item/.test(await bagLabel(page)) && S.calls("/api/shop/cart/validate").length > 0 && S.authed().length === 0, await bagLabel(page));
    await page.locator(".zs-bagbtn").first().click(); ok(w, "J12", "the bag (SH04) lists the product", (await zen(page, "SH04")) && /Asha crochet tote/.test(await page.locator('[data-testid="SH04"]').innerText()));
    await page.getByRole("button", { name: "Checkout", exact: true }).click();
    ok(w, "J12", "Checkout as a guest opens the sign-in screen instead of the checkout", await authRoot(page).waitFor({ timeout: 8000 }).then(() => true, () => false));
    S.expect = "t-A"; const t0 = Date.now(); await passwordSignIn(page, "a@example.com"); await page.waitForTimeout(800);
    const ids = await zenIds(page);
    ok(w, "J12", "after sign-in the member is back on the bag (SH04), not on another screen", !(await authOpen(page)) && ids.includes("SH04"), JSON.stringify(ids));
    ok(w, "J12", "the bag still holds the product the guest added", ids.includes("SH04") && /Asha crochet tote/.test(await page.locator('[data-testid="SH04"]').innerText().catch(() => "")));
    ok(w, "J5", "after sign-in the bag's price check and every other authenticated request carry A's token", S.authed(t0).length > 0 && S.authed(t0).every((x) => x.bearer === "t-A") && S.violations.length === 0 && (!ids.includes("SH04") || S.calls("/api/shop/cart/validate", t0).some((x) => x.bearer === "t-A")), S.violations.slice(0, 2).join("; "));
    if (ids.includes("SH04")) { await page.getByRole("button", { name: "Checkout", exact: true }).click(); ok(w, "J12", "Checkout now opens the checkout preview (SH05) for the signed-in member", await zen(page, "SH05")); }
    else ok(w, "J12", "Checkout now opens the checkout preview (SH05) for the signed-in member", false, "not on the bag after sign-in");
    ok(w, "J12", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }

  // ---- J13 first-run choices (role, area) of one account are not handed to the next account on the device (authv2 first run) ---------------
  if (want("J13")) {
    if (!V2) info(w, "J13", "not applicable: this build's first run has no role or area step (interests only)");
    else {
      const S = fixture(); const { ctx, page, errs } = await open(browser, w, S);
      const onbKeys = () => page.evaluate((keys) => keys.filter((k) => localStorage.getItem(k) !== null), ONBOARDING_KEYS);
      await headerAccount(page); S.expect = "t-N1";
      await signUp(page, S, { name: "Ravi Worker", phone: "9000000055" }); await onboard(page, { handle: "ravi_w", role: "Worker", area: "Mysuru 570001" });
      ok(w, "J13", "first account finishes first run as Worker in Mysuru 570001 (persona saved with its own token)", S.calls("/api/onboarding/persona").some((x) => x.bearer === "t-N1" && x.body.persona === "WORKER") && (await stored(page)).token === "t-N1");
      await signOut(page); S.expect = "";
      ok(w, "J13", "after sign-out no first-run choice of that account stays on the device (role, area, step)", (await onbKeys()).length === 0, (await onbKeys()).join(","));
      await openSignIn(page); S.expect = "t-N2"; const seen = {};
      await signUp(page, S, { name: "Sita Second", phone: "9000000066" });
      await onboard(page, { handle: "sita_s", role: "Personal", onStep: async (n) => {
        if (n === "role") seen.role = await page.locator("[data-howdi-onboarding='role'] [role='radio'][aria-checked='true']").count();
        if (n === "area") seen.area = await page.locator("#onb-area").inputValue(); } });
      ok(w, "J13", "the next new account's role step has nothing selected in advance", seen.role === 0, `preselected=${seen.role}`);
      ok(w, "J13", "the next new account's area field is empty (not the previous account's area)", seen.area === "", `area="${seen.area}"`);
      ok(w, "J13", "the next account's persona is saved as its own choice with its own token", S.calls("/api/onboarding/persona").some((x) => x.bearer === "t-N2" && x.body.persona === "PERSONAL") && S.violations.length === 0, S.violations.slice(0, 2).join("; "));
      ok(w, "J13", "no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
      await ctx.close();
    }
  }
}
await browser.close(); await server.close();
const failed = results.filter((r) => !r).length;
const open_ = knownSeen.filter((k) => !k.fixed).length;
console.log(`\nRESULT: ${results.length - failed}/${results.length} passed${knownSeen.length ? `; known defects: ${open_} open, ${knownSeen.length - open_} fixed` : ""} | sign-in: ${UI}`);
if (failed) console.log(`FAILED BY JOURNEY: ${Object.entries(failedBy).map(([g, n]) => `${g}:${n}`).join(" ")}`);
process.exit(failed ? 1 : 0);
