// Rendered harness for the Connect session-reset correction. Mounts the real ConnectHomeV2 under a host that owns the
// authoritative session boundary. The API is stubbed per bearer token so two accounts can be exercised in one page.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import ConnectHomeV2 from "../../../src/v8/connect/ConnectHomeV2.jsx";

const ACCOUNTS = {
  "tok-a": { boundary: "session-aaaaaaaa-0000-4000-8000-000000000001", user: { public_username: "alice", full_name: "Alice A", username: "alice" } },
  "tok-b": { boundary: "session-bbbbbbbb-0000-4000-8000-000000000002", user: { public_username: "bob", full_name: "Bob B", username: "bob" } },
  // Account A signing in again: same account, a FRESH boundary (the host rotates the boundary on every authentication).
  "tok-a2": { boundary: "session-aaaaaaaa-0000-4000-8000-000000000003", user: { public_username: "alice", full_name: "Alice A", username: "alice" } },
};

const post = (id, who, text) => ({ id, public_username: who, full_name: who, content: text, created_at: new Date().toISOString(), scheduled_for: new Date().toISOString(), profile_image: "" });
const POSTS = {
  "tok-a": { for_you: [post(101, "alice", "ACCOUNT-A-POST")], following: [post(201, "alice", "FOLLOW-A-POST")] },
  "tok-b": { for_you: [post(102, "bob", "ACCOUNT-B-POST")], following: [post(202, "bob", "FOLLOW-B-POST")] },
  "tok-a2": { for_you: [post(101, "alice", "ACCOUNT-A-POST")], following: [post(201, "alice", "FOLLOW-A-POST")] },
};
const GROUPS = {
  "tok-a": [{ id: 11, name: "GROUP-A", joined: true, privacy: "PUBLIC" }, { id: 12, name: "SUGGEST-A", joined: false, privacy: "PUBLIC" }],
  "tok-b": [{ id: 21, name: "GROUP-B", joined: true, privacy: "PUBLIC" }, { id: 22, name: "SUGGEST-B", joined: false, privacy: "PUBLIC" }],
};
GROUPS["tok-a2"] = GROUPS["tok-a"];
const CONVS = {
  "tok-a": [{ id: 31, public_username: "carol", full_name: "CONV-A", last_message: "hi" }],
  "tok-b": [{ id: 41, public_username: "dave", full_name: "CONV-B", last_message: "hi" }],
};
CONVS["tok-a2"] = CONVS["tok-a"];
const STORIES = { "tok-a2": [{ id: 7, public_username: "alice", full_name: "Alice A", highlight: "STORY-A-JOURNEY", media_type: "text", created_at: new Date().toISOString(), mine: true }], "tok-a": [{ id: 7, public_username: "alice", full_name: "Alice A", highlight: "STORY-A-JOURNEY", media_type: "text", created_at: new Date().toISOString(), mine: true }], "tok-b": [] };
// Server-owned muted list per session: account A has muted "mallory"; B and signed-out sessions have none.
const MUTED = { "tok-a": [{ handle: "mallory", name: "Mallory" }], "tok-a2": [{ handle: "mallory", name: "Mallory" }], "tok-b": [] };

// A test may hold a token's feed response open to simulate an abandoned request.
window.__holdFeed = { tok: null };
window.__feedCalls = {};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const url = typeof input === "string" ? input : input.url;
  if (!url.startsWith("/api/")) return realFetch(input, init);
  const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
  const tok = auth.replace(/^Bearer\s+/, "");
  const acct = ACCOUNTS[tok];
  if (url.startsWith("/api/connect/feed")) {
    window.__feedCalls[tok] = (window.__feedCalls[tok] || 0) + 1;
    const tab = new URL(url, location.origin).searchParams.get("tab") === "following" ? "following" : "for_you";
    if (window.__holdFeed.tok === tok && tab === "for_you") await new Promise(() => {}); // abandoned: never settles
    const list = acct ? POSTS[tok][tab] : [];
    return json({ status: "success", posts: list, next_cursor: null, has_more: false });
  }
  if (url.startsWith("/api/connect/groups-channels")) return json({ status: "success", spaces: acct ? GROUPS[tok] : [] });
  if (url.startsWith("/api/connect/conversations")) return json({ status: "success", conversations: acct ? CONVS[tok] : [] });
  if (url.startsWith("/api/connect/stories/muted")) return json({ status: "success", muted: acct ? MUTED[tok] : [] });
  if (url.startsWith("/api/connect/stories")) return json({ status: "success", stories: acct ? STORIES[tok] : [] });
  return json({ status: "success", spaces: [], conversations: [], rooms: [], notifications: [], muted: [] });
};

function Host() {
  // tok: the authoritative session (boundary). userTok: the host user object, which may lag behind the boundary in a test.
  const [session, setSession] = useState(() => (window.__initialSession ? { tok: window.__initialSession, userTok: window.__initialSession } : { tok: null, userTok: null }));
  window.__setSession = (tok, userTok = tok) => setSession({ tok, userTok });
  const acct = session.tok ? ACCOUNTS[session.tok] : null;
  const userAcct = session.userTok ? ACCOUNTS[session.userTok] : null;
  return (
    <ConnectHomeV2
      sessionBoundary={acct ? acct.boundary : null}
      apiBase=""
      getAuthHeaders={() => (session.tok ? { Authorization: `Bearer ${session.tok}` } : {})}
      user={userAcct ? userAcct.user : null}
      me={userAcct ? userAcct.user : null}
      openStoryKey={0}
      onRequireLogin={() => {}}
    />
  );
}

createRoot(document.getElementById("root")).render(<Host />);
