import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import policy from "../../../backend/admin-route-policy.cjs";
import { holds } from "../src/live.js";
import { supportConsentDeadline, supportViewCurrent, supportViewDeadline } from "../src/screens/support-access-view.mjs";

const source = readFileSync(new URL("../src/screens/SupportAccess.jsx", import.meta.url), "utf8");
const now = Date.UTC(2026, 10, 19, 10);
const expires = now + 5 * 60_000;
const iso = (time) => new Date(time).toISOString();
const code = "SAC-0000000000000001";
const granted = { code, state: "granted", expires_at: iso(expires) };
const view = {
  code,
  boundary: 1,
  view_as: { read_only: true, customer_authorised: true, scopes: ["profile"], expires_at: iso(expires) },
  data: { profile: { name: "Synthetic customer" } },
};

test("Support read and write actions keep separate staff-only grants", () => {
  const base = "/api/admin/support-access";
  for (const [method, path, expected] of [
    ["GET", base, "support.access.read"],
    ["GET", `${base}/${code}/view`, "support.access.read"],
    ["POST", base, "support.access.request"],
    ["POST", `${base}/${code}/end`, "support.access.request"],
  ]) {
    const rule = policy.classify(method, path);
    assert.equal(rule.action, expected);
    assert.equal(rule.staffOnly, true);
  }
  assert.equal(holds([{ action: "support.access.read", scope: "global" }], "support.access.request"), false);
  assert.equal(holds([{ action: "support.access.request", scope: "org:1" }], "support.access.request"), false);
  assert.equal(holds([{ action: "support.access.request", scope: "global" }], "support.access.request"), true);
  assert.match(source, /const canRequest = holds\(grants, "support\.access\.request"\)/);
  assert.match(source, /const send = async \(\) => \{\s*if \(!canWrite \|\| !liveStaff\(\)\) return;/);
  assert.match(source, /const end = \(it\) => \{\s*if \(!canWrite \|\| !liveStaff\(\)/);
});

test("Support consent closes at the earliest valid expiry and never renders an inactive or mismatched request", () => {
  assert.equal(supportConsentDeadline(granted, now), expires);
  assert.equal(supportViewDeadline(view, granted, 1, now), expires);
  assert.equal(supportViewDeadline(view, { ...granted, expires_at: iso(expires - 1) }, 1, now), expires - 1);
  assert.equal(supportViewDeadline({ ...view, view_as: { ...view.view_as, expires_at: iso(expires - 1) } }, granted, 1, now), expires - 1);
  assert.equal(supportViewDeadline(view, granted, 1, expires), null);
  assert.equal(supportViewDeadline(view, granted, null, now), null);
  assert.equal(supportViewDeadline(view, granted, 2, now), null);
  assert.equal(supportViewDeadline(view, { ...granted, code: "other" }, 1, now), null);
  assert.equal(supportViewDeadline(view, undefined, 1, now), null);
  for (const state of ["requested", "revoked", "ended", "declined", "expired"]) {
    assert.equal(supportViewDeadline(view, { ...granted, state }, 1, now), null, state);
  }
  for (const view_as of [null, { ...view.view_as, read_only: false }, { ...view.view_as, customer_authorised: false },
    { ...view.view_as, expires_at: "invalid" }, { ...view.view_as, scopes: "profile" }]) {
    assert.equal(supportViewDeadline({ ...view, view_as }, granted, 1, now), null);
  }
  assert.match(source, /const visibleView = deadline \? view : null;/);
  assert.match(source, /setTimeout\(\(\) => setView/);
  assert.match(source, /\{visibleView && <div data-testid="sa-view">/);
});

test("A pending support view cannot settle after End, another selection, or a staff session change", async () => {
  const request = { code, boundary: 1 };
  let selected = request;
  let liveBoundary = 1;
  assert.equal(supportViewCurrent(selected, request, liveBoundary), true);

  async function settleAfter(change) {
    let finish;
    selected = request;
    liveBoundary = 1;
    const response = new Promise((done) => { finish = done; });
    const pending = response.then(() => supportViewCurrent(selected, request, liveBoundary));
    change();
    finish();
    return pending;
  }

  assert.equal(await settleAfter(() => { selected = null; }), false);
  assert.equal(await settleAfter(() => { selected = { ...request }; }), false);
  assert.equal(await settleAfter(() => { liveBoundary = 2; }), false);
  assert.equal(await settleAfter(() => { liveBoundary = null; }), false);
  assert.match(source, /await call\(`\/api\/admin\/support-access\/\$\{it\.code\}\/view`\);\s*if \(!supportViewCurrent\(/);
  assert.match(source, /if \(selected\.current\?\.code === it\.code\) \{\s*selected\.current = null;\s*setView\(null\);/);
});
