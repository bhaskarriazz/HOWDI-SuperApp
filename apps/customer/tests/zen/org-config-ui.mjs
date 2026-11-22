// Local built-app visual check for CFG001–CFG010.
// Uses synthetic organisation fixtures; it does not verify server persistence or live records.
// Run after `npm run build --workspace apps/customer` with PLAYWRIGHT and CHROME set if needed.
import fs from "node:fs";
import path from "node:path";
import { serve, launch, openApp, zenOnScreen } from "./zlib.mjs";

const BUILD = process.env.BUILD_DIR || "apps/customer/dist";
const OUT = process.env.SHOTS || "docs/handover/HOWDI-R48-CW2-VISUAL-DOMAIN-COMPLETION-20261122/screenshots";
const WIDTHS = (process.env.WIDTHS || "390,768,1280,1440").split(",").map(Number);
const CFG_IDS = Array.from({ length: 10 }, (_, i) => `CFG${String(i + 1).padStart(3, "0")}`);
const IDS = CFG_IDS;
const HOST = { code: "ORG-DEMO", kind: "startup", name: "Example Organisation", role: "owner", role_label: "Owner" };
const USER = { full_name: "Visual Review", public_username: "visual-review" };
const errors = [];
const api = ({ path }) => path === "/api/v8/org/spaces" ? { json: { status: "success", spaces: [HOST] } } : undefined;

async function openAt(browser, baseUrl, width, dark) {
  const app = await openApp(browser, baseUrl, { width, height: width < 600 ? 844 : 1000, user: USER, api, dark });
  app.page.on("pageerror", (e) => errors.push(`${width}/${dark ? "dark" : "light"}: ${e.message}`));
  return app;
}

async function openScreen(page, area, id) {
  await page.evaluate(([a, i]) => { window.location.hash = `zenmod=${a}&zen=${i}`; }, [area, id]);
  await page.locator(`[data-zen-screen="${id}"]`).first().waitFor({ state: "attached", timeout: 5000 });
  await page.waitForTimeout(150);
}

async function captureScreens(browser, baseUrl, widths, dark, ids = IDS) {
  for (const width of widths) {
    const { page, ctx } = await openAt(browser, baseUrl, width, dark);
    try {
      for (const id of ids) {
        await openScreen(page, "home", id);
        const active = await zenOnScreen(page);
        if (!active.includes(`${id.startsWith("CFG") ? "home" : "learn"}:${id}`)) throw new Error(`${id} did not open at ${width}px; visible=${active}`);
        await page.locator(`[data-zen-screen="${id}"] .zk-page`).waitFor({ state: "visible", timeout: 10000 });
        const metrics = await page.locator(`[data-zen-screen="${id}"] .zk-page`).evaluate((el) => ({ viewport: innerWidth, clientWidth: el.clientWidth, scrollWidth: el.scrollWidth, height: el.clientHeight }));
        if (metrics.scrollWidth > metrics.clientWidth + 1) throw new Error(`${id} horizontal overflow ${metrics.scrollWidth}px in ${metrics.clientWidth}px screen at ${width}px viewport`);
        const imagePath = path.join(OUT, `${dark ? "dark" : "light"}`, `${id}-${width}.png`);
        fs.mkdirSync(path.dirname(imagePath), { recursive: true });
        await page.locator(`[data-zen-screen="${id}"] .zk-page`).screenshot({ path: imagePath, animations: "disabled" });
        fs.appendFileSync(path.join(OUT, "visual-results.jsonl"), `${JSON.stringify({ id, width, dark, metrics, visible: true })}\n`);
      }
    } finally { await ctx.close(); }
  }
}

async function tenantDraftBoundary(browser, baseUrl) {
  const twoSpaces = ({ path }) => path === "/api/v8/org/spaces" ? { json: { status: "success", spaces: [HOST, { ...HOST, code: "ORG-DEMO-B", name: "Example Organisation B" }] } } : undefined;
  const { page, ctx } = await openApp(browser, baseUrl, { width: 390, height: 844, user: USER, api: twoSpaces });
  try {
    await openScreen(page, "home", "CFG001");
    await page.getByRole("button", { name: "Example Organisation", exact: true }).click();
    await page.getByRole("button", { name: "Start setup preview" }).click();
    await page.getByRole("radio", { name: /Guided preview/ }).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByText("Select modules for this preview").waitFor();
    const school = page.getByRole("checkbox", { name: /School/ });
    await school.check();
    await page.getByRole("button", { name: "Example Organisation B" }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('input[type="checkbox"]')].every((el) => !el.checked));
    fs.appendFileSync(path.join(OUT, "visual-results.jsonl"), `${JSON.stringify({ id: "CFG-TENANT-BOUNDARY", outcome: "draft cleared after organisation switch" })}\n`);
  } finally { await ctx.close(); }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.rmSync(path.join(OUT, "visual-results.jsonl"), { force: true });
  const server = await serve(BUILD, 0);
  const browser = await launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    await captureScreens(browser, server.url, WIDTHS, false);
    await captureScreens(browser, server.url, [390, 1280], true, ["CFG003", "CFG009"]);
    await tenantDraftBoundary(browser, server.url);
    if (errors.length) throw new Error(`Page errors: ${errors.join(" | ")}`);
    fs.writeFileSync(path.join(OUT, "visual-summary.json"), JSON.stringify({ source: "local build; synthetic organisation fixture", widths: WIDTHS, ids: IDS, darkScreens: ["CFG003", "CFG009"], tenantSwitch: "draft cleared after organisation switch", errors }, null, 2));
    console.log(`PASS | ${IDS.length} setup planner screens at ${WIDTHS.join(", ")}px; dark mode at 390 and 1280px; synthetic tenant-switch check; no page errors or horizontal overflow.`);
  } finally { await browser.close(); await server.close(); }
}

main().catch((error) => { console.error(`FAIL | ${error.message}`); process.exit(1); });
