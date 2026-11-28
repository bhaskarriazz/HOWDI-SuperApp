import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PREVIEW_FIXTURES } from "../src/screens/financeStudioFixtures.js";

const ui = await readFile(new URL("../src/screens/FinanceControlStudio.jsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("F01–F06 are reachable within the existing finance permission gate", () => {
  for (const screen of ["F01", "F02", "F03", "F04", "F05", "F06"]) {
    assert.match(ui, new RegExp(`\\["${screen}"`));
  }
  assert.match(app, /finance-pricing"\s*:\s*\{\s*label:\s*"Finance & Commercial",\s*need:\s*"finance\.pricing\.read"/);
  assert.match(ui, /holds\(grants, "finance\.pricing\.draft"\)/);
});

test("all preview fixtures match non-payable Codex DTO safety states", () => {
  assert.equal(PREVIEW_FIXTURES.length, 6);
  for (const fixture of PREVIEW_FIXTURES) {
    assert.equal(fixture.preview.state, "PREVIEW_ONLY", fixture.id);
    assert.equal(fixture.preview.payable, false, fixture.id);
    assert.equal(fixture.preview.finalTotalPaise, null, fixture.id);
    assert.equal(fixture.preview.taxStatus, "LEGAL_TAX_PROFILE_REQUIRED", fixture.id);
    assert.match(fixture.source, /backend\/tests\/finance-strategy-preview/);
  }
});

test("teacher group pricing stays per class while batch display is separately per seat", () => {
  const group = PREVIEW_FIXTURES.find(({ id }) => id === "teacher-group");
  assert.equal(group.preview.product.kind, "TEACHER_GROUP_CLASS");
  assert.equal(group.preview.product.participantCount, 12);
  assert.equal(group.preview.breakdown.serviceSubtotalPaise,
    group.preview.product.unitPricePaise * group.request.units);
  assert.match(ui, /Teacher group class[\s\S]*?unitPricePaise × units[\s\S]*?Participant count is context/);
  assert.match(ui, /Batch \/ workshop \/ doubt session[\s\S]*?unit: "SEAT"[\s\S]*?pricePerSeatPaise × seatCount/);
});

test("dynamic-pricing scope and rental mileage stay clearly local and non-active", () => {
  assert.match(ui, /Location scope · preview only/);
  assert.match(ui, /not an enabled service location or geographic price rule/);
  assert.match(ui, /included mileage allowance \+ excess-distance treatment/);
  assert.match(ui, /local version v1/i);
});

test("rental deposit and potential liability are informational, not subtotal", () => {
  const rental = PREVIEW_FIXTURES.find(({ id }) => id === "move-rental");
  assert.ok(rental.preview.product.refundableDepositPaise > 0);
  assert.ok(rental.preview.product.potentialDamageLiabilityCapPaise > 0);
  assert.notEqual(rental.preview.breakdown.serviceSubtotalPaise,
    rental.preview.product.refundableDepositPaise);
  assert.match(ui, /Refundable deposit · informational, excluded from subtotal/);
  assert.match(ui, /Not held, charged, or authorized/);
});

test("the UI performs no API writes and exposes all financial mutations as unavailable", () => {
  assert.doesNotMatch(ui, /\b(fetch|call|useAct)\s*\(/);
  assert.match(ui, /Save draft · unavailable/);
  assert.match(ui, /Publish · held/);
  assert.match(ui, /Request review · unavailable/);
  assert.match(ui, /Approve · unavailable/);
  assert.match(ui, /Money operations off|MONEY_DISABLED=true/);
});
