// Fixture only: actual ZenHost/SP02 with synthetic session boundaries and intercepted API calls.
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import ZenHost from "../../src/v8/zen/ZenHost.jsx";

window.sparkChatTest = { boundary: "A" };
function Fixture() {
  const [session, setSession] = useState({ id: "A", epoch: 1 });
  sparkChatTest.switch = id => {
    sparkChatTest.boundary = id;
    flushSync(() => setSession(s => ({ id, epoch: s.epoch + 1 })));
  };
  return <ZenHost name="spark" user={session.id ? { id: session.id, public_username: `synthetic_${session.id}` } : null}
    sessionBoundary={session.id} authEpoch={session.epoch} authPhase={session.id ? "signed_in" : "signed_out"}
    apiBase="/fixture-api" getAuthHeaders={() => ({ Authorization: `Bearer synthetic-${session.id}` })}
    isCurrentBoundary={b => b === sparkChatTest.boundary} openArea={() => {}} />;
}
createRoot(document.getElementById("root")).render(<Fixture />);
