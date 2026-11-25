const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
const base = process.env.FIXTURE_BASE || "http://127.0.0.1:48884";
const pillars = [["Connect", "connect", "text=Your people, close by"], ["Shop", "shop", "text=Handmade, nearby"],
  ["Spark", "spark", "text=Ask, discover, prepare."], ["Move", "move", '[data-testid="M01"]'],
  ["Work", "works", '[data-testid="W01"]'], ["Learn", "learn", "text=Learn free. Make at home."]];

async function proof(page, name) {
  if (process.env.PROOF_DIR) await page.screenshot({ path: path.join(process.env.PROOF_DIR, name), timeout: 5000 });
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    const combinations = (process.env.ROOT_WIDTHS?.split(",").map(Number) || [390, 768, 1440])
      .flatMap((width) => ["light", "dark"].map((theme) => ({ width, theme })));
    await Promise.all(combinations.map(async ({ width, theme }) => {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      page.setDefaultTimeout(4000);
      await page.addInitScript(({ style, seen }) => {
        localStorage.setItem("howdiThemeV3", style);
        if (seen) localStorage.setItem("howdiWelcomeSeen", "1");
      }, { style: theme, seen: process.env.ROOT_FRESH !== "1" });
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 503, json: { status: "error", message: "Fixture backend unavailable" } });
        return url.origin === base ? route.continue() : route.abort();
      });
      try {
        const records = [];
        for (const [label, destination, marker] of pillars) {
          try {
            // Reset to the same real native shell entry for each independent click.
            await page.goto(`${base}/?howdiTo=connect`, { waitUntil: "domcontentloaded", timeout: 15000 });
            await page.getByText("Your people, close by", { exact: true }).first().waitFor({ timeout: 12000 });
            const button = page.getByRole("navigation", { name: "HOWDI pillars" }).getByRole("button", { name: label, exact: true });
            await button.waitFor();
            const hit = await button.evaluate((node) => {
              const r = node.getBoundingClientRect();
              const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
              return { x: r.x + r.width / 2, y: r.y + r.height / 2, reachable: node.contains(target), hit: target?.className?.toString() };
            });
            if (!hit.reachable) {
              records.push({ label, outcome: "POINTER_INTERCEPTED", hit });
              continue;
            }
            await page.mouse.click(hit.x, hit.y);
            await page.waitForURL((url) => url.searchParams.get("howdiTo") === destination, { timeout: 4000 });
            const opened = await page.locator(marker).first().waitFor({ timeout: 3500 }).then(() => true, () => false);
            records.push({ label, outcome: opened ? "ENTRY_RENDERED" : "ROUTE_CHANGED_MARKER_NOT_SEEN" });
            if (process.env.ROOT_FRESH === "1" && width === 390 && theme === "light" && label === "Connect" && opened) {
              const next = page.getByRole("navigation", { name: "HOWDI pillars" }).getByRole("button", { name: "Shop", exact: true });
              const overlap = await next.evaluate((node) => {
                const r = node.getBoundingClientRect();
                const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return { x: r.x, y: r.y, width: r.width, height: r.height, hit: hit?.className?.toString(),
                  ancestors: [hit?.parentElement?.className?.toString(), hit?.parentElement?.parentElement?.className?.toString()],
                  reachable: node.contains(hit) };
              });
              records.push({ label: "Connect → Shop", outcome: overlap.reachable ? "SHOP_DOCK_RECEIVES_POINTER" : "POINTER_INTERCEPTED", overlap });
              await proof(page, "connect-mobile-dock-hit-390.png");
            }
          } catch (error) { records.push({ label, outcome: "CHECK_UNRESOLVED", reason: error.message.split("\n")[0] }); }
        }
        // Return to Home via the real global logo from the native route.
        const logo = page.getByRole("link", { name: "HOWDI Home" }).first();
        if (await logo.isVisible()) {
          await logo.click({ noWaitAfter: true }).catch(() => {});
          await page.waitForURL((url) => ["/home", "/auth/login"].includes(url.pathname), { timeout: 4000 }).catch(() => {});
          records.push({ label: "HOWDI logo → Home", outcome: new URL(page.url()).pathname === "/home" ? "HOME_ROUTE" : new URL(page.url()).pathname === "/auth/login" ? "GUEST_SIGN_IN_GATE" : "CHECK_URL", path: new URL(page.url()).pathname });
        }
        console.log(JSON.stringify({ width, theme, category: "browser with unavailable synthetic backend", records }));
      } finally { await page.close(); }
    }));
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exit(1); });
