import React from "react";
import { createRoot } from "react-dom/client";
import MyTimePanel from "../../../src/v8/zen/account/MyTimePanel.jsx";
import MoveChallengesPanel from "../../../src/v8/zen/move/ChallengesPanel.jsx";
import LearnChallengesPanel from "../../../src/v8/zen/learn/ChallengesPanel.jsx";

import WalkingWellnessPanel from "../../../src/v8/zen/move/WalkingWellnessPanel.jsx";

const params = new URLSearchParams(window.location.search);
const app = document.getElementById("root");
document.body.style.cssText = "margin:0;background:var(--z-page);color:var(--z-ink);";
app.className = "zk";
app.style.maxWidth = "560px";
app.style.margin = "0 auto";
app.style.padding = "12px";
app.style.paddingBottom = "calc(20px + env(safe-area-inset-bottom, 0px))";

if (params.get("screen") === "walking" || params.get("screen") === "session") {
  const root = createRoot(app);
  const Panel = params.get("screen") === "walking" ? WalkingWellnessPanel : MyTimePanel;
  let activeSession;
  window.setFixtureSession = (accountKey, sessionEpoch) => {
    const session = accountKey ? { accountKey, sessionEpoch } : null;
    activeSession = session;
    root.render(<Panel accountKey={accountKey} sessionEpoch={sessionEpoch}
      isCurrentSession={() => session !== null && activeSession === session}
      readOnly={params.get("readOnly") === "1"} />);
  };
  window.setFixtureSession("fixture-a", "first");
} else if (params.get("screen") === "challenge") {
  const Panel = params.get("pillar") === "Learn" ? LearnChallengesPanel : MoveChallengesPanel;
  window.__challengeRetries = 0;
  createRoot(app).render(<Panel status={params.get("status") || "unavailable"} onRetry={() => { window.__challengeRetries += 1; }} />);
} else {
  const signedOut = params.get("signedOut") === "1";
  const account = params.get("account") || "fixture-account-a";
  const session = params.get("session") || `fixture-session-${account}`;
  const idleMs = Number(params.get("idleMs") || 1800);
  createRoot(app).render(<MyTimePanel
    accountKey={signedOut ? null : account}
    sessionEpoch={signedOut ? null : session}
    isCurrentSession={() => !signedOut}
    idleMs={idleMs}
  />);
}
