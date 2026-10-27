// Agricultural field services (K03 foundation + NEW PROPOSALS AG01–AG09): real module in a harness, no backend at all.
//   PLAYWRIGHT=/path/to/playwright/index.mjs SHOTS=<dir> node apps/customer/tests/field.browser.mjs
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { fileURLToPath } from "node:url"; import { build } from "vite";
const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const here = path.dirname(fileURLToPath(import.meta.url)); const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "field-h-")); const SHOTS = process.env.SHOTS || ""; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
process.env.FIELD_HARNESS_OUT = OUT; await build({ configFile: path.join(here, "field-harness/vite.config.mjs"), logLevel: "error" });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const srv = http.createServer((q, r) => { const p = q.url.split("?")[0]; const f = path.join(OUT, p === "/" ? "index.html" : p); if (!f.startsWith(OUT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); const BASE = `http://127.0.0.1:${srv.address().port}`;
const { FORBIDDEN_CLAIMS } = await import("../src/v8/zen/work/field/fieldModel.mjs");
const browser = await chromium.launch({ args: ["--no-sandbox"] }); const results = []; let fails = 0;
const t = (n, c, x = "") => { results.push(`${c ? "PASS" : "FAIL"}  ${n}${!c && x ? "  — " + String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 300) : ""}`); if (!c) fails++; };
const body = (p) => p.locator("body").innerText();
const SEED = () => { const d = new Date(Date.now() + 2 * 86400e3); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T07:00`; return { service: "tractor", village: "Near the temple, Jangaon", acres: "4", crop: "Paddy", basis: "hour", qty: 3, start: iso }; };
async function open(screen, w = 390, h = 844, seed = null) { const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const p = await ctx.newPage(); p.pe = []; p.on("pageerror", (e) => p.pe.push(String(e))); await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort()); await p.goto(`${BASE}/${seed ? "?seed=" + encodeURIComponent(JSON.stringify(seed)) : ""}#zen=${screen}`); await p.locator(`[data-testid="${screen}"]`).waitFor({ timeout: 10000 }); return p; }
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + ".png"), fullPage: true }); };
const calls = (p) => p.evaluate(() => window.__calls);
try {
  // ---- K03: approved foundation
  let p = await open("K03"); let b = await body(p); await shot(p, "K03-foundation-390");
  t("K03: approved layout — title, sample banner, three tabs, three sample listings", /Book for the field/.test(b) && /owners and rates are samples/.test(b) && (await p.getByRole("tab").count()) === 3 && (await p.locator(".zf-listing").count()) === 3);
  t("K03: every listing is tagged SAMPLE and the estimate is called a sample", (await p.locator(".zf-sample").count()) === 3 && /Sample estimate ₹2,700 for 3 hrs/.test(b), b.slice(0, 500));
  await p.locator(".zf-listing").nth(1).click(); await p.getByLabel("More", { exact: true }).click(); t("K03: choosing another listing and adding an hour updates the sample estimate (850 × 4)", /Sample estimate ₹3,400 for 4 hrs/.test(await body(p)));
  await p.getByRole("tab", { name: "Labour" }).click(); t("K03: Labour tab uses days; Transport tab trips, and says Move handles it", /Days/.test(await body(p)) && (await p.getByRole("tab", { name: "Transport" }).click(), /Move will handle this/.test(await body(p)) && /Trips/.test(await body(p))));
  await p.getByRole("tab", { name: "Tractor" }).click(); t("K03: Tractor says Work will handle it", /Work will handle this/.test(await body(p)));
  await p.getByRole("button", { name: /^Book tractor/ }).click(); await p.waitForTimeout(300);
  t("K03: Book does not book — it says nothing was sent, and no request was made", /Booking isn't open yet — nothing was sent/.test(await body(p)) && (await calls(p)).length === 0, await calls(p));
  await p.locator('input[type="datetime-local"]').fill("2020-01-01T07:00"); t("K03: a past time is refused with a plain note and Book is disabled", /That time has passed/.test(await body(p)) && await p.getByRole("button", { name: /^Book tractor/ }).isDisabled());
  t("K03: no live claims in copy", FORBIDDEN_CLAIMS.every((re) => !re.test(b)), "");
  await shot(p, "K03-past-time-390"); await p.context().close();

  // ---- index + every proposal
  p = await open("AG00"); b = await body(p); t("AG00: index lists K03 as approved and nine NEW PROPOSALS", /APPROVED foundation/.test(b) && (b.match(/NEW PROPOSAL/g) || []).length >= 10, b.slice(0, 300)); await p.context().close();
  const ALL = ["AG01", "AG02", "AG03", "AG04", "AG05", "AG06", "AG07", "AG08", "AG09"];
  for (const id of ALL) { p = await open(id); const bb = await body(p);
    t(`${id}: carries the NEW PROPOSAL ribbon and says it is not approved`, (await p.locator(`[data-proposal="${id}"]`).count()) === 1 && /NEW PROPOSAL/.test(bb) && /not part of the approved app/.test(bb));
    t(`${id}: no false claims (confirmed / booked / ETA / available now / guarantee / nearby verified)`, FORBIDDEN_CLAIMS.every((re) => !re.test(bb)), FORBIDDEN_CLAIMS.filter((re) => re.test(bb)).map(String));
    t(`${id}: makes no network request`, (await calls(p)).length === 0, await calls(p)); t(`${id}: contains no ambulance or medical wording (separate, blocked scope)`, !/ambulance|medical|emergency/i.test(bb));
    await p.context().close(); }
  // ---- flow with shared draft: AG01 -> AG04
  p = await open("AG01"); t("AG01: Continue is disabled until a service is chosen", await p.getByRole("button", { name: "Continue" }).isDisabled());
  await p.getByRole("radio", { name: "Drone" }).or(p.getByRole("radio", { name: "Spraying drone" })).click(); await p.getByRole("button", { name: "Continue" }).click();
  await p.getByRole("button", { name: "Continue" }).click(); t("AG02: empty village is refused with a plain message", /Tell us the village or landmark/.test(await body(p)));
  await p.getByPlaceholder("e.g. near the temple, Jangaon").fill("Near the temple, Jangaon"); await p.getByPlaceholder("e.g. 4").fill("4"); await p.getByRole("radio", { name: "Cotton", exact: true }).click(); await p.getByRole("button", { name: "Continue" }).click();
  t("AG03: drone offers only hourly and per-job bases (no day/season)", (await p.getByRole("radio", { name: /By the hour/ }).count()) === 1 && (await p.getByRole("radio", { name: /Per job/ }).count()) === 1 && (await p.getByRole("radio", { name: /By the day|For the season/ }).count()) === 0);
  await p.getByRole("button", { name: "Review request" }).click(); t("AG03: skipping the choice is refused", /Choose how you want to book/.test(await body(p)) && /Pick the start date/.test(await body(p)));
  await p.getByRole("radio", { name: /Per job/ }).click(); await p.getByLabel("Start date and time").fill("2020-01-01T07:00"); await p.getByRole("button", { name: "Review request" }).click(); t("AG03: a past start is refused", /That time has passed/.test(await body(p)));
  const d = new Date(Date.now() + 3 * 86400e3); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T07:00`;
  await p.getByLabel("Start date and time").fill(iso); await p.getByRole("button", { name: "Review request" }).click(); await p.waitForTimeout(300); b = await body(p);
  t("AG04: review shows what was typed (service, village, plot, crop) and NO price", /Spraying drone/.test(b) && /Near the temple, Jangaon/.test(b) && /4 acres · Cotton/.test(b) && /Shown when verified owners are connected/.test(b) && !/₹/.test(b), b.slice(0, 500));
  t("AG04: Send request is disabled and nothing was requested", await p.getByRole("button", { name: "Send request" }).isDisabled() && (await calls(p)).length === 0);
  await shot(p, "AG04-review-390"); await p.getByText("See what you would see next").click(); await p.getByRole("tab").nth(1).click(); t("AG05: states are honest — declined says not charged; none of them shows a price or arrival", /not charged/.test(await p.locator(".zf-state").innerText()) && !/₹|arriv|ETA/i.test(await p.locator(".zf-state").innerText())); await p.context().close();
  // season flow
  p = await open("AG01"); await p.getByRole("radio", { name: "Tractor" }).click(); await p.getByRole("button", { name: "Continue" }).click(); await p.getByPlaceholder("e.g. near the temple, Jangaon").fill("Village"); await p.getByRole("button", { name: "Continue" }).click();
  await p.getByRole("radio", { name: /For the season/ }).click(); t("AG03: season explains it is no promise of supply", /no promise that anyone will be free/.test(await body(p)));
  await p.getByLabel("Start date and time").fill(iso); await p.getByRole("button", { name: "Review request" }).click(); t("AG03: season needs a last day", /Pick the last day/.test(await body(p)));
  await p.getByLabel("Last day").fill(iso); await p.getByRole("button", { name: "Review request" }).click(); t("AG03: last day must be after the start", /must be after the start/.test(await body(p))); await p.context().close();
  // owner join + workers + transport: disabled submits
  for (const [id, btn] of [["AG06", "Submit for verification"], ["AG07", "Request workers"], ["AG08", "Request pickup"], ["AG09", "Request transport"]]) { p = await open(id); t(`${id}: ${btn} is disabled (no backend) and clicking sends nothing`, await p.getByRole("button", { name: btn }).isDisabled() && (await calls(p)).length === 0); await p.context().close(); }
  p = await open("AG06"); t("AG06: documents show 'Not connected' (never Verified/On file)", (await p.getByText("Not connected").count()) === 4 && !/Verified|On file/.test(await body(p))); await p.context().close();
  p = await open("AG08"); t("AG08: cold chain is shown unavailable and the vehicle capacities are labelled sample", /Not available yet/.test(await body(p)) && /Sample: up to 1.5 tonne/.test(await body(p)) && await p.getByRole("switch", { name: "Cold chain" }).isDisabled()); await p.context().close();
  p = await open("AG07"); await p.getByLabel("More days").click(); await p.getByLabel("More days").click(); await p.getByLabel("More days").click(); t("AG07: attendance preview caps at 5 days and says check-ins appear during the job", /\+1 more/.test(await body(p)) && /Check-in appears here/.test(await body(p))); await p.context().close();
  p = await open("AG09"); t("AG09: separates machine transport from hiring", /To hire a machine to work in your field, go back to field services/.test(await body(p))); await p.context().close();
  // ---- widths
  for (const id of ["AG00", "K03", ...ALL]) for (const w of [390, 768, 1280, 1440]) { p = await open(id, w, w < 600 ? 844 : 900, ["AG02", "AG03", "AG04"].includes(id) ? SEED() : null); await p.waitForTimeout(150); const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); await shot(p, `${id}-${w}`); t(`${id} @${w}: no horizontal overflow, no page error`, ov <= 1 && p.pe.length === 0, { ov, pe: p.pe }); await p.context().close(); }
} catch (e) { t("script aborted: " + String(e.stack || e.message).split("\n").slice(0, 3).join(" | "), false); }
await browser.close(); srv.close(); fs.rmSync(OUT, { recursive: true, force: true });
console.log(results.join("\n")); console.log(`field: ${results.length - fails} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
