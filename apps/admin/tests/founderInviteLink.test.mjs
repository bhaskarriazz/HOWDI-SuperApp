import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { clearActivationTokenFromAddressBar } from "../src/founderInviteLink.js";

test("activation token is removed from current URL/history without changing the in-memory token", () => {
  let replacement = null;
  const token = "inv-" + randomBytes(24).toString("hex");
  const location = { hash: `#/activate?token=${token}&lang=en`, pathname: "/", search: "" };
  const history = { state: { keep: true }, replaceState: (...args) => { replacement = args; } };
  assert.equal(clearActivationTokenFromAddressBar(location, history), true);
  assert.deepEqual(replacement, [history.state, "", "/#/activate?lang=en"]);
  assert.equal(location.hash.includes(token), true); // caller keeps the initial route value only in component memory
});

test("non-activation routes and activation URLs without token are unchanged", () => {
  let calls = 0;
  const history = { state: null, replaceState: () => calls++ };
  assert.equal(clearActivationTokenFromAddressBar({ hash: "#/login", pathname: "/", search: "" }, history), false);
  assert.equal(clearActivationTokenFromAddressBar({ hash: "#/activate", pathname: "/", search: "" }, history), false);
  assert.equal(calls, 0);
});
