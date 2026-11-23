import { useState } from "react";
import { createRoot } from "react-dom/client";
import HowdiStoriesV8 from "../../../src/components/HowdiStoriesV8.jsx";
import "../../../src/howdi-theme-v8.css";
import "../../../src/v8/v8.css";
import "../../../src/connect-v5-shell.css";

const params = new URLSearchParams(window.location.search);
document.documentElement.dataset.theme = params.get("theme") || "light";
document.body.style.background = "var(--v8-bg, #f6f9ff)";
const boundary = "session-aaaaaaaa-0000-4000-8000-000000000001";
const session = { phase: "signed_in", boundary, handle: "@storytester", isCurrent: () => true };
const user = { id: 42, public_username: "storytester" };
const calls = [];
window.storyFixtureCalls = calls;

const goodMedia = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="640"><defs><linearGradient id="d" x2="1" y2="1"><stop stop-color="#16357a"/><stop offset="1" stop-color="#b050aa"/></linearGradient></defs><path fill="url(#d)" d="M0 0h480v640H0z"/><circle cx="350" cy="160" r="70" fill="#fbd9ae"/><path fill="#0d204f" d="M0 560 170 290l100 135 80-95 130 230v80H0z"/></svg>'
)}`;
const fixtureStories = [
  { id: 11, full_name: "Mira Rao", public_username: "mira", audience: "Everyone", media_data: goodMedia, media_type: "image/svg+xml", content: "A morning on the trail", view_count: 8 },
  { id: 12, full_name: "Anu Shah", public_username: "anu", audience: "Friends", content: "Friends-only Story fixture", reply_count: 2 },
  { id: 13, full_name: "Sam Teja", public_username: "sam", audience: "Everyone", media_data: "data:image/png,broken", media_type: "image/png" },
].map((story) => ({ ...story, created_at: new Date().toISOString() }));

function Fixture() {
  const [stories, setStories] = useState(fixtureStories);
  const [audience, setAudience] = useState("Everyone");
  const [notice, setNotice] = useState("");
  const api = async (path, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ method: options.method || "GET", path, body });
    if (options.method === "POST" && path === "/api/connect/stories") {
      return { story: { id: 14, ...body, mine: true, created_at: new Date().toISOString() } };
    }
    throw new Error("Unexpected fixture request");
  };
  const reply = async (story, text) => {
    calls.push({ method: "POST", path: `/api/connect/stories/${story.id}/reply`, body: { reply: text } });
    const confirmed = calls.filter((call) => call.path.endsWith("/reply")).length > 1;
    setNotice(confirmed ? "Story reply sent." : "Fixture: reply temporarily unavailable.");
    return confirmed;
  };
  return <main className="connect-v5" style={{ maxWidth: 1110, margin: "24px auto", padding: 12 }}>
    <p style={{ color: "var(--v8-muted)", margin: "0 0 10px" }}>HOWDI V5 · synthetic Story fixture</p>
    <HowdiStoriesV8
      stories={stories}
      storiesReady
      initialStoryId={params.get("story")}
      sessionScope={session}
      storyUser={user}
      storyApi={api}
      signedIn
      audience={audience}
      notice={notice}
      onAudience={setAudience}
      onView={(story) => calls.push({ path: `/api/connect/stories/${story.id}/view` })}
      onReact={(story, reaction) => {
        calls.push({ path: `/api/connect/stories/${story.id}/react`, body: { reaction } });
        setStories((items) => items.map((item) => item.id === story.id ? { ...item, viewer_reaction: reaction } : item));
      }}
      onReply={reply}
      onShare={(story) => calls.push({ path: `/api/connect/stories/${story.id}/share` })}
      onStoryPublished={() => { calls.push({ path: "/api/connect/stories", method: "GET" }); }}
    />
  </main>;
}

createRoot(document.getElementById("root")).render(<div className="howdi-app"><Fixture /></div>);
