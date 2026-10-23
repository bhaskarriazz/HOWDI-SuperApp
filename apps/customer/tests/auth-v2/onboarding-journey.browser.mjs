// AUTH-P0 runtime check: founder board 01–12 against a real local backend (synthetic data). 390/768/1280/1440 × light/dark.
const { chromium } = await import("/opt/npm-tools/node_modules/playwright/index.mjs"); const fs = await import("node:fs");
const seed = JSON.parse(fs.readFileSync(process.argv[2], "utf8")); const OUT = process.argv[3]; fs.mkdirSync(OUT, { recursive: true });
const URL = "http://localhost:5092/"; const res = []; const b = await chromium.launch();
const vis = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return cs.display !== "none" && cs.visibility !== "hidden" && r.width > 0 && r.height > 0; }, sel);
const wait = (p, ms) => p.waitForTimeout(ms);
for (const [w, h] of [[390, 844], [768, 1024], [1280, 800], [1440, 900]]) for (const theme of ["light", "dark"]) {
  const tag = `${w}-${theme}`; const r = { tag, errs: [] };
  const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme }); const p = await ctx.newPage();
  p.on("pageerror", (e) => r.errs.push(String(e).slice(0, 140)));
  const shot = (n) => p.screenshot({ path: `${OUT}/${n}-${tag}.png` });
  const setTheme = () => p.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
  // ---- first open: 01 logo animation → 02–04 → 05
  await p.goto(URL, { waitUntil: "domcontentloaded" }); await setTheme(); await wait(p, 700);
  r.intro01 = await vis(p, ".howdi-intro"); await shot("01-logo");
  const sk = p.locator(".howdi-intro button").first(); if (await sk.count()) await sk.click().catch(() => {}); await wait(p, 900);
  r.welcome02 = await vis(p, "[data-howdi-welcome]"); r.dockHiddenOnWelcome = !(await vis(p, ".howdi-dock-v2")); await shot("02-onboarding1");
  await p.getByRole("button", { name: /^Continue/ }).click(); await wait(p, 300); await shot("03-onboarding2");
  await p.getByRole("button", { name: /^Continue/ }).click(); await wait(p, 300); await shot("04-onboarding3");
  await p.getByRole("button", { name: /^Continue/ }).click(); await wait(p, 700);
  r.signin05 = await vis(p, "[data-howdi-auth][data-stage=login]"); r.dockHiddenOnAuth = !(await vis(p, ".howdi-dock-v2")); r.homeHiddenOnAuth = await p.evaluate(() => { const a = document.querySelector("[data-howdi-auth]"); if (!a) return false; const b = a.getBoundingClientRect(); return b.top <= 0 && b.left <= 0 && b.right >= innerWidth && b.bottom >= innerHeight; });
  await shot("05-signin");
  // ---- 06 create account → 08 password (new account; synthetic)
  await p.getByRole("button", { name: "Create an account" }).click(); await wait(p, 300); await shot("06a-create-choose");
  r.googleHonest = (await p.getByText("Not connected yet").count()) >= 2;
  await p.getByRole("button", { name: "Continue with phone number" }).click(); await wait(p, 300);
  const ph = "9" + String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
  await p.fill("#hv2-nm", "Meera Joshi"); await p.fill("#hv2-ph", ph); await p.check("#hv2-tc"); await shot("06b-create-account");
  await p.getByRole("button", { name: "Continue", exact: true }).click(); await wait(p, 300);
  await p.fill("#hv2-p1", "Zen2pass" + ph.slice(-4) + "q"); await p.fill("#hv2-p2", "Zen2pass" + ph.slice(-4) + "q"); await shot("08-set-password");
  await p.getByRole("button", { name: "Create account" }).click(); await wait(p, 3200);
  r.handle09 = await vis(p, "[data-howdi-onboarding=handle]"); await shot("09-handle");
  const hd = "meera_" + ph.slice(-5); await p.fill("#onb-h", hd); await wait(p, 900); r.handleAvailable = (await p.getByText(`@${hd} is available`).count()) === 1; await shot("09-handle-available");
  await p.getByRole("button", { name: "Continue", exact: true }).click(); await wait(p, 1200);
  r.area10 = await vis(p, "[data-howdi-onboarding=area]"); await shot("10-location-role");
  // ---- interrupted onboarding: reload at 10 → resumes at 10
  await p.reload({ waitUntil: "domcontentloaded" }); await wait(p, 2200); r.resumesAt10 = await vis(p, "[data-howdi-onboarding=area]");
  await p.getByRole("button", { name: "Business" }).click(); await p.getByRole("button", { name: "Continue", exact: true }).click(); await wait(p, 700);
  r.interests11 = await vis(p, ".howdi-onb-root"); await shot("11-interests");
  await p.getByRole("button", { name: /Continue/ }).last().click(); await wait(p, 1800);
  r.home12 = !(await vis(p, "[data-howdi-auth]")) && !(await vis(p, ".howdi-onb-root")) && await vis(p, ".howdi-dock-v2"); await shot("12-home");
  r.handleSaved = await p.evaluate(async (hd) => { const t = localStorage.getItem("howdiSessionToken"); const x = await fetch("http://localhost:5000/api/connect/public-profile/username/" + hd, { headers: { Authorization: "Bearer " + t } }); return x.status !== 404; }, hd);
  // ---- returning user (signed out): no 02–04, sign in with @username lands on Home
  await p.evaluate(() => { localStorage.removeItem("howdiSessionToken"); localStorage.removeItem("howdiUser"); }); await p.reload({ waitUntil: "domcontentloaded" }); await wait(p, 2000);
  r.returningNoWelcome = !(await vis(p, "[data-howdi-welcome]"));
  await p.getByRole("button", { name: "Sign in" }).first().click().catch(() => r.errs.push("no Sign in")); await wait(p, 600);
  await p.fill("#hv2-id", "@asha.rao"); await p.fill("#hv2-pw", seed.pw); await p.getByRole("button", { name: "Log in", exact: true }).click(); await wait(p, 2500);
  r.returningSignedIn = await p.evaluate(() => !!localStorage.getItem("howdiSessionToken")) && !(await vis(p, "[data-howdi-auth]")) && !(await vis(p, "[data-howdi-onboarding]"));
  // ---- OTP screen (6 boxes from the server's code length; local dev code)
  await p.evaluate(() => { localStorage.removeItem("howdiSessionToken"); localStorage.removeItem("howdiUser"); }); await p.reload({ waitUntil: "domcontentloaded" }); await wait(p, 1800);
  await p.getByRole("button", { name: "Sign in" }).first().click().catch(() => {}); await wait(p, 500);
  await p.getByRole("button", { name: "Get a one-time code instead" }).click(); await p.fill("#hv2-op", ph); await p.getByRole("button", { name: "Send code" }).click(); await wait(p, 1500);
  r.otpBoxes = await p.locator(".hv2-code .box").count(); await shot("07-otp");
  r.pass = Object.entries(r).filter(([k]) => !["tag", "errs", "otpBoxes"].includes(k)).every(([, v]) => v === true) && r.otpBoxes === 4 && r.errs.length === 0;
  res.push(r); await ctx.close();
}
await b.close(); fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(res, null, 1));
for (const r of res) console.log(r.tag, r.pass ? "PASS" : "FAIL", JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k, v]) => k !== "tag" && k !== "pass" && v !== true))));
