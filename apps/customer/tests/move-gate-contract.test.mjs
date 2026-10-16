// MOVE-409 correction: GET /api/v8/rides/config has four real outcomes. classifyMoveGate (../src/moveGateK9.js)
// must tell them apart so the dock can show an actionable notice for "need_handle" instead of doing nothing, while
// leaving the other three exactly as before. Pure function, no network, no server, no browser.
import assert from "node:assert/strict";
import { classifyMoveGate } from "../src/moveGateK9.js";
let pass = 0; const t = (n, fn) => { fn(); pass += 1; console.log("ok -", n); };
const res = (status, ok) => ({ ok, status });

t("preview on, production gate closed -> ok", () => {
  assert.equal(classifyMoveGate(res(200, true), { preview: true, production_gate: "CLOSED" }), "ok");
});
t("signed out while preview is on -> signin (dock still opens Move; it asks the guest to sign in)", () => {
  assert.equal(classifyMoveGate(res(401, false), { status: "error", code: "SIGN_IN_REQUIRED" }), "signin");
});
t("signed in, preview on, no public @username yet -> need_handle (new: shows the notice, does not silently do nothing)", () => {
  assert.equal(classifyMoveGate(res(409, false), { status: "error", code: "NEED_HANDLE", message: "Choose your public @handle first." }), "need_handle");
});
t("preview disabled -> off, unchanged", () => {
  assert.equal(classifyMoveGate(res(404, false), { status: "error", code: "PREVIEW_DISABLED" }), "off");
});
t("network/fetch failure (no response at all) -> off, unchanged", () => {
  assert.equal(classifyMoveGate(undefined, undefined), "off");
});
t("unexpected payload on an ok response (missing preview/production_gate) -> off, never guessed as available", () => {
  assert.equal(classifyMoveGate(res(200, true), {}), "off");
});
t("409 with a different/unknown code is NOT mistaken for NEED_HANDLE -> off", () => {
  assert.equal(classifyMoveGate(res(409, false), { status: "error", code: "SOMETHING_ELSE" }), "off");
});
t("401 with a different/unknown code is NOT mistaken for SIGN_IN_REQUIRED -> off", () => {
  assert.equal(classifyMoveGate(res(401, false), { status: "error", code: "SOMETHING_ELSE" }), "off");
});

console.log(`move-gate-contract: ${pass} passed`);
