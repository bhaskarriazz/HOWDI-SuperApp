// Mounted CA07 Guardian fixture. All accounts, links and API records are synthetic.
import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { CA03, CA04, CA07, CA09 } from "../../src/v8/zen/learn/SchoolScreens.jsx";
import "../../src/v8/zen/zen-kit.css";

function Demo() {
  const [account, setAccount] = useState(new URLSearchParams(window.location.search).get("account") || "A");
  const screen = new URLSearchParams(window.location.search).get("screen") || "CA07";
  const overviewStatus = new URLSearchParams(window.location.search).get("overviewStatus") || "";
  const schoolRole = new URLSearchParams(window.location.search).get("schoolRole") || "admin";
  const activeYear = new URLSearchParams(window.location.search).get("activeYear") || "";
  const structureReadStatus = new URLSearchParams(window.location.search).get("structureReadStatus") || "";
  const ctx = useMemo(() => ({
    user: { public_username: `guardian-${account.toLowerCase()}`, display_name: `Guardian ${account}` },
    sessionBoundary: `synthetic-guardian-account-${account}`,
    authEpoch: 1,
    requireLogin: () => { window.__signInRequests = (window.__signInRequests || 0) + 1; },
    api: async (path, options = {}) => {
      const response = await fetch(path, {
        method: options.method || "GET",
        headers: { "Content-Type": "application/json", "X-Test-Account": account, "X-Test-Overview-Status": overviewStatus, "X-Test-School-Role": schoolRole, "X-Test-Active-Year": activeYear, "X-Test-Structure-Read-Status": structureReadStatus, ...(options.headers || {}) },
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      let data = {};
      try { data = await response.json(); } catch { /* preserve HTTP error status */ }
      if (!response.ok) throw Object.assign(new Error(data.message || "Request failed"), { status: response.status, code: data.code });
      return data;
    },
  }), [account, overviewStatus, schoolRole, activeYear, structureReadStatus]);
  const go = (destination) => { window.__lastSchoolDestination = destination; };
  useEffect(() => {
    window.__switchSyntheticAccount = () => setAccount("B");
    return () => { delete window.__switchSyntheticAccount; };
  }, []);
  if (screen === "CA03") return <CA03 ctx={ctx} back={() => {}} go={go} />;
  if (screen === "CA04") return <CA04 ctx={ctx} back={() => {}} depth={1} go={go} />;
  if (screen === "CA09") return <CA09 ctx={ctx} back={() => {}} go={go} />;
  return <CA07 ctx={ctx} back={() => {}} depth={1} go={go} />;
}

const root = createRoot(document.getElementById("root"));
flushSync(() => root.render(<Demo />));
