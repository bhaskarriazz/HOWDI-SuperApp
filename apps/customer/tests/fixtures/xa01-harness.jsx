import React, { useCallback, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { XA01 } from "../../src/v8/zen/home/HomeMore.jsx";

function Harness() {
  const [user, setUser] = useState({ id: "account-a", public_username: "alpha" });
  // Match ZenHost's live session contract so sessionRequests allows authenticated test reads
  // and retained Account A contexts are rejected immediately after switching to Account B.
  window.__xa01ActiveAccount = user?.id || null;
  const api = useCallback(async (path, options = {}) => {
    const response = await fetch(path, {
      method: options.method || "GET",
      headers: { "Content-Type": "application/json" },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
    const data = await response.json();
    if (!response.ok || data.status === "error") throw Object.assign(new Error(data.message || "Request failed"), { status: response.status });
    return data;
  }, []);
  const ctx = useMemo(() => {
    const sessionBoundary = user ? `fixture-session:${user.id}` : null;
    return {
      user, api,
      authPhase: user ? "signed_in" : "signed_out",
      authEpoch: user?.id || "guest",
      sessionBoundary,
      isLiveInstance: () => Boolean(user && window.__xa01ActiveAccount === user.id),
      isCurrentBoundary: (boundary) => Boolean(user && window.__xa01ActiveAccount === user.id && boundary === sessionBoundary),
      isLiveGuest: () => window.__xa01ActiveAccount === null,
    };
  }, [user, api]);
  return <>
    <div className="xa01-test-controls" style={{ position: "fixed", zIndex: 9999, top: 0, left: 0 }}><button type="button" onClick={() => setUser((u) => u?.id === "account-a" ? { id: "account-b", public_username: "beta" } : { id: "account-a", public_username: "alpha" })}>Switch test account</button>
      <button type="button" onClick={() => setUser(null)}>Sign out test account</button></div>
    <XA01 ctx={ctx} go={(route) => { window.__xa01LastRoute = route; }} say={(message) => { window.__xa01LastMessage = message; }} />
  </>;
}

createRoot(document.getElementById("root")).render(<Harness />);
