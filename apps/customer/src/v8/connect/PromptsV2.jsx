// HOWDI Connect — "Join the Vibe" (CONNECT-STORY-ADDYOURS-001), JV01–JV09. Zen V2 language; founder-approved 15 Oct 2026 (16:50) as amendments to C01/C03/C04.
//   PromptSticker  — the card on the C04 canvas and in the C03 viewer (JV04 / JV06): "JOIN THE VIBE", prompt text, trusted count, Join / Remove.
//   PromptsHub     — JV02 discover (Trending · Popular · Near you · Communities · Mine) + JV03 detail (stories grid) + JV07 states; JV09 two-pane at ≥900 px.
//   PromptCreate   — JV05 "Start a prompt" (full-screen, composer frame): text ≤ 80, Just me / A community, who can join, 24 h / 3 d / 7 d (default 7 d).
//   MutedSheet     — C03-M1 "Mute <name>'s stories" list (device-local; no server route yet).
// Data is NEVER invented: every list/count comes from the prompt API (prompts.js contract). If the API isn't there the screen says so (JV07 "unavailable").
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ReportSheetV2 from "./ReportSheetV2.jsx";
import { pushOverlayBack } from "./overlayBack.js";
import { PROMPT_TABS, PROMPT_SCOPES, PROMPT_DURATIONS, DEFAULT_PROMPT_DURATION, PROMPT_MAX, COMMUNITY_PROMPT_ROLES, promptErrorKind, timeLeft, isEnded, count } from "./prompts.js";
import { safeImg } from "./common.jsx";
import "./prompts-v2.css";

const sv = (d, o = {}) => <svg width={o.s || 20} height={o.s || 20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={o.w || 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
export const PI = {
  wave: sv(<path d="M3 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0" />, { s: 16, w: 2.2 }),
  waveL: sv(<path d="M3 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0" />, { s: 26, w: 2.2 }),
  plus: sv(<path d="M12 5v14M5 12h14" />, { s: 18, w: 2.2 }),
  back: sv(<path d="M15 5l-7 7 7 7" />, { s: 22 }),
  x: sv(<path d="M6 6l12 12M18 6L6 18" />, { s: 22 }),
  dots: sv(<><circle cx="5" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="19" cy="12" r="1.4" fill="currentColor" /></>),
  flag: sv(<><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></>),
  info: sv(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>, { s: 18 }),
  clock: sv(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, { s: 26 }),
  off: sv(<><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></>, { s: 26 }),
  mute: sv(<><path d="M11 5L6 9H3v6h3l5 4z" /><path d="M16 9l5 6M21 9l-5 6" /></>),
  block: sv(<><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></>),
  refresh: sv(<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5" />, { s: 18 }),
};
const first = (n) => String(n || "").replace(/\s*\(synthetic\)\s*$/i, "").trim().split(/\s+/)[0] || "Someone";
const useWide = (px = 900) => { const q = typeof window !== "undefined" && window.matchMedia ? window.matchMedia(`(min-width:${px}px)`) : null; const [w, setW] = useState(Boolean(q && q.matches));
  useEffect(() => { if (!q) return undefined; const f = () => setW(q.matches); q.addEventListener?.("change", f); return () => q.removeEventListener?.("change", f); }, [q]); return w; };
export const useOverlayBack = (onBack) => { const ref = useRef(onBack); ref.current = onBack; useEffect(() => pushOverlayBack(() => ref.current?.()), []); };
const Skel = ({ h = 14, w = "100%", r = 10 }) => <span className="pr-skel" style={{ height: h, width: w, borderRadius: r }} aria-hidden="true" />;

// ---------- sticker (C04 canvas · C03 viewer) ----------
export function PromptSticker({ prompt, onJoin, onRemove, onOpen, className = "" }) {
  const ended = isEnded(prompt); const n = prompt.participant_count;
  return (
    <div className={`pr-sticker ${className}`} role="group" aria-label={`Join the Vibe: ${prompt.text}`}>
      <span className="k">{PI.wave}JOIN THE VIBE</span>
      <span className="q">{onOpen ? <button type="button" onClick={onOpen}>{prompt.text}</button> : prompt.text}</span>
      <span className="r">
        <span>{prompt.draft ? "Goes live with your first story" : Number.isFinite(Number(n)) && n !== undefined ? `${count(n)} joined${timeLeft(prompt) ? ` · ${timeLeft(prompt)}` : ""}` : timeLeft(prompt)}</span>
        {onRemove ? <button type="button" className="rm" onClick={onRemove}>Remove</button> : onJoin && !ended && prompt.can_join !== false ? <button type="button" className="j" onClick={onJoin}>Join</button> : ended ? <b>Ended</b> : null}
      </span>
    </div>);
}

// ---------- card (JV02) ----------
function Avatars({ list, n }) {
  const a = (list || []).slice(0, 4);
  return <span className="pr-av" aria-hidden="true">{a.map((p, i) => <i key={i}>{first(p.name)[0]?.toUpperCase()}</i>)}</span>;
}
function PromptCard({ p, tab, selected, onJoin, onOpen }) {
  const ended = isEnded(p);
  return (
    <article className={`pr-card${selected ? " sel" : ""}`} aria-label={p.text}>
      <p className="pr-k">{PI.wave}<span>Join the Vibe · {p.tab_label || (p.kind === "community" ? `${p.community_name || "Community"} · community` : PROMPT_TABS.find(([k]) => k === tab)?.[1] || "Prompt")}</span>{ended && <em>Ended</em>}</p>
      <h3><button type="button" onClick={onOpen}>{p.text}</button></h3>
      <div className="pr-meta"><Avatars list={p.participant_preview} /><span>{count(p.participant_count)} joined</span>{!ended && <span className="dim">· {timeLeft(p)}</span>}</div>
      <div className="pr-acts">
        {!ended && p.can_join !== false && <button type="button" className="pr-btn pri" onClick={onJoin}>{PI.plus}{p.joined_by_viewer ? "Add another" : "Join"}</button>}
        <button type="button" className="pr-btn sec" onClick={onOpen}>See stories</button>
      </div>
    </article>);
}

// ---------- hub: JV02 list + JV03 detail (+ JV07 states, JV09 wide) ----------
function StateBox({ icon, title, body, children, role }) {
  return <div className="pr-state" role={role}><span className="ic">{icon}</span><b>{title}</b>{body && <p>{body}</p>}{children}</div>;
}
function ListSkeleton() { return <div className="pr-list" aria-busy="true" aria-label="Loading prompts">{[0, 1, 2].map((i) => <div key={i} className="pr-card"><Skel h={12} w="45%" /><Skel h={20} w="85%" /><Skel h={14} w="55%" /><Skel h={40} w="100%" r={12} /></div>)}</div>; }

export function PromptsHub({ api, user, me, top = 0, startId = null, onClose, onJoin, onStart, onOpenStories, onRequireLogin, setToast, onBlocked }) {
  const wide = useWide(900);
  const [tab, setTab] = useState("trending"); const [sel, setSel] = useState(startId);
  const [list, setList] = useState({ status: "loading", items: [], next: null, more: false });
  const load = useCallback(async (t, cursor) => {
    if (!cursor) setList({ status: "loading", items: [], next: null, more: false });
    try {
      const d = await api(`/api/connect/prompts?tab=${t}&limit=12${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      setList((cur) => ({ status: "ready", items: cursor ? [...cur.items, ...(d.prompts || [])] : d.prompts || [], next: d.next_cursor || null, more: Boolean(d.has_more) }));
    } catch (e) { setList((cur) => (cursor ? { ...cur, status: "ready", moreErr: true } : { status: promptErrorKind(e), items: [], next: null, more: false })); }
  }, [api]);
  // Prompt reads need a session (server answers 401 to guests), so a signed-out visitor sees a sign-in prompt and no request is sent.
  useEffect(() => { if (!user) { setList({ status: "auth", items: [], next: null, more: false }); return; } load(tab); }, [tab, load, user]);
  useEffect(() => { if (wide && !sel && list.items.length) setSel(list.items[0].id); }, [wide, sel, list.items]);
  const close = () => { if (!wide && sel) setSel(null); else onClose(); };
  useOverlayBack(close);
  const start = () => { if (!user) { onRequireLogin?.(); return; } onStart?.(); };
  const join = (p) => { if (!user) { onRequireLogin?.(); return; } onJoin?.(p); };
  const showList = wide || !sel; const showDetail = wide || Boolean(sel);
  const tabs = PROMPT_TABS;
  return (
    <div className={`pr pr-hub${wide ? " wide" : ""}`} style={{ top }} role="region" aria-label="Join the Vibe">
      <div className="pr-in">
        {showList && <section className="pr-col list" aria-label="Prompts">
          <header className="pr-head"><button type="button" className="pr-ib" aria-label="Back" onClick={onClose}>{PI.back}</button>
            <div><h1>Join the Vibe</h1><p>Prompts people are answering with stories</p></div></header>
          <div className="pr-tabs" role="tablist" aria-label="Prompt lists">{tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>
          <div className="pr-startrow" hidden={list.status === "unavailable"}><button type="button" className="pr-link" onClick={start}>{PI.plus}Start a prompt</button></div>
          {list.status === "loading" && <ListSkeleton />}
          {list.status === "ready" && list.items.length === 0 && <StateBox icon={PI.waveL} title="No prompts here yet" body={tab === "mine" ? "Prompts you start appear here." : "Start one and invite people to answer with their own stories."}><button type="button" className="pr-btn pri" onClick={start}>Start a prompt</button></StateBox>}
          {list.status === "ready" && list.items.length > 0 && <div className="pr-list">{list.items.map((p) => <PromptCard key={p.id} p={p} tab={tab} selected={wide && sel === p.id} onJoin={() => join(p)} onOpen={() => setSel(p.id)} />)}
            {list.more && <button type="button" className="pr-btn sec more" onClick={() => load(tab, list.next)}>Show more prompts</button>}
            {list.moreErr && <p className="pr-err" role="alert">Couldn't load more. <button type="button" className="pr-link" onClick={() => load(tab, list.next)}>Retry</button></p>}</div>}
          {list.status === "unavailable" && <StateBox icon={PI.off} title="Join the Vibe isn't available yet" body="Prompts aren't switched on for your account yet. You can still share a story as usual."><button type="button" className="pr-btn sec" onClick={onClose}>Back to Connect</button></StateBox>}
          {list.status === "network" && <StateBox role="alert" icon={PI.off} title="Couldn't load prompts" body="Check your connection. Nothing was changed."><button type="button" className="pr-btn pri" onClick={() => load(tab)}>{PI.refresh}Retry</button></StateBox>}
          {list.status === "auth" && <StateBox icon={PI.waveL} title={user ? "Sign in again to see prompts" : "Sign in to join the Vibe"} body="Prompts are for signed-in people."><button type="button" className="pr-btn pri" onClick={() => onRequireLogin?.()}>Sign in</button></StateBox>}
          {list.status === "denied" && <StateBox icon={PI.off} title="You can't see these prompts" />}
        </section>}
        {showDetail && <section className="pr-col detail" aria-label="Prompt">
          {sel ? <PromptDetail key={sel} id={sel} api={api} user={user} me={me} wide={wide} onBack={() => setSel(null)} onJoin={join} onOpenStories={onOpenStories} setToast={setToast} onBlocked={onBlocked} onRequireLogin={onRequireLogin} />
            : <div className="pr-pick"><StateBox icon={PI.waveL} title="Choose a prompt" body="Its stories appear here." /></div>}
        </section>}
      </div>
    </div>);
}

function PromptDetail({ id, api, user, me, wide, onBack, onJoin, onOpenStories, setToast, onBlocked, onRequireLogin }) {
  const [p, setP] = useState({ status: "loading" }); const [scope, setScope] = useState("following");
  const [st, setSt] = useState({ status: "loading", items: [], next: null, more: false }); const [menu, setMenu] = useState(false); const [report, setReport] = useState(false);
  const loadP = useCallback(async () => { setP({ status: "loading" }); try { const d = await api(`/api/connect/prompts/${encodeURIComponent(id)}`); setP({ status: "ready", prompt: d.prompt }); } catch (e) { { const k = promptErrorKind(e); setP({ status: k === "network" ? "network" : k === "auth" ? "auth" : "unavailable" }); }; } }, [api, id]);
  useEffect(() => { loadP(); }, [loadP]);
  const loadS = useCallback(async (cursor) => {
    if (!cursor) setSt({ status: "loading", items: [], next: null, more: false });
    try { const d = await api(`/api/connect/prompts/${encodeURIComponent(id)}/stories?scope=${scope}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      setSt((cur) => ({ status: "ready", items: cursor ? [...cur.items, ...(d.stories || [])] : d.stories || [], next: d.next_cursor || null, more: Boolean(d.has_more) })); }
    catch (e) { setSt((cur) => (cursor ? { ...cur, moreErr: true } : { status: promptErrorKind(e) === "unavailable" ? "unavailable" : "network", items: [], next: null, more: false })); } }, [api, id, scope]);
  useEffect(() => { if (p.status === "ready") loadS(); }, [p.status, loadS]);
  useEffect(() => { if (!menu) return undefined; const k = (e) => { if (e.key === "Escape") { e.stopPropagation(); setMenu(false); } }; window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true); }, [menu]);
  const pr = p.prompt; const ended = pr ? isEnded(pr) : false;
  const sendReport = async ({ reason }) => { if (!user) { onRequireLogin?.(); throw new Error("Sign in to report."); }
    await api("/api/connect/trust-moderation/report", { method: "POST", body: JSON.stringify({ entityType: "STORY_PROMPT", entityId: String(pr.id), reason: reason.toUpperCase() }) }); };
  const blockCreator = async () => { await api(`/api/connect/profile/username/${encodeURIComponent(pr.creator.public_username)}/block`, { method: "POST" }); onBlocked?.(pr.creator.public_username); };
  const mineOwn = pr?.mine || (me?.public_username && pr?.creator?.public_username === me.public_username);
  return (
    <div className="pr-detail">
      <header className="pr-head">{!wide && <button type="button" className="pr-ib" aria-label="Back to prompts" onClick={onBack}>{PI.back}</button>}
        <div><h1>{pr ? pr.text : p.status === "loading" ? <Skel h={22} w="70%" /> : "Prompt"}</h1>
          {pr && <p>Started by @{pr.creator?.public_username || "someone"}{timeLeft(pr) ? ` · ${ended ? "ended" : timeLeft(pr)}` : ""}</p>}</div></header>
      {p.status === "loading" && <div className="pr-card" aria-busy="true"><Skel h={16} w="60%" /><Skel h={46} r={14} /></div>}
      {p.status === "unavailable" && <StateBox icon={PI.off} title="This prompt isn't available" body="It was removed, or it's outside who it was shared with."><button type="button" className="pr-btn sec" onClick={wide ? undefined : onBack} disabled={wide}>Back to prompts</button></StateBox>}
      {p.status === "auth" && <StateBox icon={PI.waveL} title="Sign in to see this prompt"><button type="button" className="pr-btn pri" onClick={() => onRequireLogin?.()}>Sign in</button></StateBox>}
      {p.status === "network" && <StateBox role="alert" icon={PI.off} title="Couldn't load this prompt" body="Check your connection. Nothing was changed."><button type="button" className="pr-btn pri" onClick={loadP}>{PI.refresh}Retry</button></StateBox>}
      {pr && <>
        <div className="pr-card top">
          <p className="pr-stats"><Avatars list={pr.participant_preview} /><span><b>{count(pr.participant_count)}</b> {Number(pr.participant_count) === 1 ? "story" : "stories"}{Number.isFinite(Number(pr.following_participant_count)) && pr.following_participant_count !== undefined ? ` · ${count(pr.following_participant_count)} from people you follow` : ""}</span></p>
          {ended && <p className="pr-ended" role="status">{PI.clock}<span><b>This prompt has ended.</b> Stories already shared stay viewable until each one's own 24 hours are up.</span></p>}
          <div className="pr-acts">
            {!ended && pr.can_join !== false && <button type="button" className="pr-btn pri grow" onClick={() => onJoin(pr)}>{PI.plus}{pr.joined_by_viewer ? "Add another story" : "Join the Vibe"}</button>}
            <div className="pr-menuwrap"><button type="button" className="pr-btn sec sq" aria-label="More options" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{PI.dots}</button>
              {menu && <div className="pr-menu" role="menu">
                <button role="menuitem" onClick={() => { setMenu(false); if (!user) onRequireLogin?.(); else setReport(true); }}>{PI.flag}<span><b>Report this prompt</b><small>Harmful or misleading prompt</small></span></button>
              </div>}</div>
          </div>
        </div>
        <div className="pr-tabs small" role="tablist" aria-label="Whose stories">{PROMPT_SCOPES.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={scope === k} className={scope === k ? "on" : ""} onClick={() => setScope(k)}>{l}</button>)}</div>
        {st.status === "loading" && <div className="pr-grid" aria-busy="true" aria-label="Loading stories">{[0, 1, 2, 3, 4, 5].map((i) => <Skel key={i} h={168} r={14} />)}</div>}
        {st.status === "ready" && st.items.length === 0 && <StateBox icon={PI.waveL} title={scope === "following" ? "No stories from people you follow yet" : "No stories yet"} body={ended ? "Stories on this prompt have all expired." : "Be the first to answer this prompt."}>
          {!ended && pr.can_join !== false && <button type="button" className="pr-btn pri" onClick={() => onJoin(pr)}>{PI.plus}Join the Vibe</button>}</StateBox>}
        {st.status === "ready" && st.items.length > 0 && <><div className="pr-grid">{st.items.map((s, i) => <StoryTile key={s.id} s={s} onOpen={() => onOpenStories?.({ items: st.items, index: i, prompt: pr })} />)}</div>
          {st.more && <button type="button" className="pr-btn sec more" onClick={() => loadS(st.next)}>Show more stories</button>}
          {st.moreErr && <p className="pr-err" role="alert">Couldn't load more. <button type="button" className="pr-link" onClick={() => loadS(st.next)}>Retry</button></p>}</>}
        {st.status === "unavailable" && <StateBox icon={PI.off} title="Stories aren't available yet" />}
        {st.status === "network" && <StateBox role="alert" icon={PI.off} title="Couldn't load stories" body="Check your connection. Nothing was changed."><button type="button" className="pr-btn pri" onClick={() => loadS()}>{PI.refresh}Retry</button></StateBox>}
        {report && <ReportSheetV2 noun="prompt" handle={mineOwn ? "" : pr.creator?.public_username} who={pr.creator?.name} onSend={sendReport} onBlock={mineOwn ? undefined : blockCreator} onClose={() => setReport(false)} onDone={({ blocked, blockRequested }) => { setReport(false); setToast?.(blocked ? "Thanks — HOWDI will review this prompt. You blocked them." : blockRequested ? "Reported. We couldn't block them — try again from their profile." : "Thanks — HOWDI will review this prompt"); }} />}
      </>}
    </div>);
}
function StoryTile({ s, onOpen }) {
  const img = safeImg(s.media_data); const isVid = String(s.media_type || "").startsWith("video/"); const kind = isVid ? "Video" : img ? "Photo" : "Text";
  return (
    <button type="button" className="pr-tile" onClick={onOpen} aria-label={`${first(s.full_name)}'s ${kind.toLowerCase()} story`}>
      {img && !isVid ? <img src={img} alt="" loading="lazy" /> : <span className="cap">{isVid ? "▶" : String(s.content || "").slice(0, 60)}</span>}
      <span className="nm">{first(s.full_name)}</span><span className="kd">{kind}</span>
    </button>);
}

// ---------- JV05 start a prompt (composer frame) ----------
const AUDIENCES = [["everyone", "Everyone"], ["following", "People I follow"], ["close_friends", "Close friends"]];
export function PromptCreate({ communities = [], onClose, onNext }) {
  const [text, setText] = useState(""); const [kind, setKind] = useState("personal"); const [community, setCommunity] = useState(null);
  const [aud, setAud] = useState("everyone"); const [dur, setDur] = useState(DEFAULT_PROMPT_DURATION); const [err, setErr] = useState("");
  const allowed = communities.filter((c) => COMMUNITY_PROMPT_ROLES.includes(String(c.membership_role || "").toUpperCase()));
  useOverlayBack(onClose);
  const clean = text.replace(/\s+/g, " ").trim();
  const next = () => {
    if (clean.length < 3) return setErr("Write your prompt first (at least 3 characters).");
    if (clean.length > PROMPT_MAX) return setErr(`Keep it to ${PROMPT_MAX} characters.`);
    if (kind === "community" && !community) return setErr("Choose which community this prompt is for.");
    onNext({ draft: true, text: clean, kind, community_id: kind === "community" ? community.id : undefined, community_name: kind === "community" ? community.name : undefined, audience: aud, duration_hours: dur });
  };
  return createPortal(
    <div className="sc2 full pr-create" role="dialog" aria-label="Start a prompt">
      <main className="sc2-in">
        <div className="sc2-head"><button className="sc2-ib" aria-label="Close" onClick={onClose}>{PI.x}</button><div className="pr-ttl"><h1>Start a prompt</h1><p>Others answer with their own stories</p></div></div>
        <label className="pr-fld"><span>Your prompt</span>
          <input value={text} maxLength={PROMPT_MAX + 20} onChange={(e) => { setText(e.target.value); setErr(""); }} placeholder="Your favourite street food in Warangal" aria-describedby="pr-cnt" />
          <small id="pr-cnt" className={clean.length > PROMPT_MAX ? "bad" : ""}>{clean.length} / {PROMPT_MAX} · keep it kind and specific</small></label>
        <div className="pr-fld"><span id="pr-as">Post it as</span>
          <div className="pr-seg" role="radiogroup" aria-labelledby="pr-as">{[["personal", "Just me"], ["community", "A community"]].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? "on" : ""} onClick={() => { setKind(k); setErr(""); }}>{l}</button>)}</div>
          {kind === "community" ? (allowed.length ? <div className="pr-chips" role="radiogroup" aria-label="Community">{allowed.map((c) => <button key={c.id} type="button" role="radio" aria-checked={community?.id === c.id} className={community?.id === c.id ? "on" : ""} onClick={() => setCommunity(c)}>{c.name}</button>)}</div>
            : <p className="pr-help" role="status">You can post community prompts only in communities where you're an admin or moderator. You don't manage any yet.</p>)
            : <small className="pr-help">Community prompts can be posted by that community's admins and moderators.</small>}</div>
        <div className="pr-fld"><span id="pr-who">Who can join</span><div className="pr-chips" role="radiogroup" aria-labelledby="pr-who">{AUDIENCES.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={aud === k} aria-disabled={k !== "everyone"} disabled={k !== "everyone"} className={aud === k ? "on" : ""} onClick={() => setAud(k)}>{k === "everyone" ? l : `${l} · not available yet`}</button>)}</div>
          <small className="pr-help">Only "Everyone" prompts are open for now. Prompts for people you follow or close friends come later.</small></div>
        <div className="pr-fld"><span id="pr-run">Runs for</span><div className="pr-chips" role="radiogroup" aria-labelledby="pr-run">{PROMPT_DURATIONS.map(([h, l]) => <button key={h} type="button" role="radio" aria-checked={dur === h} className={dur === h ? "on" : ""} onClick={() => setDur(h)}>{l}</button>)}</div></div>
        <p className="pr-note">{PI.info}<span>Your first story starts the prompt. Each story still disappears after 24 hours; the prompt stays open for the time you choose. Prompts follow HOWDI community rules and can be reported.</span></p>
        {err && <p className="sc2-note err" role="alert">{err}</p>}
        <button className="sc2-cta" onClick={next}>Next: add your story</button>
      </main>
    </div>, document.body);
}

// ---------- C03-M1 muted stories ----------
export function MutedSheet({ muted, onUnmute, onClose }) {
  useOverlayBack(onClose);
  useEffect(() => { const k = (e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }; window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true); }, [onClose]);
  useEffect(() => { if (!muted.length) onClose(); }, [muted.length, onClose]);
  return createPortal(
    <div className="rp2-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="rp2 pr-muted" role="dialog" aria-modal="true" aria-label="Muted stories">
        <i className="rp2-grab" />
        <div className="rp2-h"><div><h2>Muted stories</h2><p>Saved on this device, and to your account when the server accepts it. They aren't told.</p></div><button className="rp2-x" aria-label="Close" onClick={onClose}>{PI.x}</button></div>
        <ul>{muted.map((m) => <li key={m.handle}><span><b>{m.name}</b><small>@{m.handle}</small></span><button type="button" className="pr-btn sec" onClick={() => onUnmute(m)}>Unmute</button></li>)}</ul>
      </section>
    </div>, document.body);
}
