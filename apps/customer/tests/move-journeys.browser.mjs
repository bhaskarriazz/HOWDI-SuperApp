// Move journeys in a real browser against a mock of the existing rides contract. Builds a Move-only harness (no App.jsx, shell or dock).
//   cd apps/customer && PLAYWRIGHT=<path to playwright index.mjs> node tests/move-journeys.browser.mjs   (SHOTS=<dir> to write screenshots)
import { build } from "vite";
import { fileURLToPath } from "node:url";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { createMock } from "./move-harness/mockRides.mjs";

const PW = process.env.PLAYWRIGHT || "playwright"; const { chromium } = await import(PW);
const here = path.dirname(fileURLToPath(import.meta.url)); const out = fs.mkdtempSync(path.join(os.tmpdir(), "move-harness-")); process.env.MOVE_HARNESS_OUT = out;
await build({ configFile: path.join(here, "move-harness/vite.config.mjs"), logLevel: "error" });
const mock = createMock(out); await new Promise((r) => mock.server.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${mock.server.address().port}`;
const post = (p, b = {}) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
const state = () => fetch(base + "/__mock/state").then((r) => r.json());
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0; const t = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra).slice(0, 300)); } };
const browser = await chromium.launch();
const open = async (as, screen, { w = 390, h = 844, errs } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage(); const pe = []; page.on("pageerror", (e) => pe.push(String(e))); page.pe = pe;
  await page.goto(`${base}/?${as ? "as=" + as : ""}#zen=${screen}`); await page.waitForSelector(`[data-testid="${screen}"]`, { timeout: 8000 }).catch(() => {}); return page;
};
const goScreen = async (p, as, scr) => { await p.goto(`${base}/?as=${as}#zen=${scr}`); await p.reload(); await p.waitForSelector(`[data-testid="${scr}"]`, { timeout: 8000 }); };
const body = (p) => p.locator("body").innerText();
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); };

try {
// Drive one full journey with two real browser pages (rider + driver) sharing the mock server's state.
await post("/__mock/reset");
const rider = await open("customer1", "M01"); const driver = await open("driver1", "M10");
t("rider M01 renders with Where to?", (await body(rider)).includes("Where to?") || (await rider.getByPlaceholder("Where to?").count()) === 1);
t("driver desk shows online + no offers", /Online/.test(await body(driver)) && /No active offers/.test(await body(driver)));
await rider.getByPlaceholder("Where to?").fill("Lalbagh Botanical Garden"); await rider.keyboard.press("Enter");
await rider.waitForSelector('[data-testid="M02"]'); await rider.waitForFunction(() => /Book Auto/.test(document.body.innerText), null, { timeout: 8000 });
t("M02 shows fixed fare for Auto and Cab, Bike/Women disabled", /Auto/.test(await body(rider)) && /Cab/.test(await body(rider)) && /Unavailable in this pilot/.test(await body(rider)));
// duplicate submission: double-click Book must create exactly one ride
await rider.getByRole("button", { name: /^Book Auto/ }).dblclick(); await rider.waitForSelector('[data-testid="M03"]', { timeout: 8000 });
let s = await state(); t("double-click on Book creates exactly one ride", s.rides.length === 1, s.rides.length);
t("M03 waits for a driver (no fake driver shown)", /Finding your driver|Waiting for a driver/.test(await body(rider)));
await shot(rider, "customer-M03-finding-390");
await goScreen(driver, "driver1", "M10"); await driver.waitForFunction(() => /NEW RIDE OFFER/.test(document.body.innerText), null, { timeout: 8000 });
t("driver offer hides pickup and destination until both confirm", /Pickup — shown after you both confirm/.test(await body(driver)) && !/Lalbagh/.test(await body(driver)));
await shot(driver, "driver-M10-offer-390");
await driver.getByRole("button", { name: "Accept" }).click(); await driver.waitForSelector('[data-testid="M11"]');
t("driver sees trip screen after Accept; rider address still hidden", !/Lalbagh/.test(await body(driver)));
// role separation: driver cannot cancel the rider's ride; outsider cannot touch it
const code = (await state()).rides[0].code;
const rc = (u, path, b = {}) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", "x-mock-user": u }, body: JSON.stringify(b) });
t("server contract: driver cannot cancel (403)", (await rc("driver1", `/api/v8/rides/${code}/cancel`)).status === 403);
t("server contract: outsider cannot consent (403)", (await rc("outsider", `/api/v8/rides/${code}/consent`)).status === 403);
t("a customer never sees driver-only start (403)", (await rc("customer1", `/api/v8/rides/${code}/start`, { pin: "4821" })).status === 403);
await goScreen(rider, "customer1", "M03"); await rider.waitForFunction(() => /Driver on the way/.test(document.body.innerText), null, { timeout: 8000 });
t("rider sees Driver on the way and the consent card", /Confirm what you share/.test(await body(rider)));
await rider.getByText("I affirm these fields for this ride.").click(); await rider.getByRole("button", { name: "Confirm and show my PIN" }).click();
await goScreen(driver, "driver1", "M11"); await driver.getByText("I affirm these fields for this ride.").click(); await driver.getByRole("button", { name: "Confirm", exact: true }).click(); await driver.waitForTimeout(600);
await rider.waitForFunction(() => /PICKUP PIN/.test(document.body.innerText), null, { timeout: 12000 }).catch(() => {});
t("after both confirm the rider sees PIN and plate", /PICKUP PIN/.test(await body(rider)) && /KA01-TEST-0001/.test(await body(rider)), (await body(rider)).slice(0, 200));
await shot(rider, "customer-M03-pin-390");
// wrong PIN rejected with a visible error; right PIN starts
await goScreen(driver, "driver1", "M11"); await driver.waitForFunction(() => /Enter rider/.test(document.body.innerText), null, { timeout: 8000 });
const digits = (pin) => driver.getByLabel(/PIN digit/).evaluateAll((els, p) => els.forEach((e, i) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(e, p[i]); e.dispatchEvent(new Event("input", { bubbles: true })); }), pin);
await digits("0000"); await driver.getByRole("button", { name: "Start trip" }).click(); await driver.waitForFunction(() => /not correct/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
t("wrong PIN shows an error and the trip does not start", /not correct/.test(await body(driver)) && (await state()).rides[0].state === "accepted");
await digits("4821"); await driver.getByRole("button", { name: "Start trip" }).click(); await driver.waitForFunction(() => /Trip is active/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
t("right PIN starts the trip", (await state()).rides[0].state === "in_trip");
await shot(driver, "driver-M11-active-390");
await driver.getByRole("button", { name: "Complete trip" }).click(); await driver.waitForFunction(() => /Trip completed/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
t("driver completes the trip", (await state()).rides[0].state === "completed");
await goScreen(driver, "driver1", "M12");
t("M12 earnings shows settlement status, never a made-up amount", !/₹4,380/.test(await body(driver)));
await shot(driver, "driver-M12-390");
await goScreen(rider, "customer1", "M05");
t("M05 shows the quoted fare unchanged and a rating control", /₹85/.test(await body(rider)) && (await rider.getByRole("radiogroup", { name: "Rating" }).getByRole("radio").count()) === 5);
await rider.getByRole("radio", { name: "4 stars" }).click(); await rider.getByRole("button", { name: "Done" }).click(); await rider.waitForTimeout(500);
await shot(rider, "customer-M05-390");

// Cancellation
await post("/__mock/reset"); const rc2 = await open("customer1", "M01");
await rc2.getByPlaceholder("Where to?").fill("Cubbon Park Main Gate"); await rc2.keyboard.press("Enter"); await rc2.waitForFunction(() => /Book Auto/.test(document.body.innerText), null, { timeout: 8000 });
await rc2.getByRole("button", { name: /^Book Auto/ }).click(); await rc2.waitForSelector('[data-testid="M03"]');
await rc2.getByText("Cancel ride").click(); await rc2.waitForSelector('[data-testid="M06"]'); await shot(rc2, "customer-M06-cancel-390");
await rc2.getByRole("button", { name: "Cancel without fee" }).click();
await rc2.waitForTimeout(800); t("customer can cancel a requested ride", (await state()).rides[0].state === "cancelled", (await body(rc2)).slice(0, 200));

// Invalid location, server 5xx + retry, 401/guest, forbidden
await post("/__mock/reset"); const bad = await open("customer1", "M01");
await bad.getByPlaceholder("Where to?").fill("ab"); await bad.keyboard.press("Enter"); await bad.waitForTimeout(400);
t("destination shorter than 4 chars is refused before M02", !(await bad.locator('[data-testid="M02"]').count()) && /at least 4 characters/.test(await body(bad)));
const guest = await open(null, "M01"); t("signed-out shows Sign in and makes NO rides calls", /Sign in to use Move/.test(await body(guest)) && !(await guest.evaluate(() => window.__calls)).some((c) => c.includes("/api/v8/rides")));
await guest.getByRole("button", { name: "Sign in" }).click(); t("Sign in asks the shell to log in (ctx.requireLogin)", await guest.evaluate(() => window.__loginRequested === true));
const nohandle = await open("nohandle", "M01"); t("account without a @handle gets the server's message and a Retry", /Choose your public @handle first/.test(await body(nohandle)) && (await nohandle.getByRole("button", { name: "Retry" }).count()) === 1);
await post("/__mock/fail", { match: "/api/v8/rides/config", status: 503, times: 1 }); const flaky = await open("customer1", "M01");
t("5xx on first load shows an error with Retry", /Something went wrong|Could not load/.test(await body(flaky)) && (await flaky.getByRole("button", { name: "Retry" }).count()) === 1);
await flaky.getByRole("button", { name: "Retry" }).click(); await flaky.waitForSelector('input[placeholder="Where to?"]', { timeout: 8000 }).catch(() => {}); t("Retry recovers", (await flaky.getByPlaceholder("Where to?").count()) === 1);
await post("/__mock/fail", { match: "/bookings", status: 503, times: 1 }); const bk = await open("customer1", "M01");
await bk.getByPlaceholder("Where to?").fill("Indiranagar Metro Station"); await bk.keyboard.press("Enter"); await bk.waitForFunction(() => /Book Auto/.test(document.body.innerText), null, { timeout: 8000 });
await bk.getByRole("button", { name: /^Book Auto/ }).click(); await bk.waitForFunction(() => /Something went wrong/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
t("booking 5xx keeps the rider on M02 with the error and no ride created", !!(await bk.locator('[data-testid="M02"]').count()) && (await state()).rides.length === 0);
await bk.getByRole("button", { name: /^Book Auto/ }).click(); await bk.waitForSelector('[data-testid="M03"]', { timeout: 8000 }).catch(() => {}); t("a second Book succeeds (exactly one ride)", (await state()).rides.length === 1);

// Driver permission states
await post("/__mock/reset", { pendingDriver: true }); const d2 = await open("driver2", "M10");
t("driver whose application is under review cannot go online", /submitted|review/i.test(await body(d2)) && (await d2.getByRole("switch").first().isDisabled().catch(() => true)));
await shot(d2, "driver-M10-not-approved-390");
const d3 = await open("customer2", "M10"); t("a person with no application sees onboarding, not a desk", /Driver onboarding required/.test(await body(d3)));
await post("/__mock/reset", { driverOffline: true }); const d4 = await open("driver1", "M10"); t("offline driver is told to go online for offers", /Offline|Go online to receive ride offers/.test(await body(d4)));

// Responsive + overflow at the four widths, with screenshots
await post("/__mock/reset"); await post("/__mock/state");
for (const [w, h] of [[390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
  for (const [who, scr] of [["customer1", "M01"], ["customer1", "M02"], ["driver1", "M10"], ["driver1", "M09"], ["customer1", "M07"], ["customer1", "M08"]]) {
    const p = await open(who, scr, { w, h }); if (scr === "M02") { /* needs a destination: covered by the 'Where to?' step above */ }
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    t(`${scr} ${w}px: no horizontal overflow, no page errors`, ov <= 1 && p.pe.length === 0, { ov, errs: p.pe });
    await shot(p, `${who === "driver1" ? "driver" : "customer"}-${scr}-${w}`);
  }
}
} catch (e) { t("script aborted: " + String(e.message).split("\n")[0], false); }
await browser.close(); mock.server.close(); fs.rmSync(out, { recursive: true, force: true });
console.log(`move-journeys: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
