// Test harness only (not shipped). Mounts one Zen module with a switchable signed-in account.
// window.__setUser("A" | "B" | "none") simulates an account switch or logout; every API call carries the current account in X-Test-User.
// ?shape=server passes the account to ZenHost exactly as sign-in responses do: no internal id (Q-012B). The harness still names the
// account in X-Test-User, standing in for the bearer token, which the app keeps outside the user object.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import ZenHost from "../../src/v8/zen/ZenHost.jsx";

const q = new URLSearchParams(window.location.search);
const ACCOUNTS = {
  A: { id: "u-a", full_name: "Asha Rao", public_username: "asha", email: "asha@example.in" },
  B: { id: "u-b", full_name: "Bala Iyer", public_username: "bala", email: "bala@example.in" },
};
// One object per account (stable identity across renders, as the app's currentUser is).
const SHAPED = q.get("shape") === "server" ? Object.fromEntries(Object.entries(ACCOUNTS).map(([k, { id, ...rest }]) => [k, rest])) : ACCOUNTS;
const entryParams = q.get("p") ? JSON.parse(q.get("p")) : {};
window.__nav = [];
window.__currentUser = "";

function Root() {
  const [acct, setAcct] = useState(q.get("u") === "none" ? "" : (q.get("u") || "A"));
  window.__setUser = (key) => setAcct(key === "none" ? "" : key);
  const user = acct ? SHAPED[acct] : null;
  window.__currentUser = acct ? ACCOUNTS[acct].id : "";
  return (
    <ZenHost name={q.get("m")} apiBase="" getAuthHeaders={() => (window.__currentUser ? { "X-Test-User": window.__currentUser } : {})}
      user={user} entry={q.get("s") || undefined} entryParams={entryParams}
      openArea={(...a) => window.__nav.push(a)} openAccount={(...a) => window.__nav.push(["account", ...a])} openZen={(...a) => window.__nav.push(["zen", ...a])}
      requireLogin={() => {}} exit={() => {}} />
  );
}
createRoot(document.getElementById("root")).render(<Root />);
