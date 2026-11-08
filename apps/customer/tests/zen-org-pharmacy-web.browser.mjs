// Q-012 Organisation verification, Priority 1 — Pharmacy foundations and Website drafts against a synthetic, capability-aware API (BROWSER-MOCK).
// Rows: MED002 Medicine catalog · MED003 Medicine detail · MED011 Stock and expiry · WEB002 What kind of website? · WEB004 Free template preview ·
// WEB009 Add section · WEB010 Pages & menu · WEB015 SEO & sharing · WEB016 Preview on devices · WEB017 Versions (publishing is off).
// Plan of record: docs/handover/q012-b2-correction/HOWDI-ORG-VERIFICATION-PLAN-CORRECTED-20261108.md. Honesty rows (H): no medicine sale,
// dispensing, prescription or payment control exists on MED screens; no publish, domain or premium-theme control exists on WEB screens —
// asserted absent. Mocked-API evidence only; not acceptance against the real backend; no visual comparison ("Proposal" pill).
//   npm run build && PLAYWRIGHT=<playwright>/index.mjs WIDTHS=<w> DIST=<dist> SHOTS=<dir> node apps/customer/tests/zen-org-pharmacy-web.browser.mjs
import { WIDTHS, open, deep, text, shot, ok, noErrors, noHScroll, json, finish } from "./zen-journey.harness.mjs";
import { SPACE_A, orgApi, headerReport, link } from "./zen-org.harness.mjs";

const A = SPACE_A.code;
const D = {
  "/pharmacy/settings": { rows: [{ branch: "MAIN", name: "Main shop", enabled: true }] },
  "/pharmacy/products": { rows: [{ sku: "PARA-500", name: "Paracetamol", form: "tablet", strength: "500 mg", on_hand: 120, nearest_expiry: "2027-03-01", requires_prescription: false }, { sku: "AMOX-250", name: "Amoxicillin", form: "capsule", strength: "250 mg", on_hand: 30, nearest_expiry: "2026-12-15", requires_prescription: true }] },
  "/pharmacy/product": { item: { sku: "PARA-500", name: "Paracetamol", form: "tablet", strength: "500 mg", manufacturer: "Sample Pharma", storage: "room", stock: [{ branch: "MAIN", on_hand: 120 }], batches: [{ branch: "MAIN", batch_code: "B1", on_hand: 120, expiry_on: "2027-03-01" }] } },
  "/pharmacy/expiry": { rows: [{ sku: "AMOX-250", name: "Amoxicillin", branch: "MAIN", batch_code: "B7", on_hand: 30, expiry_on: "2026-12-15", expired: false }] },
  "/web/sites": { rows: [{ code: "S1", name: "Sample Stores site", kind: "shop", template: "shop-front", theme: "light", pages: 2, versions: 1 }] },
  "/web/preview": { item: { site: { template: "shop-front", theme: "light" }, pages: [{ slug: "home", title: "Home", in_menu: true, sections: [{ heading: "Welcome", body: "Family-run since 1998." }] }, { slug: "about", title: "About", in_menu: false, sections: [] }] } },
  "/web/versions": { rows: [{ number: 1, note: "First draft", created_at: "2026-11-01T05:00:00.000Z" }] },
};
const data = ({ rel, method, body }) => {
  if (method === "GET") return json(D[rel] || { rows: [] });
  if (rel === "/web/pages/update") return json({ code: body?.code, slug: body?.slug, in_menu: body?.in_menu });
  if (rel === "/web/versions/restore") return json({ code: body?.code, restored: body?.number });
  if (rel === "/pharmacy/settings") return json({ branch: body?.branch, enabled: body?.enabled });
  return json({ ok: true }, 201);
};
const PH_VIEW = ["pharm.view"], PH_MANAGE = ["pharm.view", "pharm.manage"], WEB_VIEW = ["web.view"], WEB_EDIT = ["web.view", "web.edit"];
const SELL_WORDS = /\b(sell|dispense|prescribe|checkout|pay now|add to cart|price)\b/i;
const PUBLISH_WORDS = /\b(publish now|go live|buy domain|connect domain|premium)\b/i;
const org = (page, id) => deep(page, `zenmod=home&zen=${id}`, id);
const buttons = async (page, id) => (await page.locator(`[data-testid="${id}"] button`).allInnerTexts()).join(" | ");

for (const W of WIDTHS) {
  // ---- Pharmacy: viewer reads; honesty (no sale control); manager toggles branch view
  { const seen = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ seen, caps: PH_VIEW, data }) });
    await org(page, "MED002"); const t = await text(page, "MED002");
    ok(W, "MED002 pharm.view: Paracetamol (PARA-500) 120 in stock and Amoxicillin marked prescription-only listed; branch 'Pharmacy stock view is on'", /Paracetamol \(PARA-500\)/.test(t) && /120 in stock/.test(t) && /marked as prescription-only/.test(t) && /Pharmacy stock view is on/.test(t));
    ok(W, "MED002 honesty: shield 'stock and catalogue view only … dispensing, sales and payments are not available'; no sell/dispense/pay control among the buttons", /stock and catalogue view only/.test(t) && /sales and payments are not available/.test(t) && !SELL_WORDS.test(await buttons(page, "MED002")));
    await link(page, "MED002", "Turn off").click(); await page.waitForTimeout(500);
    ok(W, "MED002 pharm.view pressing 'Turn off': 403 NOT_ALLOWED in words (settings change needs pharm.manage), one refused write", /Your role cannot do this/.test(await text(page, "MED002")) && writes.filter((x) => x.endsWith("/pharmacy/settings")).length === 1);
    await noHScroll(page, W, "MED002"); await shot(page, W, "MED002-viewer");
    await org(page, "MED003"); await page.locator('[data-testid="MED003"] input').first().fill("PARA-500"); await link(page, "MED003", "Show").click(); await page.waitForTimeout(600);
    const m = await text(page, "MED003");
    ok(W, "MED003 detail for PARA-500: 500 mg · Sample Pharma · Room temperature, stock MAIN 120, batch B1 expires 2027-03-01, 'Selling this medicine is not available.'", /500 mg/.test(m) && /Sample Pharma/.test(m) && /Room temperature/.test(m) && /120 on hand/.test(m) && /B1 · MAIN/.test(m) && /Selling this medicine is not available/.test(m));
    await org(page, "MED011"); const e = await text(page, "MED011");
    ok(W, "MED011 expiry within 90 days: Amoxicillin · B7 · 30 left · expires 2026-12-15; 'Stock comes from Store Operations'", /Amoxicillin · B7/.test(e) && /30 left/.test(e) && /expires 2026-12-15/.test(e) && /Stock comes from Store Operations/.test(e));
    ok(W, "MED011 read asked /pharmacy/expiry with within_days=90", seen.some((s) => s.path.endsWith("/pharmacy/expiry")));
    const h = headerReport(seen, A);
    ok(W, "every Space-scoped call carried X-HOWDI-Space = ORG-AAA111; /spaces carried none", h.scopedOk && h.acctOk, [...h.scopedBad, ...h.acctBad].join(","));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: PH_MANAGE, data }) });
    await org(page, "MED002"); await link(page, "MED002", "Turn off").click(); await page.waitForTimeout(500);
    ok(W, "MED002 pharm.manage 'Turn off': POST /pharmacy/settings {branch, enabled:false} → 'Saved.'; 'Add or update a medicine' form present", writes.filter((x) => x.endsWith("/pharmacy/settings")).length === 1 && /Saved\./.test(await text(page, "MED002")) && /Add or update a medicine/.test(await text(page, "MED002")));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: ["web.view"], data }) });
    await org(page, "MED002"); ok(W, "MED002 without pharm.view: 403 → 'Your role here doesn't include medicines'", /doesn't include medicines/.test(await text(page, "MED002")));
    noErrors(W, errs); await ctx.close(); }

  // ---- Website drafts: viewer reads; honesty (publishing off); editor writes
  { const seen = []; const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ seen, caps: WEB_VIEW, data }) });
    await org(page, "WEB002"); const s = await text(page, "WEB002");
    ok(W, "WEB002 web.view: 'Sample Stores site (S1)' shop · shop-front · light · 2 pages · 1 versions · draft; NoPublish shield", /Sample Stores site \(S1\)/.test(s) && /2 pages · 1 versions · draft/.test(s) && /Nothing is published, no domain is bought or changed/.test(s));
    ok(W, "WEB002 honesty: no publish/go-live/domain/premium control among the buttons", !PUBLISH_WORDS.test(await buttons(page, "WEB002")));
    await noHScroll(page, W, "WEB002"); await shot(page, W, "WEB002-viewer");
    await org(page, "WEB016"); await page.locator('[data-testid="WEB016"] input').first().fill("s1"); await link(page, "WEB016", "Preview").click(); await page.waitForTimeout(600);
    const pv = await text(page, "WEB016");
    ok(W, "WEB016 preview of S1 (code upper-cased): Home · Welcome · 'Family-run since 1998.'; 'Internal preview of a draft (shop-front, light). Not published.'", /Welcome/.test(pv) && /Family-run since 1998/.test(pv) && /Internal preview of a draft \(shop-front, light\)\. Not published\./.test(pv) && seen.some((s) => s.path.endsWith("/web/preview")));
    await org(page, "WEB010"); await page.locator('[data-testid="WEB010"] input').first().fill("S1"); await link(page, "WEB010", "Open").click(); await page.waitForTimeout(600);
    const pg = await text(page, "WEB010");
    ok(W, "WEB010 pages of S1: Home (/home) In menu · 1 sections; About (/about) Not in menu with Remove; 'Add a page' form", /Home \(\/home\)/.test(pg) && /In menu · 1 sections/.test(pg) && /About \(\/about\)/.test(pg) && /Not in menu/.test(pg) && /Add a page/.test(pg));
    await link(page, "WEB010", "Hide from menu").click(); await page.waitForTimeout(500);
    ok(W, "WEB010 web.view pressing 'Hide from menu': 403 NOT_ALLOWED in words (web.edit needed), one refused write", /Your role cannot do this/.test(await text(page, "WEB010")) && writes.filter((x) => x.endsWith("/web/pages/update")).length === 1);
    await org(page, "WEB017"); await page.locator('[data-testid="WEB017"] input').first().fill("S1"); await link(page, "WEB017", "Open").click(); await page.waitForTimeout(600);
    const vs = await text(page, "WEB017");
    ok(W, "WEB017 versions of S1: 'Version 1 · First draft' with Restore; 'Save a version' form; publishing-off shield; no publish control", /Version 1 · First draft/.test(vs) && (await link(page, "WEB017", "Restore").count()) === 1 && /Save a version/.test(vs) && /Nothing is published/.test(vs) && !PUBLISH_WORDS.test(await buttons(page, "WEB017")));
    const h = headerReport(seen, A);
    ok(W, "every Space-scoped call carried X-HOWDI-Space = ORG-AAA111; /spaces carried none", h.scopedOk && h.acctOk, [...h.scopedBad, ...h.acctBad].join(","));
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs, writes } = await open({ width: W, api: orgApi({ caps: WEB_EDIT, data }) });
    await org(page, "WEB010"); await page.locator('[data-testid="WEB010"] input').first().fill("S1"); await link(page, "WEB010", "Open").click(); await page.waitForTimeout(600);
    await link(page, "WEB010", "Hide from menu").click(); await page.waitForTimeout(500);
    ok(W, "WEB010 web.edit 'Hide from menu': POST /web/pages/update {code:S1, slug:home, in_menu:false} → 'Saved.'", writes.filter((x) => x.endsWith("/web/pages/update")).length === 1 && /Saved\./.test(await text(page, "WEB010")));
    await org(page, "WEB004"); const lk = await text(page, "WEB004");
    ok(W, "WEB004 template and theme form (free ones only) with NoPublish shield; Save disabled until the site code is typed", /free ones only/.test(lk) && /Nothing is published/.test(lk) && (await link(page, "WEB004", "Save").isDisabled()));
    await org(page, "WEB009"); ok(W, "WEB009 'Add a section to a page' form (plain text only) with NoPublish shield", /Add a section to a page/.test(await text(page, "WEB009")) && /Nothing is published/.test(await text(page, "WEB009")));
    await org(page, "WEB015"); ok(W, "WEB015 'Search and sharing text' form; Save disabled until the site code is typed", /Search and sharing text/.test(await text(page, "WEB015")) && (await link(page, "WEB015", "Save").isDisabled()));
    await noHScroll(page, W, "WEB015"); await shot(page, W, "WEB015-editor");
    noErrors(W, errs); await ctx.close(); }
  { const { ctx, page, errs } = await open({ width: W, api: orgApi({ caps: ["pharm.view"], data }) });
    await org(page, "WEB002"); ok(W, "WEB002 without web.view: 403 → 'Your role here doesn't include sites'", /doesn't include sites/.test(await text(page, "WEB002")));
    noErrors(W, errs); await ctx.close(); }
}

await finish();
