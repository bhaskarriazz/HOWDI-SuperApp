// Test-only authenticated host. It mounts the production ZenHost and Learn routes with a synthetic,
// stable session boundary; school membership and all network behavior are supplied by the browser test.
import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import "../../../src/v8/v8.css";
import "../../../src/v8/connect/connect.css";
import ZenHost from "../../../src/v8/zen/ZenHost.jsx";

const root = createRoot(document.getElementById("root"));
const USER = { public_username: "cw2-school-preview" };
let boundary = "session-11111111-1111-4111-8111-111111111111";
let epoch = 1;
let entry = "EDU020";
let mounted = true;
let pendingLogout = false;

function render() {
  flushSync(() => root.render(<ZenHost
    key={`learn:${entry}`}
    name="learn"
    entry={entry}
    entryParams={{}}
    user={USER}
    authPhase="signed_in"
    sessionBoundary={boundary}
    authEpoch={epoch}
    authReason="synthetic_browser_fixture"
    isCurrentBoundary={(candidate) => mounted && !pendingLogout && candidate === boundary}
    isGuestRevoked={() => false}
    apiBase={location.origin}
    getAuthHeaders={() => ({ Authorization: "Bearer SYNTHETIC-CW2-SCHOOL" })}
    requireLogin={() => {}}
    openArea={() => {}}
    openZen={() => {}}
    openAccount={() => {}}
    signOut={() => { pendingLogout = true; return Promise.resolve(false); }}
  />));
}

window.schoolFixture = {
  show(id) { entry = id; render(); },
  state() { return { user: USER.public_username, phase: "signed_in", boundary, epoch, live: mounted && !pendingLogout }; },
  unmount() { mounted = false; root.unmount(); },
};

render();
