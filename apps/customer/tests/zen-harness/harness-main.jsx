// Test harness only (not shipped). Mounts one Zen module with a switchable signed-in account.
// window.__setUser("A" | "B" | "none") simulates an account switch or logout; every API call carries the current account in X-Test-User.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import ZenHost from "../../src/v8/zen/ZenHost.jsx";

const q = new URLSearchParams(window.location.search);
const ACCOUNTS = {
  A: { id: "u-a", full_name: "Asha Rao", public_username: "asha", email: "asha@example.in" },
  B: { id: "u-b", full_name: "Bala Iyer", public_username: "bala", email: "bala@example.in" },
};
const entryParams = q.get("p") ? JSON.parse(q.get("p")) : {};
window.__nav = [];
window.__currentUser = "";

function Root() {
  const [user, setUser] = useState(q.get("u") === "none" ? null : ACCOUNTS[q.get("u") || "A"]);
  window.__setUser = (key) => setUser(key === "none" ? null : ACCOUNTS[key]);
  window.__currentUser = user?.id || "";
  return (
    <ZenHost name={q.get("m")} apiBase="" getAuthHeaders={() => (window.__currentUser ? { "X-Test-User": window.__currentUser } : {})}
      user={user} entry={q.get("s") || undefined} entryParams={entryParams}
      openArea={(...a) => window.__nav.push(a)} openAccount={(...a) => window.__nav.push(["account", ...a])} openZen={(...a) => window.__nav.push(["zen", ...a])}
      requireLogin={() => {}} exit={() => {}} />
  );
}
createRoot(document.getElementById("root")).render(<Root />);
