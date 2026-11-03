// Q-012B fixture: Spark consent account boundary. Mounts the REAL R05 (Spark asks first) and the real account-cache boundary
// (claimAccountCaches / releaseAccountCaches, as App.jsx calls them). Test-only; no backend. Source checkout = the @src alias.
// The account-scoped contract the checks expect: consentGet(account) and consentSet(account, feature, value), account = the
// signed-in public username; no account = no grant and no write. Older code ignores the argument, which is what the checks expose.
import { createRoot } from "react-dom/client";
import { useState } from "react";
import "@src/v8/zen/zen-kit.css";
import { R05, consentGet, consentSet } from "@src/v8/zen/spark/states.jsx";
import { claimAccountCaches, releaseAccountCaches } from "@src/howdiAccountCache.js";

const USERS = { A: { id: 1, public_username: "acct_a", full_name: "Asha Rao" }, B: { id: 2, public_username: "acct_b", full_name: "Bilal Khan" } };
window.__consent = { get: (account) => consentGet(account), set: (account, f, v) => consentSet(account, f, v) };
window.__boundary = { claim: (h) => claimAccountCaches(h), release: () => releaseAccountCaches() };
window.__dump = () => Object.keys(localStorage).filter((k) => k.startsWith("howdi.zen.spark.consent")).reduce((o, k) => ({ ...o, [k]: localStorage.getItem(k) }), {});

function App() {
  const [who, setWho] = useState(null); const [feature, setFeature] = useState("gift"); const [n, setN] = useState(0);
  window.__as = (w, f) => { if (w) claimAccountCaches(USERS[w].public_username); else releaseAccountCaches(); setWho(w); setFeature(f || "gift"); setN((x) => x + 1); };
  const user = who ? USERS[who] : null;
  const ctx = { user, api: async () => ({}), openArea: () => {}, openZen: () => {}, openAccount: () => {}, requireLogin: () => {}, headers: () => ({}), apiBase: "" };
  return <div className="zk" data-testid="spark-consent">{n > 0 && <R05 key={`${who || "guest"}-${n}`} go={() => {}} back={() => {}} say={() => {}} ctx={ctx} params={{ feature, who: "a friend" }} />}</div>;
}
createRoot(document.getElementById("root")).render(<App />);
