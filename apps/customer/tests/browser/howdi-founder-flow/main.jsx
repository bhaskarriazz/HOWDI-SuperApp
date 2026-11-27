import React, { useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import FounderOnboardingHome from "../../../src/v8/founder-flow/FounderOnboardingHome.jsx";
import FounderVibeCommentsLayout, { FounderVibeCommentsPanel } from "../../../src/v8/founder-flow/FounderVibeCommentsLayout.jsx";
import FounderStoryWorkflow from "../../../src/v8/founder-flow/FounderStoryWorkflow.jsx";
import HowdiStoriesV8 from "../../../src/components/HowdiStoriesV8.jsx";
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
const connectSeedComments = [
  { id: "synthetic-connect-1", full_name: "Asha Sample", public_username: "asha_sample", content: "A source-backed Connect comment fixture.", created_at: "2026-11-24T08:00:00Z", reply_count: 1, like_count: 2, liked_by_viewer: false, is_mine: false },
  { id: "synthetic-connect-r1", parent_comment_id: "synthetic-connect-1", full_name: "Ravi Sample", public_username: "ravi_sample", content: "A threaded reply fixture.", created_at: "2026-11-24T08:01:00Z", reply_count: 0, like_count: 0, liked_by_viewer: false, is_mine: false },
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
  const connectCommentsRef = useRef(connectSeedComments);
  const connectCommentDraftsRef = useRef(new Map());
  const [connectCommentsOpen, setConnectCommentsOpen] = useState(false);
  const [fixtureAccount, setFixtureAccount] = useState("account-a");
  const storyPublishAttempts = useRef([]);
  const storyInteractionAttempts = useRef([]);
  const [audienceManagerState, setAudienceManagerState] = useState("error");
  const commentController = useMemo(() => ({
    commentsAllowed: true,
    async loadComments({ sort }) {
      const ordered = [...commentsRef.current].sort((a, b) => sort === "latest" ? String(b.created_at).localeCompare(String(a.created_at)) : String(a.created_at).localeCompare(String(b.created_at)));
      return { comments: ordered, total_count: ordered.length, allowComments: true };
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
  const connectCommentController = useMemo(() => ({
    maxCommentLength: 1000,
    suppressListCount: true,
    commentsAllowed: true,
    async loadComments({ parentId, cursor }) {
      const rows = connectCommentsRef.current.filter(row => String(row.parent_comment_id || "") === String(parentId || ""));
      return { comments: rows.filter(row => !cursor || Number(String(row.id).replace(/\D/g, "")) > Number(String(cursor).replace(/\D/g, ""))), total_count: rows.length, has_more: false, next_cursor: null };
    },
    async loadReplies({ parentId }) { return { comments: connectCommentsRef.current.filter(row => String(row.parent_comment_id || "") === String(parentId)) }; },
    async createComment({ content, parentCommentId }) {
      const item = { id: `synthetic-connect-new-${Date.now()}`, parent_comment_id: parentCommentId || null, full_name: "Fixture viewer", public_username: "fixture_viewer", content, created_at: new Date().toISOString(), reply_count: 0, like_count: 0, liked_by_viewer: false, is_mine: true };
      connectCommentsRef.current = parentCommentId
        ? connectCommentsRef.current.map(row => String(row.id) === String(parentCommentId) ? { ...row, reply_count: Number(row.reply_count || 0) + 1 } : row).concat(item)
        : [item, ...connectCommentsRef.current];
      return { comment: item, comment_count: connectCommentsRef.current.filter(row => !row.is_deleted).length };
    },
    async likeComment(row) {
      const liked = !row.liked_by_viewer;
      const like_count = Math.max(0, Number(row.like_count || 0) + (liked ? 1 : -1));
      connectCommentsRef.current = connectCommentsRef.current.map(item => item.id === row.id ? { ...item, liked_by_viewer: liked, like_count } : item);
      return { liked, like_count };
    },
    async updateComment({ comment, content }) {
      const updated = { ...comment, content, edited_at: new Date().toISOString() };
      connectCommentsRef.current = connectCommentsRef.current.map(item => item.id === comment.id ? updated : item);
      return { comment: updated };
    },
    async deleteComment(row) {
      connectCommentsRef.current = connectCommentsRef.current.map(item => item.id === row.id ? { ...item, content: "", is_deleted: true } : item);
      return { deleted: true, comment_count: connectCommentsRef.current.filter(item => !item.is_deleted).length };
    },
    async blockAuthor() { return { blocked: true }; },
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
  const closeConnectFixtureComments = () => {
    setConnectCommentsOpen(false);
    requestAnimationFrame(() => document.querySelector("[data-connect-comments-opener]")?.focus());
  };
  return <div className={`fixture-app${view === "connect-comments" ? " fixture-comments-review" : ""}${view === "connect-story" ? " fixture-story-review" : ""}${theme === "dark" ? " fixture-theme-dark" : ""}`}>
    <aside className="fixture-ribbon"><strong>SYNTHETIC VISUAL FIXTURE</strong><span>Local React components · no account API · no real comments · no upload/publish</span></aside>
    <nav className="fixture-switcher" aria-label="Review fixture screens">
      {[["splash", "Splash"], ["welcome", "Welcome"], ["signup", "Sign up"], ["login", "Log in"], ["pillars", "Pillars"], ["companion", "Companion"], ["pass", "Pass"], ["home", "Home"], ["vibe-wide", "16:9 Vibe"], ["vibe-tall", "9:16 Vibe"], ["vibe-mobile", "Mobile comments"], ["vibe-tv", "TV comments"], ["story-quick", "Story Quick Send"], ["story-edit", "Story editor"]].map(([key, label]) => <button type="button" key={key} aria-pressed={view === key} onClick={() => selectView(key)}>{label}</button>)}
    </nav>
    <section className="fixture-surface" id="capture" data-fixture-view={view}>
      {["splash", "welcome", "signup", "login"].includes(view) && <FounderOnboardingHome initialScreen={view} initialTheme={theme} onGuestExplore={() => setRouteNote("Guest exploration handoff requested.")}/>}
      {["pillars", "companion", "pass", "home"].includes(view) && <FounderOnboardingHome initialScreen={view} initialTheme={theme} session={fixtureSession} onOpenNative={area => setRouteNote(`Host route handoff requested: ${area} (fixture only).`)} onRequestSignOut={() => setRouteNote("Sign-out callback requested in visual fixture.")}/>}
      {view.startsWith("vibe-") && <FounderVibeCommentsLayout key={view} layout={view === "vibe-mobile" ? "mobile" : view === "vibe-tv" ? "tv" : view === "vibe-tall" ? "portrait" : "landscape"} theme={theme} vibe={vibe} controller={commentController} player={<FixtureVideo src={view === "vibe-tall" ? storyClip : clip} label={view === "vibe-tall" ? "9:16 synthetic Vibe fixture" : "16:9 synthetic Vibe fixture"}/>} />}
      {view === "connect-comments" && <>
        <article className="fixture-connect-post" aria-label="Synthetic Connect post">
          <small>SYNTHETIC CONNECT POST · FIXTURE ONLY</small>
          <p>A local review post for exercising the existing comments component.</p>
          <div><button type="button" data-connect-comments-opener onClick={() => setConnectCommentsOpen(true)}>Open Connect comments</button>
          <button type="button" onClick={() => setFixtureAccount(value => value === "account-a" ? "account-b" : "account-a")}>Switch synthetic account</button></div>
        </article>
        {connectCommentsOpen && <div className={`howdi-connect-comment-overlay${window.innerWidth <= 820 ? " is-mobile" : ""}`} onMouseDown={event => { if (event.target === event.currentTarget) closeConnectFixtureComments(); }}>
          <div className="howdi-connect-comment-dialog" role="dialog" aria-modal="true" aria-label="Connect discussion comments" onMouseDown={event => event.stopPropagation()} onKeyDown={event => {
            if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeConnectFixtureComments(); return; }
            if (event.key !== "Tab") return;
            const controls = [...event.currentTarget.querySelectorAll("button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex]:not([tabindex='-1'])")].filter(el => el.getClientRects().length);
            if (!controls.length) return;
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
          }}>
            <FounderVibeCommentsPanel key={fixtureAccount} vibe={{ id: "synthetic-post-501", comment_count: 2 }} count={2} controller={connectCommentController} mobile={window.innerWidth <= 820} theme={theme} contentLabel="CONNECT POST" showSort={false} draftStore={connectCommentDraftsRef} draftKey={`${fixtureAccount}:connect-post-501`} onClose={() => { setConnectCommentsOpen(false); requestAnimationFrame(() => document.querySelector("[data-connect-comments-opener]")?.focus()); }} />
          </div>
        </div>}
      </>}
      {view === "connect-story" && <HowdiStoriesV8
        stories={[{ id: "synthetic-story-810", full_name: "Story Fixture", public_username: "story_fixture", created_at: "2026-11-27T08:00:00Z", content: "Synthetic Story for component callback review. No engagement counts are provided." }]}
        signedIn
        audience="Everyone"
        onAudience={() => {}}
        onCreate={() => {}}
        onView={() => {}}
        onOpenFull={() => {}}
        onReact={(story, reaction) => { storyInteractionAttempts.current = [...storyInteractionAttempts.current, { kind: "reaction", storyId: story.id, reaction }]; window.__syntheticStoryInteractions = storyInteractionAttempts.current; }}
        onReply={(story, reply) => { storyInteractionAttempts.current = [...storyInteractionAttempts.current, { kind: "reply", storyId: story.id, reply }]; window.__syntheticStoryInteractions = storyInteractionAttempts.current; return reply !== "Synthetic Story reply failure fixture"; }}
        onShare={() => {}}
        onHighlight={() => {}}
        onBlock={() => {}}
        onOpenHighlights={() => {}}
      />}
      {(view === "story-quick" || view === "story-edit") && <FounderStoryWorkflow key={view} theme={theme} mode={view === "story-edit" ? "edit" : "quick"} media={{ type: "video/mp4", previewUrl: storyClip, name: "synthetic-test-clip.mp4" }} recipients={[{ id: "fixture-person-1", name: "Review friend", public_username: "fixture_friend" }]} groups={[{ id: "fixture-group-1", name: "Review group", public_username: "fixture_group" }]} sessionReady={view === "story-quick"} sessionScope={fixtureSessionScope} onQuickSend={view === "story-quick" ? publishStoryFixture : undefined} storyAudience={"Everyone"} onStoryAudienceChange={(audience, list) => { window.__storyAudienceSelection = { audience, list: list ? { code: list.code, name: list.name, emoji: list.emoji, version: list.version, memberCount: list.memberCount } : null }; }} renderAudienceManager={props => <FixtureAudienceManager {...props}/>} audienceManagerState={audienceManagerState} audienceManagerMessage="Synthetic saved-audience load failure." onRetryAudienceManager={() => setAudienceManagerState("ready")} />}
      {routeNote && <div className="fixture-route-note" role="status">{routeNote}</div>}
    </section>
  </div>;
}

createRoot(document.getElementById("root")).render(<BrowserFixture/>);
