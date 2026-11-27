import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { W09 } from "../../../src/v8/zen/work/ZenWorkWorker.jsx";

const query = new URLSearchParams(location.search);
document.documentElement.dataset.theme = query.get("theme") || "light";
document.body.style.cssText = "margin:0;background:var(--z-page);color:var(--z-ink);";
const root = document.getElementById("root"); root.className = "zk"; root.style.cssText = "box-sizing:border-box;width:100%;max-width:760px;margin:auto;padding:8px";
const fixture = window.workerFixture = { activeBoundary: "worker-session-A", calls: [], pendingA: null, loginRequests: 0 };

const accountData = {
  B: { handle: "fixture_b", application: { status: "draft", name: "Account B Name", city: "B City", pin_code: "500001", radius_km: 5, services: ["SVC-PLUMB"], hours: [], languages: [] }, prefill: {}, options: { services: [{ code: "SVC-PLUMB", name: "Plumbing" }], id_types: [{ key: "AADHAAR", label: "Aadhaar" }] } },
  C: { handle: "fixture_c", application: { status: "submitted", city: "C City", services: ["SVC-PLUMB"], hours: [], languages: [] }, prefill: {}, options: { services: [{ code: "SVC-PLUMB", name: "Plumbing" }], id_types: [] } },
};

function makeCtx(account) {
  const boundary = account === "A" ? "worker-session-A" : account === "B" ? "worker-session-B" : account === "C" ? "worker-session-C" : null;
  const epoch = account === "A" ? 1 : account === "B" ? 2 : account === "C" ? 3 : 4;
  return {
    user: account === "signed-out" ? null : { id: `fixture-${account.toLowerCase()}`, public_username: `fixture_${account.toLowerCase()}` },
    authPhase: boundary ? "signed_in" : "invalid", authEpoch: epoch, sessionBoundary: boundary,
    isLiveInstance: () => Boolean(boundary && fixture.activeBoundary === boundary),
    isCurrentBoundary: (candidate) => Boolean(boundary && candidate === fixture.activeBoundary),
    requireLogin: () => { fixture.loginRequests += 1; },
    api: (path, options = {}) => {
      const method = String(options.method || "GET").toUpperCase();
      fixture.calls.push({ account, path, method });
      if (account === "A" && method === "GET" && path === "/api/v8/works/application") return new Promise((resolve) => { fixture.pendingA = resolve; });
      if (account === "B" && method === "GET" && path === "/api/v8/works/application") return Promise.resolve(accountData.B);
      if (account === "C" && method === "GET" && path === "/api/v8/works/application") {
        if (!fixture.cLoadAttempt) { fixture.cLoadAttempt = 1; return Promise.reject(new Error("Synthetic server unavailable")); }
        return Promise.resolve(accountData.C);
      }
      if (method === "PUT" || method === "POST") return Promise.resolve({ ok: true });
      return Promise.reject(Object.assign(new Error("Unexpected synthetic request"), { status: 404 }));
    },
  };
}

function App() {
  const [account, setAccount] = useState("A");
  const ctx = makeCtx(account);
  const switchTo = (next) => { fixture.activeBoundary = next === "A" ? "worker-session-A" : next === "B" ? "worker-session-B" : next === "C" ? "worker-session-C" : null; setAccount(next); };
  window.switchWorkerFixture = switchTo;
  window.releaseAccountA = () => fixture.pendingA?.({ already_worker: true, handle: "fixture_a", application: { status: "approved" }, options: { services: [], id_types: [] } });
  return <W09 ctx={ctx} back={() => {}} go={() => {}} say={() => {}} setDirty={() => {}} />;
}

createRoot(root).render(<App />);
