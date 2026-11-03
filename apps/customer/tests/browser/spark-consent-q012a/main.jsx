// Q-012A fixture: Spark R05 consent across browser tabs. Mounts the REAL R05 and the real account-cache boundary
// (claimAccountCaches / releaseAccountCaches, as App.jsx calls them). Tabs of one browser context share localStorage, so another
// tab's sign-out or sign-in is a real boundary for this tab. Test-only; no backend.
import { createRoot } from "react-dom/client";
import { useState } from "react";
import "../../../src/v8/zen/zen-kit.css";
import { R05, consentGet, consentSet, consentAllows } from "../../../src/v8/zen/spark/states.jsx";
import { claimAccountCaches, releaseAccountCaches } from "../../../src/howdiAccountCache.js";

const USERS = { A: { id: 1, public_username: "acct_a" }, B: { id: 2, public_username: "acct_b" }, C: { id: 3, public_username: "Acct_C" } };
window.__consent = { get: (a) => consentGet(a), set: (a, f, v) => consentSet(a, f, v), allows: (a, f) => consentAllows(a, f) };
window.__boundary = { claim: (h) => claimAccountCaches(h), release: () => releaseAccountCaches() };
window.__dump = () => Object.keys(localStorage).filter((k) => k.startsWith("howdi.zen.spark.consent")).reduce((o, k) => ({ ...o, [k]: localStorage.getItem(k) }), {});

function App() {
  const [who, setWho] = useState(null); const [n, setN] = useState(0);
  // Signs in on THIS tab (claims the device for the account) and shows R05 for it.
  window.__as = (w) => { if (w) claimAccountCaches(USERS[w].public_username); else releaseAccountCaches(); setWho(w); setN((x) => x + 1); };
  const user = who ? USERS[who] : null;
  const ctx = { user, api: async () => ({}), openArea: () => {}, openZen: () => {}, openAccount: () => {}, requireLogin: () => {}, headers: () => ({}), apiBase: "" };
  return <div className="zk" data-testid="spark-tab">{n > 0 && <R05 key={`${who || "guest"}-${n}`} go={() => {}} back={() => {}} say={() => {}} ctx={ctx} params={{ feature: "gift", who: "a friend" }} />}</div>;
}
createRoot(document.getElementById("root")).render(<App />);
