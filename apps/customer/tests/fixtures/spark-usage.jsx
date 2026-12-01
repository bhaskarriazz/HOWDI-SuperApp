// Test-only Spark usage host. Authentication, API responses and account labels are synthetic.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import ZenHost from "../../src/v8/zen/ZenHost.jsx";

let account = "A";
let epoch = 1;
let boundary = `synthetic-${account}-${epoch}`;
let setFixtureAuth = () => {};

window.sparkUsageTest = {
  switch(next) {
    account = next;
    epoch += 1;
    boundary = account ? `synthetic-${account}-${epoch}` : null;
    flushSync(() => setFixtureAuth(makeAuth()));
  },
  account: () => account,
  boundary: () => boundary,
};

function makeAuth() {
  return {
    user: account ? { public_username: `synthetic_${account}`, full_name: `Synthetic ${account}` } : null,
    sessionBoundary: boundary,
    authEpoch: epoch,
    authPhase: account ? "signed_in" : "signed_out",
    authReason: account ? "sign_in" : "logout",
  };
}

function Fixture() {
  const [auth, setAuth] = useState(makeAuth);
  setFixtureAuth = setAuth;
  return <>
    <style>{".zen-host .zk-page{top:26px!important;}"}</style>
    <div style={{ position: "fixed", zIndex: 2147483647, top: 0, left: 0, right: 0, padding: "5px 10px", textAlign: "center", background: "#fff2bf", color: "#513b00", fontSize: 11, fontWeight: 800, letterSpacing: ".02em" }}>
      SYNTHETIC FIXTURE EVIDENCE — NOT AUTHENTICATED ACCEPTANCE
    </div>
    <ZenHost name="spark" {...auth} apiBase="/synthetic-api" getAuthHeaders={() => ({ Authorization: account ? `Bearer synthetic-${account}` : "" })}
      isCurrentBoundary={(value) => value === boundary} />
  </>;
}

createRoot(document.getElementById("root")).render(<Fixture />);
