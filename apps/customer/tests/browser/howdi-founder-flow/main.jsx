import React, { useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import FounderOnboardingHome from "../../../src/v8/founder-flow/FounderOnboardingHome.jsx";
import FounderVibeCommentsLayout from "../../../src/v8/founder-flow/FounderVibeCommentsLayout.jsx";
import FounderStoryWorkflow from "../../../src/v8/founder-flow/FounderStoryWorkflow.jsx";
import "./fixture.css";

const clip = "/tests/browser/howdi-founder-flow/fixture-vibe.mp4";
const storyClip = "/tests/browser/howdi-founder-flow/fixture-story.mp4";
const vibe = { id: "synthetic-vibe-fixture", caption: "Synthetic sample clip for layout review", creator: { name: "Sample creator", username: "sample_creator" }, stats: { comments: 8 } };
const seedComments = [
  { id: "synthetic-1", full_name: "Asha Sample", public_username: "asha_sample", content: "The video remains visible while the discussion is open.", created_at: "2026-11-24T08:00:00Z", reply_count: 3, like_count: 4, liked_by_viewer: false, is_mine: false },
  { id: "synthetic-2", full_name: "Ravi Sample", public_username: "ravi_sample", content: "This is deterministic fixture content, not customer data.", created_at: "2026-11-24T08:01:00Z", reply_count: 0, like_count: 0, liked_by_viewer: false, is_mine: false },
  { id: "synthetic-3", full_name: "Mina Sample", public_username: "mina_sample", content: "Newest and Top map to the existing Vibe sort names.", created_at: "2026-11-24T08:02:00Z", reply_count: 0, like_count: 1, liked_by_viewer: false, is_mine: false },
];
const replies = [
  { id: "synthetic-r1", full_name: "Dev Sample", public_username: "dev_sample", content: "Sample reply in an expandable thread.", created_at: "2026-11-24T08:05:00Z", is_mine: false },
  { id: "synthetic-r2", full_name: "Asha Sample", public_username: "asha_sample", content: "Thread content is also fixture-only.", created_at: "2026-11-24T08:06:00Z", is_mine: false },
];
const savedAudience = { code: `aud_${"a".repeat(32)}`, name: "Close Circle", emoji: "💚", version: 3, memberCount: 3 };

// This small fixture only exercises FounderStoryWorkflow's handoff boundary;
// it does not reproduce Codex's saved-audience CRUD or call an API.
function FixtureAudienceManager({ onSelect, onClose }) {
  return <section className="fixture-audience-manager" role="dialog" aria-label="Synthetic audience selector">
    <h2>Synthetic saved audiences</h2>
    <p>UI adapter fixture · no account service</p>
    <button type="button" onClick={() => onSelect(savedAudience)}>Use 💚 Close Circle · 3 included</button>
    <button type="button" onClick={onClose}>Back to Story</button>
  </section>;
}

function FixtureVideo({ label = "16:9 synthetic video fixture", src = clip }) {
  return <div className="fixture-video"><video id="fixture-video" src={src} controls muted playsInline loop autoPlay aria-label={label}/><span>SYNTHETIC TEST CLIP · NOT A HOWDI VIBE</span></div>;
}

function BrowserFixture() {
  const params = new URLSearchParams(window.location.search);
  const initial = params.get("view") || "welcome";
  const theme = params.get("theme") === "dark" ? "dark" : "light";
  const [view, setView] = useState(initial);
  const [routeNote, setRouteNote] = useState("");
  const commentsRef = useRef(seedComments);
  const storyPublishAttempts = useRef([]);
  const [audienceManagerState, setAudienceManagerState] = useState("error");
  const commentController = useMemo(() => ({
    async loadComments({ sort }) {
      const ordered = [...commentsRef.current].sort((a, b) => sort === "latest" ? String(b.created_at).localeCompare(String(a.created_at)) : String(a.created_at).localeCompare(String(b.created_at)));
      return { comments: ordered, total_count: ordered.length };
    },
    async createComment({ content, parentCommentId }) {
      const item = { id: `synthetic-new-${Date.now()}`, full_name: "Fixture viewer", public_username: "fixture_viewer", content, created_at: new Date().toISOString(), reply_count: 0, is_mine: true };
      commentsRef.current = parentCommentId ? commentsRef.current.map(row => String(row.id) === String(parentCommentId) ? { ...row, reply_count: row.reply_count + 1 } : row) : [item, ...commentsRef.current];
      return { comment_count: commentsRef.current.length };
    },
    async loadReplies() { return { comments: replies, has_more: false }; },
    async likeComment(row) { commentsRef.current = commentsRef.current.map(item => item.id === row.id ? { ...item, liked_by_viewer: !row.liked_by_viewer, like_count: row.like_count + (row.liked_by_viewer ? -1 : 1) } : item); },
    async deleteComment(row) { commentsRef.current = commentsRef.current.filter(item => item.id !== row.id); },
    async reportComment(row) { window.__syntheticSafetyActions = [...(window.__syntheticSafetyActions || []), `report:${row.id}`]; return { reported: true }; },
    async blockAuthor(handle) { window.__syntheticSafetyActions = [...(window.__syntheticSafetyActions || []), `block:${handle}`]; return { blocked: true }; },
    async translateComment(id, language) { return { translation: `Fixture translation for ${id} (${language}); synthetic only.` }; },
    supportsTranslation: true,
    preferredLanguage: "te",
    preferredLanguageName: "Telugu",
  }), []);
  const fixtureSession = { user: { name: "Review fixture", public_username: "review_fixture" } };
  const fixtureSessionScope = { isCurrent: () => true };
  const publishStoryFixture = async payload => {
    storyPublishAttempts.current = [...storyPublishAttempts.current, payload];
    window.__storyPublishPayloads = storyPublishAttempts.current.map(({ audience, audience_list_code, audience_list_version, client_request_key }) => ({ audience, audience_list_code, audience_list_version, client_request_key }));
    if (payload.destination !== "story") return { ok: true };
    if (storyPublishAttempts.current.length === 1) return { ok: false, message: "Synthetic publish interruption; retry is fixture-only." };
    return { status: "success", story: { id: "synthetic-story-record" }, audience_summary: { name: savedAudience.name, emoji: savedAudience.emoji, member_count: savedAudience.memberCount } };
  };

  const selectView = value => { setView(value); setRouteNote(""); };
  return <div className="fixture-app">
    <aside className="fixture-ribbon"><strong>SYNTHETIC VISUAL FIXTURE</strong><span>Local React components · no account API · no real comments · no upload/publish</span></aside>
    <nav className="fixture-switcher" aria-label="Review fixture screens">
      {[["splash", "Splash"], ["welcome", "Welcome"], ["signup", "Sign up"], ["login", "Log in"], ["pillars", "Pillars"], ["companion", "Companion"], ["pass", "Pass"], ["home", "Home"], ["vibe-wide", "16:9 Vibe"], ["vibe-tall", "9:16 Vibe"], ["vibe-mobile", "Mobile comments"], ["vibe-tv", "TV comments"], ["story-quick", "Story Quick Send"], ["story-edit", "Story editor"]].map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => selectView(key)}>{label}</button>)}
    </nav>
    <section className="fixture-surface" id="capture" data-fixture-view={view}>
      {["splash", "welcome", "signup", "login"].includes(view) && <FounderOnboardingHome initialScreen={view} initialTheme={theme} onGuestExplore={() => setRouteNote("Guest exploration handoff requested.")}/>}
      {["pillars", "companion", "pass", "home"].includes(view) && <FounderOnboardingHome initialScreen={view} initialTheme={theme} session={fixtureSession} onOpenNative={area => setRouteNote(`Host route handoff requested: ${area} (fixture only).`)} onRequestSignOut={() => setRouteNote("Sign-out callback requested in visual fixture.")}/>}
      {view.startsWith("vibe-") && <FounderVibeCommentsLayout key={view} layout={view === "vibe-mobile" ? "mobile" : view === "vibe-tv" ? "tv" : view === "vibe-tall" ? "portrait" : "landscape"} theme={theme} vibe={vibe} controller={commentController} player={<FixtureVideo src={view === "vibe-tall" ? storyClip : clip} label={view === "vibe-tall" ? "9:16 synthetic Vibe fixture" : "16:9 synthetic Vibe fixture"}/>} />}
      {(view === "story-quick" || view === "story-edit") && <FounderStoryWorkflow key={view} theme={theme} mode={view === "story-edit" ? "edit" : "quick"} media={{ type: "video/mp4", previewUrl: storyClip, name: "synthetic-test-clip.mp4" }} recipients={[{ id: "fixture-person-1", name: "Review friend", public_username: "fixture_friend" }]} groups={[{ id: "fixture-group-1", name: "Review group", public_username: "fixture_group" }]} sessionReady={view === "story-quick"} sessionScope={fixtureSessionScope} onQuickSend={view === "story-quick" ? publishStoryFixture : undefined} storyAudience={"Everyone"} onStoryAudienceChange={(audience, list) => { window.__storyAudienceSelection = { audience, list: list ? { code: list.code, name: list.name, emoji: list.emoji, version: list.version, memberCount: list.memberCount } : null }; }} renderAudienceManager={props => <FixtureAudienceManager {...props}/>} audienceManagerState={audienceManagerState} audienceManagerMessage="Synthetic saved-audience load failure." onRetryAudienceManager={() => setAudienceManagerState("ready")} />}
      {routeNote && <div className="fixture-route-note" role="status">{routeNote}</div>}
    </section>
  </div>;
}

createRoot(document.getElementById("root")).render(<BrowserFixture/>);
