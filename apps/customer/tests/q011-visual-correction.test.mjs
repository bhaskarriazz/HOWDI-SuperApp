import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const spark = path.join(here, "../src/v8/zen/spark");
const read = (file) => fs.readFileSync(path.join(spark, file), "utf8");

test("P02 uses balanced canonical plan cards and reports missing benefits once", () => {
  const bridge = read("bridge/BridgeParts.jsx");
  const styles = fs.readFileSync(path.join(spark, "spark.css"), "utf8");
  assert.match(bridge, /plansWithoutBenefits/);
  assert.match(bridge, /Benefit details have not been published for/);
  assert.doesNotMatch(bridge, /No benefits are listed for this plan/);
  assert.match(bridge, /className="q011-plan-card"/);
  assert.match(bridge, /Checkout availability/);
  assert.doesNotMatch(bridge, /Membership changes unavailable<\/ZBtn>/);
  assert.match(styles, /@media \(min-width:720px\)\{\.q011-membership-plans\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}\}/);
  assert.match(styles, /\.q011-plan-card\{display:flex;min-width:0;min-height:/);
});

test("P04 status is an API record only and unavailable actions are compact, noninteractive information", () => {
  const plus = read("PlusScreens.jsx");
  assert.match(plus, /SERVER-RETURNED SUBSCRIPTION RECORD/);
  assert.match(plus, /not an entitlement check/);
  assert.match(plus, /q011-management-availability/);
  assert.match(plus, /Upgrade or downgrade/);
  assert.match(plus, /Renewal or cancellation/);
  assert.doesNotMatch(plus, /Renewal unavailable<\/ZBtn>|Cancel unavailable<\/ZBtn>/);
});

test("B03 presents an unavailable price state without disabled adjustment controls", () => {
  const boost = read("BoostScreens.jsx");
  const b03 = boost.slice(boost.indexOf("export function B03"), boost.indexOf("export function B04"));
  assert.match(b03, /PAID AD BUDGET/);
  assert.match(b03, /Pricing unavailable/);
  assert.match(b03, /Requested moderation-review duration/);
  assert.match(b03, /not an ad schedule or paid delivery period/);
  assert.doesNotMatch(b03, /zsp-sq2|ZI\.minus|ZI\.plus|aria-label="Increase budget"|aria-label="Decrease budget"/);
});

test("B05 never implies HPay selection; future payment methods are static and gated", () => {
  const boost = read("BoostScreens.jsx");
  const b05 = boost.slice(boost.indexOf("export function B05"), boost.indexOf("export function B06"));
  const payment = read("bridge/FuturePaymentMethods.jsx");
  assert.match(b05, /FuturePaymentMethods purpose="boost"/);
  assert.doesNotMatch(b05, /Pay with HPay|HPay.*Change/);
  assert.match(payment, /UPI/);
  assert.match(payment, /Cards/);
  assert.match(payment, /Net banking/);
  assert.match(payment, /Razorpay and Cashfree are possible payment adapters/);
  assert.match(payment, /organisation’s own separately approved merchant account/);
  assert.doesNotMatch(payment, /<button|onClick=/);
});

test("checkout preview explains server quote/result flow without synthetic result states", () => {
  const plus = read("PlusScreens.jsx");
  const flow = read("bridge/FuturePaymentMethods.jsx");
  assert.match(plus, /PaymentFlowStatusPreview/);
  assert.doesNotMatch(plus, /SyntheticPaymentState|fixtureState|fake.*receipt/i);
  assert.match(flow, /Verified quote/);
  assert.match(flow, /Pending, success, failure or refund status appears only after a verified provider\/server response/);
  assert.match(flow, /Recurring membership consent needs its own approved provider and backend contract/);
});
