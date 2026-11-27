import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import ZenMove from "../../../src/v8/zen/move/ZenMove.jsx";

const query = new URLSearchParams(location.search);
document.documentElement.dataset.theme = query.get("theme") || "light";
document.body.style.cssText = "margin:0;background:var(--z-page);color:var(--z-ink);";
const root = document.getElementById("root"); root.className = "zk"; root.style.cssText = "box-sizing:border-box;width:100%;max-width:760px;margin:auto;padding:8px";

const fixture = window.movePartnerFixture = { activeBoundary: "move-A", calls: [], ridesPending: {}, failNext: new Set() };
const blankSummary = { count: 0, items: [], truncated: false };
const baseApp = (account, state = "draft") => ({
  code: `RA-${account}123456`, handle: `fixture_${account.toLowerCase()}`, vehicle_class: "Auto", zone: `${account} Zone`, state,
  reason: state === "info_requested" ? "Please add a clearer licence image." : "", available: false, eligible_now: state === "approved",
  details: { plate: account === "A" ? "AA01AA1111" : account === "B" ? "BB02BB2222" : "CC03CC3333", licence_until: "2027-12-31T00:00:00.000Z", permit_until: "2027-12-31T00:00:00.000Z", insurance_until: "2027-12-31T00:00:00.000Z", age_confirmed: true, declaration: true },
  document_kinds: state === "draft" ? ["identity"] : ["identity", "licence", "registration", "permit", "insurance", "safety"],
});
fixture.apps = { A: baseApp("A"), B: baseApp("B"), C: baseApp("C", "submitted"), D: baseApp("D", "approved") };

function makeContext(account) {
  const boundary = account === "signed-out" ? null : `move-${account}`;
  const epoch = { A: 1, B: 2, C: 3, D: 4, "signed-out": 5 }[account] || 6;
  return {
    user: boundary ? { id: `synthetic-${account}`, public_username: `fixture_${account.toLowerCase()}` } : null,
    authPhase: boundary ? "signed_in" : "signed_out", authEpoch: epoch, sessionBoundary: boundary,
    isLiveInstance: () => Boolean(boundary && fixture.activeBoundary === boundary),
    isCurrentBoundary: (candidate) => Boolean(boundary && candidate === fixture.activeBoundary),
    requireLogin: () => { fixture.loginRequested = true; },
    api: (path, options = {}) => {
      const method = String(options.method || "GET").toUpperCase();
      fixture.calls.push({ account, path, method, body: options.body });
      if (fixture.failNext.has(account) && path === "/api/v8/rides" && method === "GET") {
        fixture.failNext.delete(account);
        return Promise.reject(Object.assign(new Error("Synthetic Move service error"), { status: 503 }));
      }
      if (path === "/api/v8/rides/config" && method === "GET") return Promise.resolve({ zone: `${account} Zone`, classes: ["Auto", "Cab"], modes: [], preview: false });
      if (path === "/api/v8/rides/active" || path === "/api/v8/move/requests/active") return Promise.resolve(blankSummary);
      if (path === "/api/v8/rides" && method === "GET") {
        const value = { applications: fixture.apps[account] ? [structuredClone(fixture.apps[account])] : [], rides: [], offers: [] };
        return fixture.ridesPending[account] ? new Promise((resolve) => { fixture.ridesPending[account] = { resolve, value }; }) : Promise.resolve(value);
      }
      if (path === "/api/v8/rides/application" && method === "PUT") {
        const prior = fixture.apps[account] || baseApp(account);
        const updated = { ...prior, vehicle_class: options.body.vehicle_class, details: { ...prior.details, ...options.body }, state: "draft" };
        fixture.apps[account] = updated;
        return Promise.resolve({ application: structuredClone(updated) });
      }
      const document = path.match(/^\/api\/v8\/rides\/applications\/(RA-[A-E]123456)\/document$/);
      if (document && method === "POST") {
        const app = fixture.apps[account];
        if (!app || app.code !== document[1] || !["identity", "licence", "registration", "permit", "insurance", "safety"].includes(options.body?.kind)) return Promise.reject(Object.assign(new Error("Document could not be saved."), { status: 400 }));
        app.document_kinds = [...new Set([...app.document_kinds, options.body.kind])];
        return Promise.resolve({ saved: true });
      }
      const submit = path.match(/^\/api\/v8\/rides\/applications\/(RA-[A-E]123456)\/submit$/);
      if (submit && method === "POST") {
        const app = fixture.apps[account];
        if (!app || app.code !== submit[1]) return Promise.reject(Object.assign(new Error("Application not found."), { status: 404 }));
        if (app.document_kinds.length < 6) return Promise.reject(Object.assign(new Error("Provide all six required documents."), { status: 400 }));
        app.state = "submitted"; app.available = false;
        return Promise.resolve({ state: "submitted" });
      }
      return Promise.reject(Object.assign(new Error("Unexpected synthetic Move request."), { status: 404 }));
    },
  };
}

function App() {
  const [account, setAccount] = useState("A");
  const ctx = makeContext(account);
  window.switchMoveAccount = (next) => {
    fixture.activeBoundary = next === "signed-out" ? null : `move-${next}`;
    setAccount(next);
  };
  window.releaseMoveRides = (who) => fixture.ridesPending[who]?.resolve(fixture.ridesPending[who].value);
  return <ZenMove ctx={ctx} />;
}

createRoot(root).render(<App />);
