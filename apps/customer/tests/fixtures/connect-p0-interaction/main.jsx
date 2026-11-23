import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ConnectPostMedia, PostV2 } from "../../../src/v8/connect/ConnectHomeV2.jsx";
import VibeFeedV2 from "../../../src/v8/connect/VibeFeedV2.jsx";
import { StoryCreateV2 } from "../../../src/v8/connect/StoryCreateV2.jsx";
import HowdiDockV2 from "../../../src/components/HowdiDockV2.jsx";
import introVideo from "../../../src/assets/intro/howdi-intro.mp4?url";
import "../../../src/v8/v8.css";
import "../../../src/v8/connect/connect.css";
import "./style.css";

const scoped = { phase: "signed_in", boundary: "session-00000000-0000-4000-8000-000000000000", handle: "fixture.member", isCurrent: () => true };
const art = (width, height, fill, label) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${fill}"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="Arial" font-size="${Math.max(18, Math.min(width, height) / 12)}" fill="white">${label}</text></svg>`)}`;
const media = [
  [900, 1600, "#315b9b", "9:16 portrait"],
  [1080, 1350, "#6b4e8c", "4:5 portrait"],
  [1200, 1200, "#337d75", "1:1 square"],
  [1600, 900, "#9c593f", "16:9 landscape"],
  [1480, 1000, "#536c45", "37:25 mixed"],
].map(([width, height, color, label], i) => ({ id: `fixture-${i}`, media_data: art(width, height, color, label), media_type: "image/svg+xml", media_width: width, media_height: height, content: `Synthetic fixture: ${label}. Scroll to compare; original proportions are preserved.`, public_username: "fixture.member" }));
const post = { ...media[2], id: "fixture-post-1", full_name: "Demo Member", public_username: "fixture.member", is_mine: false, comment_count: 2, reaction_count: 8, share_count: 1, save_count: 1 };

function App() {
  const [screen, setScreen] = useState("feed");
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [fixtureComments, setFixtureComments] = useState([{ id: "c1", full_name: "Asha", public_username: "asha", content: "The full portrait stays visible.", is_mine: false, like_count: 2, reply_count: 1 }, { id: "c2", full_name: "Demo Member", public_username: "fixture.member", content: "Thanks for checking the crop.", is_mine: true, like_count: 0, reply_count: 0 }]);
  const [fixtureLog, setFixtureLog] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const viewerRef = useRef(null); const slideRefs = useRef([]); const videoRefs = useRef([]);
  const vibes = useMemo(() => media.map((item, i) => ({ id: `vibe-${i}`, creator: { name: "Demo Member", username: "fixture.member" }, caption: item.content, media: i === 3 ? [{ type: "video", url: introVideo, width: item.media_width, height: item.media_height }] : [{ type: "image", url: item.media_data, width: item.media_width, height: item.media_height }], stats: { likes: 8 + i, comments: 2, remixes: 0, shares: 1, saves: 1 }, viewerState: {}, permissions: { remix: true } })), []);
  const api = async (path, options = {}) => {
    if (path.includes("/public-profile/username/")) return { profile: { public_username: "fixture.member" } };
    if (path.includes("/comments") && options.method === "POST") {
      const body = JSON.parse(options.body || "{}"); const next = { id: `c${Date.now()}`, full_name: "Demo Member", public_username: "fixture.member", content: body.content, is_mine: true, like_count: 0, reply_count: 0, parent_comment_id: body.parent_comment_id || null };
      setFixtureComments((rows) => [...rows, next]); return { comment_count: fixtureComments.length + 1, comment: next };
    }
    if (path.includes("/comments/") && path.endsWith("/like")) return { liked: true, like_count: 1 };
    if (path.includes("/comments")) return { comments: fixtureComments.filter((row) => !path.includes("parentId=") || String(row.parent_comment_id) === new URLSearchParams(path.split("?")[1] || "").get("parentId")), total_count: fixtureComments.length, has_more: false, next_cursor: null };
    if (path === "/api/connect/stories" && options.method === "POST") return { story: { id: "synthetic-story" } };
    if (path === "/api/connect/prompts?tab=trending&limit=4") return { prompts: [] };
    return {};
  };
  const record = (label) => setFixtureLog((rows) => [...rows.slice(-3), label]);

  useEffect(() => {
    if (screen !== "vibe" || !viewerRef.current) return undefined;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) setActiveIndex(Number(visible.target.dataset.index || 0));
    }, { root: viewerRef.current, threshold: [0.45, 0.6, 0.75, 0.9] });
    slideRefs.current.forEach((node) => node && observer.observe(node));
    return () => observer.disconnect();
  }, [screen, vibes]);

  useEffect(() => {
    videoRefs.current.forEach((video, index) => {
      if (!video) return;
      video.muted = muted;
      if (screen === "vibe" && index === activeIndex && !paused && !document.hidden) video.play().catch(() => {});
      else video.pause();
    });
  }, [screen, activeIndex, muted, paused, vibes]);

  return <div className="fixture-app">
    <header className="header fixture-header"><b>HOWDI Connect</b><span className="fixture-mark">LOCAL SYNTHETIC FIXTURE — no live API or account</span></header>
    <nav className="fixture-toolbar" aria-label="Fixture views">
      <button type="button" aria-pressed={screen === "feed"} onClick={() => setScreen("feed")}>Feed</button>
      <button type="button" aria-pressed={screen === "vibe"} onClick={() => setScreen("vibe")}>Vibe</button>
      <button type="button" onClick={() => setStoryOpen(true)}>Create Story</button>
      <button type="button" onClick={() => { setCommentsOpen(true); record("Opened existing comment thread"); }}>Comments</button>
    </nav>
    {screen === "feed" && <main className="fixture-feed ch" aria-label="Feed aspect ratio fixture">
      <p className="fixture-note">Synthetic media fixtures exercise the production Feed media component. Scroll vertically; each original ratio should remain visible.</p>
      {media.map((item) => <article className="ch-card ch-post" key={item.id}>
        <div className="ch-row"><span className="ch-ava">D</span><span className="fixture-author">@fixture.member · sample only</span></div>
        <ConnectPostMedia post={item} />
        <p className="ch-text">{item.content}</p>
        <button className="fixture-comment" onClick={() => { setCommentsOpen(true); record("Opened comment thread for synthetic post"); }}>View comments</button>
      </article>)}
    </main>}
    {screen === "vibe" && <VibeFeedV2 items={vibes} feed="for-you" onFeed={() => {}} loading={false} error="" activeIndex={activeIndex} viewerRef={viewerRef} slideRefs={slideRefs} videoRefs={videoRefs} muted={muted} paused={paused} onTimeUpdate={() => {}} togglePlay={() => setPaused((value) => !value)} onUnmute={() => setMuted(false)} onAction={(v, action) => record(`${action} · ${v.id} (fixture callback)`)} onFollow={() => record("Follow callback (fixture)")} onCreator={() => record("Creator callback (fixture)")} onMore={() => record("More callback (fixture)")} onCreate={() => record("Create Vibe callback (fixture)")} onBack={() => setScreen("feed")} onBridge={() => record("Bridge callback (fixture)")} selfUsername="fixture.member" />}
    <section className="fixture-live-log" aria-live="polite">{fixtureLog.at(-1) || "Interaction log: use the controls above."}</section>
    <HowdiDockV2 />
    {commentsOpen && <PostV2 sessionScope={scoped} post={post} api={api} user={{ public_username: "fixture.member", full_name: "Demo Member" }} patch={() => {}} setToast={record} onClose={() => setCommentsOpen(false)} onOpenProfile={() => record("Profile callback (fixture)")} onCheer={() => {}} onSave={() => {}} onShare={() => {}} onFollow={() => {}} onRequireLogin={() => {}} onCommented={(n) => record(`Comment count ${n} (fixture)`)} />}
    {storyOpen && <StoryCreateV2 sessionScope={scoped} api={api} owner="fixture.member" onClose={() => setStoryOpen(false)} onShared={() => { record("Story submit completed against synthetic adapter only"); setStoryOpen(false); }} onSaved={() => record("Draft saved to fixture device storage")} />}
  </div>;
}

createRoot(document.getElementById("root")).render(<App />);
