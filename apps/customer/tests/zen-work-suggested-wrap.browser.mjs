// WRK-DRAFT-R4 focused layout check: in the area picker, the "(suggested)" note sits on its OWN line, in the content column (past
// the radio), instead of being crammed onto the same line as the area label. CSS-only change in zen-work.css (.zw-locpick-opt).
//   PLAYWRIGHT=/abs/playwright/index.mjs node apps/customer/tests/zen-work-suggested-wrap.browser.mjs
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
if (!process.env.PLAYWRIGHT) { console.error("set PLAYWRIGHT to playwright's index.mjs"); process.exit(2); }
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT).href);
const css = readFileSync(new URL("../src/v8/zen/work/zen-work.css", import.meta.url), "utf8");
const rules = css.split("\n").filter((l) => l.includes(".zw-locpick-opt")).join("\n"); // only the rules under test
const page_ = (label) => `<!doctype html><meta charset=utf8><style>:root{--z-soft:#eef;--z-ink:#111;--z-muted:#666;--z-cobalt:#1f5af6}*{box-sizing:border-box}body{margin:0}.zw-locpick-list{border:0;margin:0;padding:0}${rules}</style>
<fieldset class="zw-locpick-list" style="width:100%"><label class="zw-locpick-opt"><input type=radio name=a><span>${label}</span><small> (suggested)</small></label></fieldset>`;
const browser = await chromium.launch({ args: ["--no-sandbox"] });
let pass = 0, fail = 0;
const ok = (n, c, extra = "") => { (c ? pass++ : fail++); console.log(`${c ? "PASS" : "FAIL"} | ${n}${extra ? " | " + extra : ""}`); };
for (const w of [390, 1280]) {
  for (const [kind, label] of [["short label", "Hanamkonda: Nayeem Nagar"], ["long label", "Hanamkonda: Nayeem Nagar, Warangal district headquarters area"]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 700 } }); const page = await ctx.newPage();
    await page.setContent(page_(label));
    const b = await page.evaluate(() => {
      const opt = document.querySelector(".zw-locpick-opt"), span = opt.querySelector("span"), small = opt.querySelector("small"), radio = opt.querySelector("input");
      const r = (e) => { const x = e.getBoundingClientRect(); return { top: Math.round(x.top), bottom: Math.round(x.bottom), left: Math.round(x.left) }; };
      return { span: r(span), small: r(small), radio: r(radio) };
    });
    ok(`${w}px ${kind}: "(suggested)" is on its own line below the label`, b.small.top >= b.span.bottom - 1, `small.top=${b.small.top} span.bottom=${b.span.bottom}`);
    ok(`${w}px ${kind}: the note is in the content column, past the radio (not crammed beside the label text)`, b.small.left > b.radio.left && b.small.top > b.radio.top, `small.left=${b.small.left} radio.left=${b.radio.left}`);
    await ctx.close();
  }
}
await browser.close();
console.log(`\nRESULT: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
