// Q-012B fixture: mounts the real ConnectHomeV2 with a mocked fetch keyed on the bearer token (A or B). Test-only; no backend.
// Controls: window.__setWho("A"|"B"|null); window.__hold = "A:/api/connect/conversations" holds that response until window.__releaseHeld().
import { createRoot } from "react-dom/client";
import { useState } from "react";
import ConnectHomeV2 from "@src/v8/connect/ConnectHomeV2.jsx";
import ConnectHomeForAccount from "@src/v8/connect/ConnectHomeForAccount.jsx";
import "@src/v8/connect/connect-home-v2.css";
const DATA = {
  A: { convs: [{ id: 101, public_username: "alicesecret", full_name: "Alicesecret Private" }] },
  B: { convs: [{ id: 202, public_username: "bobfriend", full_name: "Bobfriend Visible" }] },
};
const q = new URLSearchParams(location.search);
// mount=direct reproduces the pre-fix App mount (ConnectHomeV2 with no account key); the default is the App mount since Q-012B.
const Mount = q.get("mount") === "direct" ? ConnectHomeV2 : ConnectHomeForAccount; window.__hold = q.get("hold") || null; window.__log = [];
window.fetch = async (url, init = {}) => {
  const u = new URL(url, location.href); const h = init.headers || {}; const tok = h.Authorization || h.authorization || "";
  const who = /tok-A/.test(tok) ? "A" : /tok-B/.test(tok) ? "B" : ""; const p = u.pathname; window.__log.push(`${who || "-"} ${p}`);
  if (window.__hold && window.__hold === `${who}:${p}`) { window.__hold = null; await new Promise((r) => { window.__releaseHeld = r; }); }
  if (window.__delayFor && window.__delayFor === `${who}:${p}`) await new Promise((r) => setTimeout(r, window.__delayMs || 1500));
  let body = { status: "success" };
  if (p === "/api/connect/conversations") body.conversations = who ? DATA[who].convs : [];
  else if (p === "/api/connect/feed") body = { status: "success", posts: [], next: null, more: false };
  else if (p.startsWith("/api/connect/groups-channels")) body.spaces = [];
  else if (p === "/api/connect/stories") body.stories = [];
  else if (p === "/api/connect/live-discovery") body.rooms = [];
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
};
const USERS = { A: { id: 1, public_username: "acct_a", full_name: "Account A" }, B: { id: 2, public_username: "acct_b", full_name: "Account B" } };
function App() {
  const [who, setWho] = useState("A"); window.__setWho = setWho;
  const user = who ? USERS[who] : null;
  return <div data-testid="connect"><Mount apiBase="" user={user} me={user} getAuthHeaders={() => (who ? { Authorization: `Bearer tok-${who}` } : {})} /></div>;
}
createRoot(document.getElementById("root")).render(<App />);
