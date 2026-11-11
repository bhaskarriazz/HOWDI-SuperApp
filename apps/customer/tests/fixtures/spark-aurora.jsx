// Test-only host inputs. No token, browser storage, backend, or provider is used.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import ZenHost from "../../src/v8/zen/ZenHost.jsx";

window.auroraTest = { boundary: "synthetic-A", calls: [], failNavigation: false };
function Fixture() {
  const [auth, setAuth] = useState({ user: { public_username: "synthetic_a", full_name: "Synthetic A" }, sessionBoundary: "synthetic-A", authEpoch: 1, authPhase: "signed_in", authReason: "sign_in" });
  auroraTest.switch = (kind) => {
    auroraTest.boundary = kind === "guest" || kind === "hydrating" ? null : `synthetic-${kind}`;
    flushSync(() => setAuth({ user: auroraTest.boundary ? { public_username: `synthetic_${kind}`, full_name: `Synthetic ${kind}` } : null, sessionBoundary: auroraTest.boundary, authEpoch: auth.authEpoch + 1, authPhase: kind === "hydrating" ? "hydrating" : auroraTest.boundary ? "signed_in" : "signed_out", authReason: kind === "guest" ? "logout" : "sign_in" }));
  };
  auroraTest.revoke = () => { auroraTest.boundary = null; };
  auroraTest.refresh = () => flushSync(() => setAuth({ ...auth, user: { ...auth.user } }));
  return <ZenHost name="spark" {...auth} apiBase="/synthetic-unreachable" getAuthHeaders={() => ({})} isCurrentBoundary={(b) => b === auroraTest.boundary} openZen={(...args) => { if (auroraTest.failNavigation) throw Error("Synthetic navigation unavailable"); auroraTest.calls.push(args); }} openArea={(...args) => auroraTest.calls.push(args)} />;
}
createRoot(document.getElementById("root")).render(<Fixture />);
