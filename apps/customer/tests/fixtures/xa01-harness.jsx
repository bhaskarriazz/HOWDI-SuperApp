import React, { useCallback, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { XA01 } from "../../src/v8/zen/home/HomeMore.jsx";

function Harness() {
  const [user, setUser] = useState({ id: "account-a", public_username: "alpha" });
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
  const ctx = useMemo(() => ({ user, api }), [user, api]);
  return <>
    <div className="xa01-test-controls"><button type="button" onClick={() => setUser((u) => u?.id === "account-a" ? { id: "account-b", public_username: "beta" } : { id: "account-a", public_username: "alpha" })}>Switch test account</button>
      <button type="button" onClick={() => setUser(null)}>Sign out test account</button></div>
    <XA01 ctx={ctx} go={(route) => { window.__xa01LastRoute = route; }} say={(message) => { window.__xa01LastMessage = message; }} />
  </>;
}

createRoot(document.getElementById("root")).render(<Harness />);
