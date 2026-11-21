import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const screen = await readFile(new URL("../src/screens/MoveOversight.jsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("Move Admin screen uses aggregate read-only endpoint and exposes no trip or money detail", () => {
  assert.match(screen, /useLive\("\/api\/admin\/v8\/rides\/oversight"\)/);
  assert.match(screen, /rides\.read/);
  assert.match(screen, /Production transport remains closed/);
  assert.match(screen, /financial_operations/);
  assert.doesNotMatch(screen, /useAct|\.run\(|method:\s*["'](POST|PUT|PATCH|DELETE)/i);
  assert.doesNotMatch(screen, /(?:data|row)\.(?:customer|driver|pickup|destination|fare|payout|user_id|customer_id|driver_id|ride_code)/i);
});

test("Move overview is mounted under the existing Move Admin navigation item", () => {
  assert.match(app, /"x\/move":\s*\{ label: "Move oversight", need: "rides\.read", C: MoveOversight/);
  assert.match(app, /nav\("x\/move", "Move"\)/);
});
