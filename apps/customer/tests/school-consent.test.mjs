import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseSchoolConsentReceipt } from "../src/v8/zen/learn/schoolConsent.mjs";

const expected = { link: "GL-AB12CD", scope: "attendance", granted: false };
const validReceipt = { ...expected, recorded_at: "2026-12-01T10:30:00.000Z" };

test("guardian consent accepts only the matching server receipt", () => {
  assert.deepEqual(parseSchoolConsentReceipt(validReceipt, expected), validReceipt);
});

test("guardian consent rejects mismatched link, scope, decision, or recording time", () => {
  const invalidReceipts = [
    { ...validReceipt, link: "GL-OTHER1" },
    { ...validReceipt, scope: "fees" },
    { ...validReceipt, granted: true },
    { ...validReceipt, recorded_at: "not-a-time" },
    { ...validReceipt, recorded_at: "2026-02-31T10:30:00.000Z" },
    { link: expected.link, scope: expected.scope, granted: expected.granted },
    null,
  ];
  for (const receipt of invalidReceipts) {
    assert.throws(() => parseSchoolConsentReceipt(receipt, expected), (error) => error.code === "INVALID_RESPONSE");
  }
});

test("the guardian control updates local consent only after parsing the receipt", async () => {
  const screen = await readFile(new URL("../src/v8/zen/learn/SchoolScreens.jsx", import.meta.url), "utf8");
  const guardian = screen.slice(screen.indexOf("function ConsentSheet"));
  const receiptCheck = guardian.indexOf("parseSchoolConsentReceipt(await api.setConsent(");
  const localUpdate = guardian.indexOf("setState((s) => ({ ...s, [scope]: granted }))");
  assert.ok(receiptCheck >= 0, "ConsentSheet validates the API receipt");
  assert.ok(localUpdate > receiptCheck, "ConsentSheet updates its checkbox state only after a matching receipt");
  assert.match(guardian, /catch \(e\) \{ setErr\(reason\(e\)\); \}/, "malformed or denied changes remain visible as an error");
});
