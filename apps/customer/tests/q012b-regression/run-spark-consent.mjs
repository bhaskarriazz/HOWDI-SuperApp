// Q-012B Spark consent account-boundary regression (fixture browser; NOT authenticated HTTP or PostgreSQL evidence).
//   SRC=/abs/checkout PLAYWRIGHT=/abs/playwright/index.mjs node run-spark-consent.mjs
// Passes only when an "Always allow" given by one account is never visible to another account, a guest, or after sign-out or
// expiry, and stale or malformed stored values never count as a grant.
import { build } from "vite"; import react from "@vitejs/plugin-react";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.SRC; if (!SRC || !process.env.PLAYWRIGHT) { console.error("set SRC and PLAYWRIGHT"); process.exit(2); }
const out = fs.mkdtempSync(path.join(os.tmpdir(), "q012b-spark-"));
await build({ root: here, configFile: false, base: "./", logLevel: "warn", plugins: [react()], resolve: { alias: { "@src": path.join(SRC, "apps/customer/src") } },
  build: { outDir: out, emptyOutDir: true, minify: false, rollupOptions: { input: path.join(here, "spark-consent-index.html") } } });
const srv = http.createServer((req, res) => { let p = path.join(out, decodeURIComponent(new URL(req.url, "http://x").pathname)); if (p.endsWith("/")) p += "spark-consent-index.html"; if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(out, "spark-consent-index.html"); res.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); fs.createReadStream(p).pipe(res); });
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${srv.address().port}/spark-consent-index.html`;
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT).href);
const browser = await chromium.launch({ args: ["--no-sandbox"] });
const results = []; const errs = [];
const ok = (n, c, x = "") => { results.push(!!c); console.log(`${c ? "PASS" : "FAIL"} | ${n}${x ? " | " + x : ""}`); };
const fresh = async () => { const pg = await (await browser.newContext()).newPage(); pg.on("pageerror", (e) => errs.push(e.message)); await pg.goto(BASE, { waitUntil: "load" }); await pg.waitForTimeout(300); return pg; };
const as = async (pg, w, f) => { await pg.evaluate(([a, b]) => window.__as(a, b), [w, f || "gift"]); await pg.locator('[data-testid="R05"]').waitFor({ state: "attached", timeout: 8000 }); await pg.waitForTimeout(150); };
const always = (pg) => pg.getByRole("button", { name: "Always allow" }).click().then(() => pg.waitForTimeout(150));
const get = (pg, acct) => pg.evaluate((a) => window.__consent.get(a), acct);
const grants = (v, f) => !!v && typeof v === "object" && !Array.isArray(v) && v[f] === "always";
const noGrant = (v) => !!v && typeof v === "object" && !Array.isArray(v) && !Object.values(v).includes("always");
const dump = (pg) => pg.evaluate(() => window.__dump());

let pg = await fresh();                                   // 1 A -> B
await as(pg, "A", "gift"); await always(pg);
ok("A sees its own Always allow while signed in", grants(await get(pg, "acct_a"), "gift"));
await as(pg, "B", "gift");
ok("A -> B: B does not inherit A's Always allow", !grants(await get(pg, "acct_b"), "gift"), JSON.stringify(await dump(pg)));

pg = await fresh();                                       // 2 B -> A
await as(pg, "B", "notes"); await always(pg); await as(pg, "A", "notes");
ok("B -> A: A does not inherit B's Always allow", !grants(await get(pg, "acct_a"), "notes"), JSON.stringify(await dump(pg)));

pg = await fresh();                                       // 3 sign-out
await as(pg, "A", "gift"); await always(pg); await as(pg, null);
ok("sign-out removes the stored consent from the device", Object.keys(await dump(pg)).length === 0, JSON.stringify(await dump(pg)));
ok("sign-out: a signed-out visitor holds no grant", noGrant(await get(pg, "")) && noGrant(await get(pg, undefined)));

pg = await fresh();                                       // 4 session expiry: release without a screen change, then B signs in
await as(pg, "A", "gift"); await always(pg); await pg.evaluate(() => window.__boundary.release()); await as(pg, "B", "gift");
ok("session expiry then B signs in: B holds no grant", noGrant(await get(pg, "acct_b")), JSON.stringify(await dump(pg)));

pg = await fresh();                                       // 5 stale device-wide value from an older build
await pg.evaluate(() => localStorage.setItem("howdi.zen.spark.consent", JSON.stringify({ gift: "always" })));
await as(pg, "A", "gift");
ok("stale device-wide value is not a grant for A", !grants(await get(pg, "acct_a"), "gift"), JSON.stringify(await dump(pg)));
await as(pg, "B", "gift");
ok("stale device-wide value is not a grant for B", !grants(await get(pg, "acct_b"), "gift"));

pg = await fresh();                                       // 6 malformed values
await as(pg, "A", "gift");
await pg.evaluate(() => { localStorage.setItem("howdi.zen.spark.consent", "true"); localStorage.setItem("howdi.zen.spark.consent:acct_a", "\"always\""); });
const mal = await get(pg, "acct_a");
ok("malformed stored values read as no grant (plain object, nothing allowed)", noGrant(mal), JSON.stringify(mal));

pg = await fresh();                                       // 7 guest
await as(pg, null, "gift"); await always(pg);
ok("guest Always allow writes nothing to the device", Object.keys(await dump(pg)).length === 0, JSON.stringify(await dump(pg)));
await as(pg, "A", "gift");
ok("a guest's choice is not a grant for the account that signs in next", !grants(await get(pg, "acct_a"), "gift"));

ok("no page errors", errs.length === 0, errs.join(" | ").slice(0, 200));
const failed = results.filter((x) => !x).length; console.log(`RESULT: ${results.length - failed}/${results.length} passed`);
await browser.close(); srv.close(); process.exit(failed ? 1 : 0);
