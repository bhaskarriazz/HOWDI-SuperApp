import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import { transformWithOxc } from "vite";
import { previewReferralsDisabled, signupReferralCode } from "../src/previewReferrals.js";

const require = createRequire(new URL("../package.json", import.meta.url));
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");

function appFunction(name, context) {
  const start = source.indexOf(`const ${name}`);
  assert.notEqual(start, -1, name);
  const assignment = source.indexOf("=", start);
  const opening = source.indexOf("{", assignment);
  const lineEnd = source.indexOf("\n", opening);
  const oneLineEnd = source.indexOf("};", opening);
  const end = oneLineEnd < lineEnd ? oneLineEnd + 1 : source.indexOf("\n  };", opening) + 4;
  return vm.runInNewContext(`(${source.slice(assignment + 1, end).trim()})`, context);
}

async function renderBoundary(startText, endText, context = {}) {
  const start = source.indexOf(startText);
  assert.notEqual(start, -1, startText);
  const endStart = source.indexOf(endText, start);
  assert.notEqual(endStart, -1, endText);
  const end = endStart + endText.length;
  const jsx = source.slice(start, end).slice(1, -1);
  const { code } = await transformWithOxc(`result = (${jsx});`, "referral-boundary.jsx", { jsx: { runtime: "classic" } });
  const scope = { React, result: null, ...context };
  vm.runInNewContext(code, scope);
  return renderToStaticMarkup(scope.result);
}

test("referral isolation needs strict preview flag and an approved preview hostname", () => {
  for (const hostname of ["beta.howdi.in", "localhost", "127.0.0.1"]) {
    assert.equal(previewReferralsDisabled({ VITE_HOWDI_PREVIEW_REFERRALS_DISABLED: "1" }, { hostname }), true);
    for (const value of [undefined, "", "0", "true", 1]) {
      assert.equal(previewReferralsDisabled({ VITE_HOWDI_PREVIEW_REFERRALS_DISABLED: value }, { hostname }), false);
    }
  }
  for (const hostname of ["howdi.in", "www.howdi.in", "admin.howdi.in", "beta.howdi.in.attacker.invalid"]) {
    assert.equal(previewReferralsDisabled({ VITE_HOWDI_PREVIEW_REFERRALS_DISABLED: "1" }, { hostname }), false);
  }
});

test("preview signup ignores referral attribution while normal signup parsing is unchanged", () => {
  assert.equal(signupReferralCode("?ref=HOWDI-TEST&next=ride", true), "");
  assert.equal(signupReferralCode("?ref=HOWDI-TEST&next=ride", false), "HOWDI-TEST");
  assert.equal(signupReferralCode("?next=ride", false), "");
});

test("all existing referral loaders and action handlers stop before network or browser side effects", async () => {
  const names = ["loadReferralData", "recordReferralShare", "copyReferralLink", "shareReferralLink", "loadReferralCenter", "createReferralCenterInvite", "loadReferralProgram", "copyReferralCode", "createReferralInvite", "createConnectSpaceReferral", "createConnectCreatorInvite", "redeemConnectCreatorInvite"];
  for (const name of names) {
    const context = { PREVIEW_REFERRALS_DISABLED: true, currentUser: { public_username: "synthetic_a" } };
    await appFunction(name, context)({ preventDefault() {} });
  }
  assert.equal(appFunction("getReferralLink", { PREVIEW_REFERRALS_DISABLED: true })(), "");
});

test("normal referral loader still sends the existing authenticated session headers", async () => {
  let called = false;
  const context = {
    PREVIEW_REFERRALS_DISABLED: false,
    currentUser: { public_username: "synthetic_a" },
    SHOP_API_BASE: "https://beta.howdi.in",
    customerSessionHeaders: () => ({ Authorization: "Bearer synthetic-only" }),
    setReferralLoading() {}, setReferralData() {},
    fetch: async (url, options) => {
      called = true;
      assert.equal(url, "https://beta.howdi.in/api/referrals/user/me");
      assert.equal(options.headers.Authorization, "Bearer synthetic-only");
      return { ok: true, json: async () => ({ status: "success" }) };
    },
  };
  await appFunction("loadReferralData", context)();
  assert.equal(called, true);
});

test("preview referral navigation is inert and feature metadata retains unrelated rewards", () => {
  appFunction("openHowdiAccount", { PREVIEW_REFERRALS_DISABLED: true, currentUser: { public_username: "synthetic_a" } })("referrals");
  for (const [name, field, expected] of [
    ["HOWDI_SHOP_V162D", "loyalty", ["Points", "Rewards"]],
    ["HOWDI_LEARN_V163C", "earn", ["Affiliate Earnings", "Learner Rewards", "Creator Settlements"]],
  ]) {
    const start = source.indexOf(`export const ${name}=`);
    assert.notEqual(start, -1);
    const end = source.indexOf("\n};", start) + 3;
    const definition = source.slice(start, end).replace("export ", "");
    const evaluate = (disabled) => JSON.parse(vm.runInNewContext(`${definition};JSON.stringify(${name}.${field})`, { PREVIEW_REFERRALS_DISABLED: disabled }));
    assert.deepEqual(evaluate(true), expected);
    assert.equal(evaluate(false).includes("Referrals"), true);
  }
});

test("actual referral JSX hides profile, creator creation/redemption and space actions in preview", async () => {
  const context = { PREVIEW_REFERRALS_DISABLED: true };
  assert.equal(await renderBoundary('{!PREVIEW_REFERRALS_DISABLED&&<section className="hc106-invites">', '</section>}', context), "");
  assert.equal(await renderBoundary('{!PREVIEW_REFERRALS_DISABLED && <button onClick={createConnectSpaceReferral}>', '</button>}', context), "");
  assert.equal(await renderBoundary('{!PREVIEW_REFERRALS_DISABLED&&connectSpaceReferralCode&&<div className="hc99-referral">', '</div>}', context), "");
  assert.equal(await renderBoundary('{!PREVIEW_REFERRALS_DISABLED&&<article><b>{connectGrowthLoop.referrals||0}', '</article>}', { ...context, connectGrowthLoop: { referrals: null } }), "");
  assert.equal(await renderBoundary('{!PREVIEW_REFERRALS_DISABLED && profileTab === "referrals" && (', '\n                  </div>\n                )}', { ...context, profileTab: "referrals" }), "");
});
