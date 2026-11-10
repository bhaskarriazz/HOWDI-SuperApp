// WRK-DRAFT-R4 focused layout check (CW2 finding 4 corrections): in the area picker, the "(suggested)" note sits on its OWN line,
// aligned exactly under the label (same left edge, in the content column), with NO horizontal page overflow at 390 or 1280px.
//   PLAYWRIGHT=/abs/playwright/index.mjs node apps/customer/tests/zen-work-suggested-wrap.browser.mjs
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
if (!process.env.PLAYWRIGHT) { console.error("set PLAYWRIGHT to playwright's index.mjs"); process.exit(2); }
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT).href);
const css = readFileSync(new URL("../src/v8/zen/work/zen-work.css", import.meta.url), "utf8");
const rules = css.split("\n").filter((l) => l.includes(".zw-locpick-opt") || l.includes(".zw-locpick-list")).join("\n"); // only the rules under test
// a realistic container: the picker list spans the sheet width (no artificial inline width), so overflow is measured honestly
const page_ = (label) => `<!doctype html><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"><style>:root{--z-soft:#eef;--z-ink:#111;--z-muted:#666;--z-cobalt:#1f5af6}*{box-sizing:border-box}html,body{margin:0}body{padding:12px}${rules}</style>
<fieldset class="zw-locpick-list"><legend>Choose your area</legend><label class="zw-locpick-opt"><input type=radio name=a><span>${label}</span><small> (suggested)</small></label></fieldset>`;
const browser = await chromium.launch({ args: ["--no-sandbox"] });
let pass = 0, fail = 0;
const ok = (n, c, extra = "") => { (c ? pass++ : fail++); console.log(`${c ? "PASS" : "FAIL"} | ${n}${extra ? " | " + extra : ""}`); };
for (const w of [390, 1280]) {
  for (const [kind, label] of [["short label", "Hanamkonda: Nayeem Nagar"], ["long label", "Hanamkonda: Nayeem Nagar, Warangal district headquarters area, Telangana"]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 700 } }); const page = await ctx.newPage();
    await page.setContent(page_(label));
    const b = await page.evaluate(() => {
      const opt = document.querySelector(".zw-locpick-opt"), span = opt.querySelector("span"), small = opt.querySelector("small"), radio = opt.querySelector("input");
      const r = (e) => { const x = e.getBoundingClientRect(); return { top: Math.round(x.top), bottom: Math.round(x.bottom), left: Math.round(x.left), right: Math.round(x.right) }; };
      return { span: r(span), small: r(small), radio: r(radio), scrollW: document.documentElement.scrollWidth, winW: window.innerWidth };
    });
    ok(`${w}px ${kind}: "(suggested)" is on its own line below the label`, b.small.top >= b.span.bottom - 1, `small.top=${b.small.top} span.bottom=${b.span.bottom}`);
    ok(`${w}px ${kind}: the note is aligned exactly under the label (same left edge), not under the radio`, b.small.left === b.span.left && b.small.left > b.radio.left, `small.left=${b.small.left} span.left=${b.span.left} radio.left=${b.radio.left}`);
    ok(`${w}px ${kind}: no horizontal page overflow`, b.scrollW <= b.winW, `scrollWidth=${b.scrollW} innerWidth=${b.winW}`);
    ok(`${w}px ${kind}: the note stays within the viewport`, b.small.right <= b.winW, `small.right=${b.small.right} innerWidth=${b.winW}`);
    await ctx.close();
  }
}
await browser.close();
console.log(`\nRESULT: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
