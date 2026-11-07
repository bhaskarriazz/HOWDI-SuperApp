// R2 accessibility regression: ZSheet focus placement, Tab containment, focus restoration, and the Connect
// "More Connect tools" background made inert while the Spaces screen is open. Source-contract checks.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const kit = readFileSync(join(root, "src", "v8", "zen", "ZenKit.jsx"), "utf8");
const app = readFileSync(join(root, "src", "App.jsx"), "utf8");

const start = kit.indexOf("export function ZSheet(");
const end = kit.indexOf("\n}\n", start);
const sheet = kit.slice(start, end);

test("ZSheet moves focus into the sheet on open", () => {
  assert.match(sheet, /sectionRef\.current\?\.contains\(document\.activeElement\)/);
  assert.match(sheet, /first\.focus\?\.\(\{ preventScroll: true \}\)/);
});

test("ZSheet keeps Tab and Shift+Tab inside the top-most sheet only", () => {
  assert.match(sheet, /if \(SHEETS\[SHEETS\.length - 1\] !== me\) return;/);
  assert.match(sheet, /e\.key !== "Tab"/);
  assert.match(sheet, /e\.shiftKey && idx <= 0/);
  assert.match(sheet, /!e\.shiftKey && idx === list\.length - 1/);
});

test("ZSheet restores focus to its opener on close, only if still connected", () => {
  assert.match(sheet, /const opener = typeof document !== "undefined" \? document\.activeElement : null;/);
  assert.match(sheet, /opener\.isConnected/);
  assert.match(sheet, /opener\.focus\(\{ preventScroll: true \}\)/);
});

test("ZSheet keeps its dialog name and Escape behaviour", () => {
  assert.match(sheet, /role="dialog" aria-modal="true" aria-label=\{title\}/);
  assert.match(sheet, /e\.key === "Escape"/);
});

test("Connect background access section is inert while Spaces is open", () => {
  assert.match(app, /className="howdi-connect-access" aria-label="Connect features" inert=\{connectView==="spaces-v2"\}/);
});

test("App.jsx returns focus to the Spaces opener, or the More Connect tools summary, when Spaces closes", () => {
  assert.match(app, /connectSpacesOpenerRef\.current = document\.activeElement/);
  assert.match(app, /document\.querySelector\("\.howdi-connect-access details > summary"\)/);
  assert.match(app, /opener\.isConnected && !opener\.closest\("\[inert\]"\)/);
});
