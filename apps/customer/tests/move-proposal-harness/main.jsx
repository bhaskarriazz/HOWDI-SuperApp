// Test-only harness for PROPOSAL screens (never part of the app). ?state=new | four | six | submitted
import { createRoot } from "react-dom/client";
import { M09OptionB, REQUIRED } from "../../src/v8/zen/move/proposals/M09OptionB.jsx";
window.__calls = []; const f = window.fetch; window.fetch = (...a) => { window.__calls.push(String(a[0])); return f(...a); };
const st = new URLSearchParams(location.search).get("state") || "new";
const props = { new: { have: [] }, four: { have: ["licence", "registration", "insurance", "identity"] }, six: { have: REQUIRED }, submitted: { have: REQUIRED, status: "submitted" } }[st];
createRoot(document.getElementById("root")).render(<M09OptionB {...props} />);
