// Local-only source-rendered UI fixture. All API content is synthetic and visibly labelled.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import ZenHost from "../../src/v8/zen/ZenHost.jsx";

window.sparkNewsTest = { boundary: "synthetic-A", homeMode: sessionStorage.getItem("spark-news-fixture-mode") || "ready", searchMode: "ready", kisanMode: sessionStorage.getItem("spark-kisan-fixture-mode") || "ready", calls: [], logins: 0, setHomeMode(mode) { this.homeMode = mode; sessionStorage.setItem("spark-news-fixture-mode", mode); } };
function Fixture() {
  const [identity, setIdentity] = useState({ user: { public_username: "fixture_a", full_name: "Synthetic Reader" }, sessionBoundary: "synthetic-A", authEpoch: 1, authPhase: "signed_in", authReason: "sign_in" });
  window.sparkNewsTest.switch = (kind) => {
    const boundary = kind === "guest" ? null : `synthetic-${kind}`;
    window.sparkNewsTest.boundary = boundary;
    flushSync(() => setIdentity({ user: boundary ? { public_username: `fixture_${String(kind).toLowerCase()}`, full_name: `Synthetic ${kind}` } : null, sessionBoundary: boundary, authEpoch: identity.authEpoch + 1, authPhase: boundary ? "signed_in" : "signed_out", authReason: boundary ? "sign_in" : "logout" }));
  };
  return <><div style={{ position: "fixed", zIndex: 20000, top: 4, left: 4, padding: "4px 8px", background: "#ffdf87", color: "#372500", borderRadius: 8, font: "700 10px/1.3 system-ui" }}>LOCAL UI TEST FIXTURE · SYNTHETIC SESSION + CONTENT</div><ZenHost name="spark" {...identity} entry="SP07" apiBase="/__fixture" getAuthHeaders={() => ({ authorization: "Bearer synthetic-session" })} isCurrentBoundary={(boundary) => boundary === window.sparkNewsTest.boundary} requireLogin={() => { window.sparkNewsTest.logins++; }} openRoute={(route, item) => { window.sparkNewsTest.calls.push({ type: "article", route, code: item?.public_key }); }} openZen={(...args) => window.sparkNewsTest.calls.push({ type: "openZen", args })} openArea={(...args) => window.sparkNewsTest.calls.push({ type: "area", args })} /> </>;
}
createRoot(document.getElementById("root")).render(<Fixture />);
