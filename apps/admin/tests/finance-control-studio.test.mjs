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
  assert.equal(PREVIEW_FIXTURES.length, 7);
  for (const fixture of PREVIEW_FIXTURES) {
    assert.equal(fixture.preview.state, "PREVIEW_ONLY", fixture.id);
    assert.equal(fixture.preview.payable, false, fixture.id);
    assert.equal(fixture.preview.finalTotalPaise, null, fixture.id);
    assert.equal(fixture.preview.taxStatus, "LEGAL_TAX_PROFILE_REQUIRED", fixture.id);
    assert.match(fixture.source, /backend\/tests\/finance-strategy-preview/);
  }
});

test("Finance Studio references the five new commercial domain IDs", () => {
  for (const domain of ["CONNECT_CREATOR", "HOWDI_ACCOUNT", "SPARK_AI", "STUDIO", "BOOST"]) {
    assert.ok(ui.includes(`"${domain}"`), `${domain} is referenced`);
  }
  assert.match(ui, /Creator subscription & Boost[\s\S]*?domains: \["CONNECT_CREATOR", "BOOST"\]/);
  assert.match(ui, /Global account plans[\s\S]*?domains: \["HOWDI_ACCOUNT"\]/);
  assert.match(ui, /AI plans, credit packages & usage[\s\S]*?domains: \["SPARK_AI"\]/);
  assert.match(ui, /Builder, deliverables, templates & royalties[\s\S]*?domains: \["STUDIO"\]/);
});

test("new source-test DTO preserves unknown provider costs as null/unconfigured", () => {
  const fixture = PREVIEW_FIXTURES.find(({ id }) => id === "howdi-account-unconfigured-provider");
  assert.ok(fixture);
  assert.equal(fixture.preview.breakdown.gatewayCostPaise, null);
  assert.equal(fixture.preview.breakdown.knownProviderCostPaise, null);
  assert.equal(fixture.preview.breakdown.gatewayCostBearer, "UNCONFIGURED");
  assert.equal(fixture.preview.breakdown.providerCostStatus, "UNCONFIGURED");
  assert.equal(fixture.preview.breakdown.howdiMarginBeforeTaxPaise, null);
  assert.match(ui, /if \(!Number\.isSafeInteger\(paise\)\) return "Unavailable"/);
  assert.match(ui, /providerCostStatus === "UNCONFIGURED" \|\| breakdown\.gatewayCostBearer === "UNCONFIGURED" \|\| breakdown\.gatewayCostPaise == null/);
  assert.match(ui, /const providerCost = providerCostUnavailable \? null : breakdown\.gatewayCostPaise/);
});

test("preview breakdown keeps fees, commissions, supplier/partner earnings, discounts, and settlement owner distinct", () => {
  for (const text of ["Supplier / teacher gross", "Platform commission", "Partner gross earnings", "Customer fee", "Customer platform fee", "Discount", "Gateway / provider cost", "Partner net before tax"]) {
    assert.ok(ui.includes(text), `${text} has a distinct display row`);
  }
  assert.match(ui, /owns\("customerFeePaise"\)/);
  assert.match(ui, /owns\("discountPaise"\)/);
  assert.match(ui, /Settlement owner proposal/);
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
  assert.doesNotMatch(ui, /\bfetch\s*\(/);
  assert.doesNotMatch(ui, /\bcall\s*\(\s*["'`]/);
  assert.doesNotMatch(ui, /\buseAct\s*\(/);
  assert.match(ui, /Save draft · unavailable/);
  assert.match(ui, /Publish · held/);
  assert.match(ui, /Request review · unavailable/);
  assert.match(ui, /Approve · unavailable/);
  assert.match(ui, /Money operations off|MONEY_DISABLED=true/);
});
