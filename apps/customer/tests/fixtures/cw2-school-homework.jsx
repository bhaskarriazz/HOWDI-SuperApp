// Mounted CA08 → STU002 journey fixture. All accounts and API responses are synthetic.
import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { CA08 } from "../../src/v8/zen/learn/SchoolScreens.jsx";
import { STU002 } from "../../src/v8/zen/learn/SchoolMore.jsx";
import "../../src/v8/zen/zen-kit.css";

function Demo() {
  const [account, setAccount] = useState("A");
  const [screen, setScreen] = useState("CA08");
  const [params, setParams] = useState(null);
  const ctx = useMemo(() => ({
    user: { public_username: account === "A" ? "student-a" : "student-b", display_name: `Student ${account}` },
    sessionBoundary: `synthetic-account-${account}`,
    authEpoch: 1,
    requireLogin: () => { window.__signInRequests = (window.__signInRequests || 0) + 1; },
    api: async (path, options = {}) => {
      const response = await fetch(path, {
        method: options.method || "GET",
        headers: { "Content-Type": "application/json", "X-Test-Account": account, ...(options.headers || {}) },
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      let data = {};
      try { data = await response.json(); } catch { /* non-JSON error remains an error below */ }
      if (!response.ok) throw Object.assign(new Error(data.message || "Request failed"), { status: response.status, code: data.code });
      return data;
    },
  }), [account]);
  const go = (id, nextParams) => { setParams(nextParams || null); setScreen(id); };
  const back = () => { window.__backCalls = (window.__backCalls || 0) + 1; setParams(null); setScreen("CA08"); };

  useEffect(() => { window.__switchSyntheticAccount = () => setAccount("B"); return () => { delete window.__switchSyntheticAccount; }; }, []);

  return <>
    {screen === "STU002"
      ? <STU002 ctx={ctx} params={params} back={back} go={go} />
      : <CA08 ctx={ctx} back={back} depth={1} go={go} />}
    <button type="button" aria-label="Switch to synthetic Account B" onClick={() => setAccount("B")}>Switch synthetic account</button>
  </>;
}

const root = createRoot(document.getElementById("root"));
flushSync(() => root.render(<Demo />));
