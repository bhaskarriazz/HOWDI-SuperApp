// Authenticated browser verification for EDU020 and INS006. The fixture mounts the real ZenHost/Learn routes
// with a synthetic session boundary; only the school membership GET is mocked. No live beta credentials are used.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "../..");
const fixtureRoot = path.join(appRoot, "tests/browser/school-more");
const evidenceDir = process.env.EVIDENCE_DIR;
if (!evidenceDir) throw new Error("EVIDENCE_DIR is required so browser screenshots and results are saved explicitly.");
fs.mkdirSync(evidenceDir, { recursive: true });

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const server = await createServer({
  configFile: false,
  root: fixtureRoot,
  plugins: [react()],
  server: { host: "127.0.0.1", port: 0, strictPort: false, fs: { allow: [appRoot] } },
  logLevel: "warn",
});
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", args: ["--no-sandbox"] });
const widths = (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number);
const results = [];
const errors = [];
const requests = [];
const USER = { public_username: "cw2-school-preview" };
const SPACE = { code: "ORG-CW2-SCHOOL", kind: "school", name: "Synthetic School (browser fixture)", role: "owner", role_label: "Correspondent" };
const check = (name, pass, details = "") => {
  const result = { name, status: pass ? "PASS" : "FAIL", ...(details ? { details } : {}) };
  results.push(result);
  console.log(`${result.status} ${name}${details ? ` — ${details}` : ""}`);
};

try {
  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (error) => errors.push(`[${width}] ${error.message}`));
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const row = { method: request.method(), path: url.pathname, authorization: request.headers().authorization || "", space: request.headers()["x-howdi-space"] || "" };
      requests.push(row);
      if (url.pathname === "/api/v8/org/spaces" && request.method() === "GET") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", spaces: [SPACE] }) });
      }
      return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ status: "error", message: "Not mocked by the preview-only browser fixture." }) });
    });

    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.locator('[data-zen-screen="EDU020"]').waitFor({ state: "attached" });
    const cert = page.locator('[data-zen-screen="EDU020"]');
    await cert.getByRole("group", { name: "School certificate sections" }).waitFor();
    const session = await page.evaluate(() => window.schoolFixture.state());
    check(`[${width}] EDU020 rendered under a live synthetic authenticated session`, session.phase === "signed_in" && session.live && session.user === USER.public_username && Boolean(session.boundary));
    check(`[${width}] school membership request carries session authorization`, requests.some((r) => r.path === "/api/v8/org/spaces" && r.authorization === "Bearer SYNTHETIC-CW2-SCHOOL"));
    check(`[${width}] selected school is stored under this session boundary`, await page.evaluate((b) => localStorage.getItem(`howdi.zen.school.space.v1.session:${b}`), session.boundary) === SPACE.code);
    check(`[${width}] EDU020 certificate/course distinction is visible`, (await cert.innerText()).includes("separate from HOWDI Learn course certificates"));
    check(`[${width}] EDU020 section controls use the approved Zen chips`, await cert.getByRole("group", { name: "School certificate sections" }).evaluate((el) => getComputedStyle(el).display === "flex" && getComputedStyle(el.querySelector("button")).borderRadius === "999px"));
    check(`[${width}] EDU020 has no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(evidenceDir, `EDU020-${width}.png`), fullPage: true });

    await cert.getByLabel("Student admission number").fill("ADM-SYNTH-020");
    await cert.getByRole("button", { name: "Preview request" }).click();
    let certText = await cert.innerText();
    check(`[${width}] EDU020 preview is scoped to the selected school`, certText.includes(`${SPACE.name} · admission ADM-SYNTH-020`));
    check(`[${width}] EDU020 request submission is disabled`, await cert.getByRole("button", { name: "Submit request" }).isDisabled());
    for (const [tab, evidence] of [
      ["Documents", "No school document checklist"],
      ["Review", "No request queue connected"],
      ["Issued copy", "No issued school certificate loaded"],
      ["History", "History unavailable"],
    ]) {
      await cert.getByRole("button", { name: tab, exact: true }).click();
      certText = await cert.innerText();
      check(`[${width}] EDU020 ${tab} tab shows an honest empty state`, certText.includes(evidence));
      if (tab === "Review") check(`[${width}] EDU020 issuance approval is disabled`, await cert.getByRole("button", { name: "Approve request" }).isDisabled());
      if (tab === "Issued copy") check(`[${width}] EDU020 certificate download is disabled`, await cert.getByRole("button", { name: "Download verified certificate" }).isDisabled());
    }

    await page.evaluate(() => {
      window.__schoolGeoCalls = [];
      Object.defineProperty(navigator, "geolocation", { configurable: true, value: {
        getCurrentPosition: (...args) => window.__schoolGeoCalls.push(["getCurrentPosition", args.length]),
        watchPosition: (...args) => window.__schoolGeoCalls.push(["watchPosition", args.length]),
        clearWatch: () => {},
      } });
      window.schoolFixture.show("INS006");
    });
    const transport = page.locator('[data-zen-screen="INS006"]');
    await transport.getByRole("group", { name: "School transport sections" }).waitFor();
    check(`[${width}] INS006 rendered under the same authenticated session`, (await page.evaluate(() => window.schoolFixture.state())).phase === "signed_in");
    check(`[${width}] INS006 says location and driver contact are not used`, (await transport.innerText()).includes("does not request device location or contact a driver"));
    check(`[${width}] INS006 section controls use the approved Zen chips`, await transport.getByRole("group", { name: "School transport sections" }).evaluate((el) => getComputedStyle(el).display === "flex" && getComputedStyle(el.querySelector("button")).borderRadius === "999px"));
    check(`[${width}] INS006 has no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(evidenceDir, `INS006-${width}.png`), fullPage: true });
    await transport.getByLabel("Student admission number").fill("ADM-SYNTH-006");
    await transport.getByRole("button", { name: "Preview request" }).click();
    const transportText = await transport.innerText();
    check(`[${width}] INS006 preview is scoped to the selected school`, transportText.includes(`${SPACE.name} · admission ADM-SYNTH-006`));
    check(`[${width}] INS006 request submission is disabled`, await transport.getByRole("button", { name: "Submit request" }).isDisabled());
    await transport.getByRole("button", { name: "Roster & routes", exact: true }).click();
    check(`[${width}] INS006 does not invent route or vehicle data`, (await transport.innerText()).includes("No route or vehicle data loaded"));
    await transport.getByRole("button", { name: "Safety", exact: true }).click();
    const safetyText = await transport.innerText();
    check(`[${width}] INS006 keeps tracking and emergency dispatch unavailable`, safetyText.includes("No live tracking, emergency dispatch or location sharing is performed"));
    check(`[${width}] INS006 incident reporting stays disabled`, await transport.getByRole("button", { name: "Report a transport incident" }).isDisabled());
    check(`[${width}] INS006 never calls browser geolocation`, (await page.evaluate(() => window.__schoolGeoCalls)).length === 0);
    check(`[${width}] preview interactions send no writes`, requests.every((r) => r.method === "GET"));
    check(`[${width}] certificate and transport previews call no unsupported data endpoints`, requests.every((r) => r.path === "/api/v8/org/spaces"));
    check(`[${width}] no browser page errors`, errors.length === 0, errors.filter((e) => e.startsWith(`[${width}]`)).join(" | "));
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}

const report = { source: "production ZenHost + Learn + EDU020/INS006", auth: "synthetic signed-in session with stable boundary", school: SPACE, widths, results, browserErrors: errors,
  passed: results.filter((r) => r.status === "PASS").length, failed: results.filter((r) => r.status === "FAIL").length,
  requests };
fs.writeFileSync(path.join(evidenceDir, "results.json"), JSON.stringify(report, null, 2));
console.log(`\nEDU020/INS006 authenticated browser verification: ${report.passed}/${results.length} passed, ${report.failed} failed.`);
console.log(`Evidence: ${evidenceDir}`);
if (report.failed || errors.length) process.exitCode = 1;
