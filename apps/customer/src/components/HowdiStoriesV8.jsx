// Connect Stories — tracker V8-CONNECT (gallery slide 5) composition: story rail, story viewer, and the side panel
// (stats · highlights · audience · options · create). Presentational: stories come from GET /api/connect/stories and every
// action uses the existing Story contracts. Public identity is the @username.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import HowdiIcon from "./HowdiIcon.jsx";
import { HowdiStoryMusicPrompt } from "./HowdiStoryMusic.jsx";
import StoryCreateV2 from "../v8/connect/StoryCreateV2.jsx";
import { draftOwnerOf } from "../v8/connect/prompts.js";
import { safeVideo } from "../v8/connect/common.jsx";
import { pushOverlayBack } from "../v8/connect/overlayBack.js";
import { displayStoryMusicLabel } from "../v8/music/StoryMusic.jsx";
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
const compact = (n) => { const v = Number(n || 0); return v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}K` : String(v); };
const first = (s) => String(s?.full_name || s?.public_username || "HOWDI").split(" ")[0];

function Avatar({ story, size = 64 }) {
  const initial = String(story?.full_name || story?.public_username || "H").slice(0, 1).toUpperCase();
  return story?.profile_image
    ? <img className="hsv-avatar" src={story.profile_image} alt="" style={{ width: size, height: size }} />
    : <span className="hsv-avatar hsv-avatar-initial" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">{initial}</span>;
}

function Media({ story }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (!story?.media_data) return <div className="hsv-media hsv-media-text"><p>{story?.content || ""}</p></div>;
  if (failed) return <div className="hsv-media hsv-media-error" role="status">
    <p>Couldn't load this story's media.</p>
    <button type="button" className="hsv-btn" onClick={() => { setAttempt((n) => n + 1); setFailed(false); }}>Retry</button>
  </div>;
  return String(story.media_type || "").startsWith("video/")
    ? safeVideo(story.media_data)
      ? <video key={attempt} className="hsv-media" src={story.media_data} controls playsInline preload="metadata" onError={() => setFailed(true)} aria-label="Story video" />
      : <div className="hsv-media hsv-media-error" role="status">This story video is unavailable.</div>
    : <img key={attempt} className="hsv-media" src={story.media_data} onError={() => setFailed(true)} alt={story.content ? `Story: ${story.content}` : "Story"} />;
}

export default function HowdiStoriesV8({ stories = [], signedIn, audience, onAudience, onView, onReact, onReply, onShare, onHighlight, onBlock, onOpenHighlights, notice, sessionScope, storyUser, storyApi, onRequireLogin, onStoryPublished, initialStoryId = null, storiesReady = false, onClearInitialStory }) {
  const ordered = useMemo(() => [...stories.filter((s) => s.mine), ...stories.filter((s) => !s.mine)], [stories]);
  const [selected, setSelected] = useState(null);
  const index = ordered.findIndex((story) => story.id === selected);
  const current = index >= 0 ? ordered[index] : null;
  const [reply, setReply] = useState("");
  const [picker, setPicker] = useState(false);
  const [composer, setComposer] = useState(null);
  const [storyNotice, setStoryNotice] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const replyAction = useRef(null);
  const consumedInitialStory = useRef(null);
  const opener = useRef(null);
  const viewerClose = useRef(null);
  const createButton = useRef(null);
  const [atEnd, setAtEnd] = useState(false);
  const replyId = useId();
  const resetReply = () => { replyAction.current = null; setReply(""); setReplyBusy(false); setPicker(false); };
  const closeViewer = () => {
    setSelected(null); setAtEnd(false); resetReply();
    if (initialStoryId != null) onClearInitialStory?.();
    opener.current?.focus({ preventScroll: true });
  };
  const viewerBack = useRef(null);
  viewerBack.current = () => { if (picker) setPicker(false); else closeViewer(); };
  const viewerOpen = Boolean(current && !composer);
  useEffect(() => {
    if (viewerOpen) return pushOverlayBack(() => viewerBack.current?.());
  }, [viewerOpen]);
  const openComposer = (track = null, openPicker = false) => {
    if (!signedIn) { onRequireLogin?.(); return; }
    if (composer) return;
    setSelected(null);
    setAtEnd(false);
    resetReply();
    setStoryNotice("");
    setComposer({ track, openPicker });
  };
  const closeComposer = () => {
    setComposer(null);
    createButton.current?.focus({ preventScroll: true });
  };
  useEffect(() => { if (selected !== null) viewerClose.current?.focus(); }, [selected]);
  // Story music: zero own active Stories → "Share a Story with music"; with own Stories the sequence stays uninterrupted
  // and the "Add another Story" end card appears only after the final own Story (never between Story items).
  const ownCount = useMemo(() => stories.filter((s) => s.mine).length, [stories]);
  const music = Boolean(signedIn && storyApi);
  useEffect(() => { setAtEnd(false); }, [ownCount]);
  useEffect(() => {
    if (initialStoryId == null) { consumedInitialStory.current = null; return; }
    if (!storiesReady || consumedInitialStory.current === initialStoryId) return;
    consumedInitialStory.current = initialStoryId;
    const match = ordered.find((story) => String(story.id) === String(initialStoryId));
    setAtEnd(false);
    resetReply();
    setSelected(match?.id ?? null);
    setStoryNotice(match ? "" : "This story is unavailable.");
  }, [initialStoryId, storiesReady, ordered]);
  useEffect(() => { if (current && onView) onView(current); }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (d) => {
    if (music && d > 0 && !atEnd && ownCount > 0 && index === ownCount - 1) { setAtEnd(true); resetReply(); return; }
    if (atEnd) { setAtEnd(false); if (d < 0) return; }
    setSelected(ordered[Math.max(0, Math.min(ordered.length - 1, index + d))]?.id ?? null);
    resetReply();
  };
  const select = (story, element) => {
    opener.current = element;
    setAtEnd(false); setSelected(story.id); resetReply(); setStoryNotice("");
    if (initialStoryId != null && String(initialStoryId) !== String(story.id)) onClearInitialStory?.();
  };
  const sendReply = async (event) => {
    event.preventDefault();
    const text = reply.trim();
    if (!text || !current || !onReply || replyAction.current || !sessionScope?.isCurrent?.()) return;
    const action = {};
    replyAction.current = action;
    setReplyBusy(true);
    try {
      const sent = await onReply(current, text);
      if (sent === true && replyAction.current === action && sessionScope.isCurrent()) setReply("");
    } catch {
      if (replyAction.current === action && sessionScope.isCurrent()) setStoryNotice("Couldn't confirm this reply. Check before sending it again.");
    } finally {
      if (replyAction.current === action && sessionScope.isCurrent()) {
        replyAction.current = null;
        setReplyBusy(false);
      }
    }
  };
  const publiclyShareable = current?.audience === "Everyone" && typeof onShare === "function";

  return (
    <section className="hsv" data-howdi-stories aria-labelledby="hsv-title">
      <header className="hsv-head">
        <h2 id="hsv-title">Stories</h2>
        <p>Share your day, see what others are up to. Stories disappear after 24 hours.</p>
      </header>
      {notice ? <div className="hsv-notice" role="status">{notice}</div> : null}
      {storyNotice ? <div className="hsv-notice" role="status">{storyNotice}</div> : null}

      <div className="hsv-rail" role="list" aria-label="Stories">
        <div role="listitem"><button ref={createButton} type="button" className="hsv-rail-item" aria-expanded={Boolean(composer)} onClick={() => openComposer()}>
          <span className="hsv-create-ring" aria-hidden="true">+</span><b>Create Story</b>
        </button></div>
        {ordered.map((s) => (
          <div role="listitem" key={s.id}><button type="button" className={`hsv-rail-item ${current && s.id === current.id ? "is-current" : ""}`} disabled={Boolean(composer)} aria-expanded={s.id === selected} onClick={(event) => select(s, event.currentTarget)} aria-label={`${s.mine ? "Your story" : `Story by ${s.full_name || "@" + s.public_username}`}, ${ago(s.created_at)}`}>
            <span className={`hsv-ring ${s.mine ? "mine" : ""}`}><Avatar story={s} /></span>
            <b>{s.mine ? "Your story" : first(s)}</b><small>{ago(s.created_at)}</small>
          </button></div>
        ))}
      </div>

      {composer && signedIn && <StoryCreateV2
        inline
        sessionScope={sessionScope}
        api={storyApi}
        owner={draftOwnerOf(storyUser)}
        onRequireLogin={onRequireLogin}
        initialAudience={audience}
        initialTrack={composer.track}
        openPicker={composer.openPicker}
        onClose={closeComposer}
        onSaved={(result) => { if (result?.ok) setStoryNotice("Saved to drafts on this device."); }}
        onShared={() => { closeComposer(); setStoryNotice("Your story is live for 24 hours."); onStoryPublished?.(); }}
      />}
      {!composer && music && ownCount === 0 ? <HowdiStoryMusicPrompt variant="empty" onUse={openComposer} onFindMore={() => openComposer(null, true)} onCreatePlain={() => openComposer()} /> : null}

      {current ? (
        <div className="hsv-stage" onKeyDown={(event) => {
          if (event.key === "Escape" && !composer) { event.preventDefault(); picker ? setPicker(false) : closeViewer(); }
        }}>
          <div className="hsv-viewer-content">
          {atEnd ? (
          <div className="hsv-viewer is-end" data-story-end>
            <div className="hsv-progress" aria-hidden="true">{ordered.slice(0, ownCount).map((s) => <i key={s.id} className="done" />)}</div>
            <HowdiStoryMusicPrompt variant="end" onUse={openComposer} onFindMore={() => openComposer(null, true)} onCreatePlain={() => openComposer()} onNext={ordered.length > ownCount ? () => go(1) : null} />
            <button type="button" className="hsv-close" onClick={closeViewer} aria-label="Close story viewer">×</button>
            <button type="button" className="hsv-nav prev" onClick={() => go(-1)} aria-label="Previous story"><HowdiIcon name="chev" size={20} /></button>
          </div>
          ) : <div className="hsv-viewer">
            <div className="hsv-progress" aria-hidden="true">{ordered.map((s, i) => <i key={s.id} className={i < index ? "done" : i === index ? "now" : ""} />)}</div>
            <div className="hsv-viewer-top">
              <Avatar story={current} size={36} />
              <span className="hsv-viewer-byline"><b>{current.mine ? "Your story" : current.full_name || `@${current.public_username}`}</b><small>{ago(current.created_at)}</small></span>
            </div>
            <button ref={viewerClose} type="button" className="hsv-close" onClick={closeViewer} aria-label="Close story viewer">×</button>
            <Media key={current.id} story={current} />
            {current.music_track ? <div className="hsv-music" data-story-music-chip>♫ {displayStoryMusicLabel(current.music_track)}</div> : null}
            {current.media_data && current.content ? <div className="hsv-sticker">{current.content}</div> : null}
            <button type="button" className="hsv-nav prev" onClick={() => go(-1)} disabled={index === 0} aria-label="Previous story"><HowdiIcon name="chev" size={20} /></button>
            <button type="button" className="hsv-nav next" onClick={() => go(1)} disabled={index >= ordered.length - 1 && !(music && current.mine && index === ownCount - 1)} aria-label="Next story"><HowdiIcon name="chev" size={20} /></button>
          </div>}
          {!atEnd && <div className="hsv-viewer-bottom">
              {!current.mine && signedIn ? (
                <form className="hsv-reply" onSubmit={sendReply}>
                  <label className="hsv-sr" htmlFor={replyId}>Reply to {first(current)}</label>
                  <input id={replyId} value={reply} maxLength={500} readOnly={replyBusy} onChange={(e) => setReply(e.target.value)} placeholder={`Reply to ${first(current)}…`} />
                  <button type="button" className={`hsv-round ${current.viewer_reaction === "❤️" ? "on" : ""}`} aria-label="React with a heart" onClick={() => onReact(current, "❤️")}><HowdiIcon name="heart" size={18} fill={current.viewer_reaction === "❤️"} /></button>
                  <button type="button" className="hsv-round" aria-label="More reactions" aria-expanded={picker} onClick={() => setPicker((v) => !v)}>☺</button>
                  <button type="submit" className="hsv-round" aria-label={replyBusy ? "Sending reply" : "Send reply"} disabled={replyBusy || !reply.trim()}><HowdiIcon name="trend" size={18} /></button>
                  {picker ? <div className="hsv-picker">{REACTIONS.map((r) => <button type="button" key={r} onClick={() => { onReact(current, r); setPicker(false); }}>{r}</button>)}</div> : null}
                </form>
              ) : null}
            </div>}
          </div>

          <aside className="hsv-side">
            <div className="hsv-stats">
              <span><HowdiIcon name="trend" size={18} /><b>{compact(current.view_count)}</b><small>Views</small></span>
              <span><HowdiIcon name="heart" size={18} /><b>{compact(current.reaction_count)}</b><small>Reactions</small></span>
              <span><HowdiIcon name="comment" size={18} /><b>{compact(current.reply_count)}</b><small>Replies</small></span>
              {current.mine && <button type="button" className="hsv-btn primary" onClick={() => onHighlight(current)}>Add to highlights</button>}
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
                <button type="button" disabled={!publiclyShareable} onClick={() => onShare(current)}><HowdiIcon name="refresh" size={18} /><span>{publiclyShareable ? "Share" : "Sharing unavailable"}</span></button>
                {current.mine ? <button type="button" onClick={onOpenHighlights}><HowdiIcon name="star" size={18} /><span>Highlights</span></button>
                  : current.public_username && signedIn ? <button type="button" className="danger" onClick={() => onBlock(current)}><HowdiIcon name="x" size={18} /><span>Block {first(current)}</span></button> : null}
              </div>
            </div>

            <div className="hsv-block">
              <h3>Create a story</h3>
              <div className="hsv-create">
                <button type="button" onClick={() => openComposer()}><HowdiIcon name="camera" size={18} /><span>New story</span></button>
              </div>
            </div>
          </aside>
        </div>
      ) : ordered.length || music ? null : (
        <div className="hsv-empty">
          <b>No stories right now</b>
          <p>Stories from people you follow appear here for 24 hours.</p>
          <button type="button" className="hsv-btn primary" onClick={() => openComposer()}>Create Story</button>
        </div>
      )}
    </section>
  );
}
