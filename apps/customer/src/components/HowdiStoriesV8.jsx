// Connect Stories — tracker V8-CONNECT (gallery slide 5) composition: story rail, story viewer, and the side panel
// (stats · highlights · audience · options · create). Presentational: stories come from GET /api/connect/stories and every
// action calls an existing App handler (view / react / reply / share / highlight / audience / block / composer).
// Not drawn because no accepted route exists yet: "Mute" (no route) and Story reporting (the generic trust-moderation
// route does not resolve the Story identifier against a currently visible Story). Public identity is the @username;
// story ids are used only as React keys / API paths.
import { useEffect, useMemo, useState } from "react";
import HowdiIcon from "./HowdiIcon.jsx";
import { HowdiStoryMusicPrompt } from "./HowdiStoryMusic.jsx";
import "./HowdiStoriesV8.css";

const AUDIENCES = [["Everyone", "globe", "Everyone"], ["Friends", "users", "Friends"], ["Close friends", "star", "Close friends"], ["Only me", "user", "Only me"]];
const REACTIONS = ["👏", "🔥", "✨"];
const ago = (iso) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (!Number.isFinite(m)) return "";
  if (m < 60) return `${m || 1}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};
const compact = (n) => { if (n == null || n === "" || !Number.isFinite(Number(n))) return null; const v = Number(n); return v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}K` : String(v); };
const first = (s) => String(s?.full_name || s?.public_username || "HOWDI").split(" ")[0];

function Avatar({ story, size = 64 }) {
  const initial = String(story?.full_name || story?.public_username || "H").slice(0, 1).toUpperCase();
  return story?.profile_image
    ? <img className="hsv-avatar" src={story.profile_image} alt="" style={{ width: size, height: size }} />
    : <span className="hsv-avatar hsv-avatar-initial" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">{initial}</span>;
}

function Media({ story }) {
  if (!story?.media_data) return <div className="hsv-media hsv-media-text"><p>{story?.content || ""}</p></div>;
  return String(story.media_type || "").startsWith("video/")
    ? <video className="hsv-media" src={story.media_data} controls playsInline />
    : <img className="hsv-media" src={story.media_data} alt={story.content ? `Story: ${story.content}` : "Story"} />;
}

export default function HowdiStoriesV8({ stories = [], signedIn, audience, onAudience, onCreate, onView, onOpenFull, onReact, onReply, onShare, onHighlight, onBlock, onOpenHighlights, notice, onCreateWithMusic, onFindMusic }) {
  const ordered = useMemo(() => [...stories.filter((s) => s.mine), ...stories.filter((s) => !s.mine)], [stories]);
  const [index, setIndex] = useState(0);
  const [reply, setReply] = useState("");
  const [picker, setPicker] = useState(false);
  const current = ordered[Math.min(index, ordered.length - 1)] || null;
  // Story music: zero own active Stories → "Share a Story with music"; with own Stories the sequence stays uninterrupted
  // and the "Add another Story" end card appears only after the final own Story (never between Story items).
  const ownCount = useMemo(() => stories.filter((s) => s.mine).length, [stories]);
  const music = Boolean(signedIn && onCreateWithMusic);
  const [atEnd, setAtEnd] = useState(false);
  useEffect(() => { setAtEnd(false); }, [ownCount]);
  useEffect(() => { if (current && onView) onView(current); }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (d) => {
    if (music && d > 0 && !atEnd && ownCount > 0 && index === ownCount - 1) { setAtEnd(true); setReply(""); setPicker(false); return; }
    if (atEnd) { setAtEnd(false); if (d < 0) return; }
    setIndex((i) => Math.max(0, Math.min(ordered.length - 1, i + d))); setReply(""); setPicker(false); };
  const select = (i) => {
    setAtEnd(false); setIndex(i); setReply(""); setPicker(false);
    // Phone/tablet use the existing full-screen story viewer (slide 5 phone frame 2).
    if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 899px)").matches && onOpenFull) onOpenFull(ordered[i]);
  };
  const sendReply = async (e) => { e.preventDefault(); const text = reply.trim(); if (!text || !current || typeof onReply !== "function") return;
    try { const result = await onReply(current, text); if (result !== false) setReply(""); }
    catch { /* The host owns the visible error; retain the draft for retry. */ }
  };

  return (
    <section className="hsv" data-howdi-stories aria-labelledby="hsv-title">
      <header className="hsv-head">
        <h2 id="hsv-title">Stories</h2>
        <p>Share your day, see what others are up to. Stories disappear after 24 hours.</p>
      </header>
      {notice ? <div className="hsv-notice" role="status">{notice}</div> : null}

      <div className="hsv-rail" role="list" aria-label="Stories">
        <div role="listitem"><button type="button" className="hsv-rail-item" onClick={() => onCreate()}>
          <span className="hsv-create-ring" aria-hidden="true">+</span><b>Create Story</b>
        </button></div>
        {ordered.map((s, i) => (
          <div role="listitem" key={s.id}><button type="button" className={`hsv-rail-item ${current && s.id === current.id ? "is-current" : ""}`} onClick={() => select(i)} aria-label={`${s.mine ? "Your story" : `Story by ${s.full_name || "@" + s.public_username}`}, ${ago(s.created_at)}`}>
            <span className={`hsv-ring ${s.mine ? "mine" : ""}`}><Avatar story={s} /></span>
            <b>{s.mine ? "Your story" : first(s)}</b><small>{ago(s.created_at)}</small>
          </button></div>
        ))}
      </div>

      {music && ownCount === 0 ? <HowdiStoryMusicPrompt variant="empty" onUse={onCreateWithMusic} onFindMore={onFindMusic} onCreatePlain={() => onCreate()} /> : null}

      {current ? (
        <div className="hsv-stage">
          {atEnd ? (
          <div className="hsv-viewer is-end" data-story-end>
            <div className="hsv-progress" aria-hidden="true">{ordered.slice(0, ownCount).map((s) => <i key={s.id} className="done" />)}</div>
            <HowdiStoryMusicPrompt variant="end" onUse={onCreateWithMusic} onFindMore={onFindMusic} onCreatePlain={() => onCreate()} onNext={ordered.length > ownCount ? () => go(1) : null} />
            <button type="button" className="hsv-nav prev" onClick={() => go(-1)} aria-label="Previous story"><HowdiIcon name="chev" size={20} /></button>
          </div>
          ) : <div className="hsv-viewer">
            <div className="hsv-progress" aria-hidden="true">{ordered.map((s, i) => <i key={s.id} className={i < index ? "done" : i === index ? "now" : ""} />)}</div>
            <div className="hsv-viewer-top">
              <Avatar story={current} size={36} />
              <span><b>{current.mine ? "Your story" : current.full_name || `@${current.public_username}`}</b><small>{ago(current.created_at)}</small></span>
            </div>
            <Media story={current} />
            {current.music_track ? <div className="hsv-music" data-story-music-chip>♫ {current.music_track}</div> : null}
            {current.media_data && current.content ? <div className="hsv-sticker">{current.content}</div> : null}
            <button type="button" className="hsv-nav prev" onClick={() => go(-1)} disabled={index === 0} aria-label="Previous story"><HowdiIcon name="chev" size={20} /></button>
            <button type="button" className="hsv-nav next" onClick={() => go(1)} disabled={index >= ordered.length - 1 && !(music && current.mine && index === ownCount - 1)} aria-label="Next story"><HowdiIcon name="chev" size={20} /></button>
            <div className="hsv-viewer-bottom">
              {!current.mine && signedIn ? (
                <form className="hsv-reply" onSubmit={sendReply}>
                  <label className="hsv-sr" htmlFor="hsv-reply-input">Reply to {first(current)}</label>
                  <input id="hsv-reply-input" value={reply} maxLength={500} onChange={(e) => setReply(e.target.value)} placeholder={`Reply to ${first(current)}…`} />
                  <button type="button" className={`hsv-round ${current.viewer_reaction === "❤️" ? "on" : ""}`} aria-label={current.viewer_reaction === "❤️" ? "Remove heart reaction" : "React with a heart"} aria-pressed={current.viewer_reaction === "❤️"} onClick={() => onReact(current, "❤️")}><HowdiIcon name="heart" size={18} fill={current.viewer_reaction === "❤️"} /></button>
                  <button type="button" className="hsv-round" aria-label="More reactions" aria-expanded={picker} onClick={() => setPicker((v) => !v)}>☺</button>
                  <button type="submit" className="hsv-round" aria-label="Send reply" disabled={!reply.trim()}><HowdiIcon name="trend" size={18} /></button>
                  {picker ? <div className="hsv-picker">{REACTIONS.map((r) => <button type="button" key={r} aria-pressed={current.viewer_reaction === r} onClick={() => { onReact(current, r); setPicker(false); }}>{r}</button>)}</div> : null}
                </form>
              ) : null}
            </div>
          </div>}

          <aside className="hsv-side">
            <div className="hsv-stats">
              {compact(current.view_count) != null && <span><HowdiIcon name="trend" size={18} /><b>{compact(current.view_count)}</b><small>Views</small></span>}
              {compact(current.reaction_count) != null && <span><HowdiIcon name="heart" size={18} /><b>{compact(current.reaction_count)}</b><small>Reactions</small></span>}
              {compact(current.reply_count) != null && <span><HowdiIcon name="comment" size={18} /><b>{compact(current.reply_count)}</b><small>Replies</small></span>}
              {current.mine ? <button type="button" className="hsv-btn primary" onClick={() => onHighlight(current)}>Add to highlights</button>
                : <button type="button" className="hsv-btn" onClick={() => onShare(current)}>Share</button>}
            </div>

            <div className="hsv-block">
              <h3>Your story audience</h3>
              <div className="hsv-seg" role="radiogroup" aria-label="Who can see your stories">
                {AUDIENCES.map(([value, icon, label]) => (
                  <button type="button" role="radio" key={value} aria-checked={audience === value} className={audience === value ? "on" : ""} onClick={() => onAudience(value)} disabled={!signedIn}>
                    <HowdiIcon name={icon} size={20} /><span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="hsv-block">
              <h3>More options</h3>
              <div className="hsv-options">
                <button type="button" onClick={() => onShare(current)}><HowdiIcon name="refresh" size={18} /><span>Share</span></button>
                {current.mine ? <button type="button" onClick={onOpenHighlights}><HowdiIcon name="star" size={18} /><span>Highlights</span></button>
                  : current.public_username && signedIn ? <button type="button" className="danger" onClick={() => onBlock(current)}><HowdiIcon name="x" size={18} /><span>Block {first(current)}</span></button> : null}
              </div>
            </div>

            <div className="hsv-block">
              <h3>Create a story</h3>
              <div className="hsv-create">
                <button type="button" onClick={() => onCreate("image")}><HowdiIcon name="camera" size={18} /><span>Image</span></button>
                <button type="button" onClick={() => onCreate("video")}><HowdiIcon name="play" size={18} /><span>Video</span></button>
              </div>
            </div>
          </aside>
        </div>
      ) : music ? null : (
        <div className="hsv-empty">
          <b>No stories right now</b>
          <p>Stories from people you follow appear here for 24 hours.</p>
          <button type="button" className="hsv-btn primary" onClick={() => onCreate()}>Create Story</button>
        </div>
      )}
    </section>
  );
}
