// HOWDI Connect — Zen v2 C08 Spaces + C09 Community. Use each backing system's existing membership and content routes.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useZenPageTop } from "./zenPage.js";
import { accountScopedResult, membershipPath } from "./spacesContracts.mjs";
import "./spaces-v2.css";

const sv = (d, o = {}) => <svg width={o.s || 22} height={o.s || 22} viewBox="0 0 24 24" fill="none" stroke={o.stroke || "currentColor"} strokeWidth={o.w || 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I = {
  back: sv(<path d="M15 6l-6 6 6 6" />, { w: 1.9 }),
  x: sv(<path d="M6 6l12 12M18 6L6 18" />, { w: 1.9 }),
  community: sv(<><circle cx="9" cy="8.5" r="3.2" /><path d="M3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" /><path d="M15.5 5.2a3.2 3.2 0 0 1 0 6.4" /><path d="M17.5 14.2c2 .6 3.5 2.4 3.5 5.3" /></>),
  group: sv(<><circle cx="12" cy="12" r="7.5" /><path d="M8 10c2.5-1.5 5.5-1.5 8 0" /><path d="M8 14c2.5 1.5 5.5 1.5 8 0" /></>),
  channel: sv(<><path d="M4 10v4h3l5 4V6L7 10z" /><path d="M16 9a4 4 0 0 1 0 6" /><path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" /></>),
  chev: sv(<path d="M9 6l6 6-6 6" />, { s: 18, w: 2, stroke: "#8793AB" }),
  lock: sv(<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>, { s: 12, w: 2.2, stroke: "#1F5AF6" }),
  audio: sv(<><path d="M4 10v4h3l5 4V6l-5 4z" /><path d="M16 9a4 4 0 0 1 0 6" /><path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" /></>),
  plus: sv(<path d="M12 5v14M5 12h14" />, { s: 18, w: 2 }),
  check: sv(<path d="M5 12l5 5 9-10" />, { s: 16, w: 2.2 }),
};
const TABS = [["COMMUNITY", "Communities"], ["GROUP", "Groups"], ["CHANNEL", "Channels"]];
const KIND = { COMMUNITY: "Community", GROUP: "Group", CHANNEL: "Channel" };
const PLURAL = { COMMUNITY: "communities", GROUP: "groups", CHANNEL: "channels" };
// Stored categories are often upper-case codes; show them as words and drop the ones that only repeat the type.
const cat = (c) => { const v = String(c || "").trim(); if (!v || /^(community|general|group|channel)$/i.test(v)) return ""; return v === v.toUpperCase() ? v.charAt(0) + v.slice(1).toLowerCase() : v; };
const ICON = { COMMUNITY: I.community, GROUP: I.group, CHANNEL: I.channel };
const first = (s) => String(s || "").replace(/\s*\(.*\)\s*$/, "").split(/\s+/)[0] || "";
const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000)); return m < 60 ? `${m || 1} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const readFailure = (error, joined, label) => {
  if (error?.status === 401) return { kind: "sign-in", message: `Sign in to view ${label}.` };
  if (error?.status === 403) return joined
    ? { kind: "forbidden", message: `You don't have access to ${label} in this space.` }
    : { kind: "join-required", message: `Join this space to view ${label}.` };
  if (error?.status === 404) return { kind: "unavailable", message: `${label[0].toUpperCase()}${label.slice(1)} aren't available for this space.` };
  return { kind: "error", message: error?.message || `Couldn't load ${label}.` };
};

// Normalise both systems to one row shape.
const fromSocial = (s) => ({ key: `s${s.id}`, sys: "social", id: s.id, kind: s.space_type, name: s.name, description: s.description || "", category: s.category || "", privacy: s.privacy || "PUBLIC",
  members: Number(s.member_count || 0), joined: Boolean(s.joined), pending: s.membership_status === "PENDING", role: s.membership_role || "", owner: s.owner_name, ownerHandle: s.owner_username, area: "", cover: s.cover_data || "" });
const fromCommunity = (c) => ({ key: `c${c.id}`, sys: "community", id: c.id, kind: "COMMUNITY", name: c.name, description: c.description || "", category: c.category || "", privacy: c.privacy || "PUBLIC",
  members: Number(c.member_count || 0), joined: Boolean(c.joined), pending: false, role: "", owner: c.owner_name, ownerHandle: c.owner_username, area: c.topic || "", tags: c.tags || "", cover: c.live_thumbnail_data || "" });

function useApi(apiBase, getAuthHeaders) {
  const authRef = useRef(getAuthHeaders); authRef.current = getAuthHeaders;
  return useCallback(async (path, opts = {}) => {
    const r = await fetch(`${apiBase}${path}`, { cache: "no-store", ...opts, headers: { "Content-Type": "application/json", ...authRef.current(), ...(opts.headers || {}) } });
    const d = await r.json().catch(() => ({})); if (!r.ok || d.status === "error") { const e = new Error(d.message || "Request failed"); e.status = r.status; throw e; } return d;
  }, [apiBase]);
}

export default function SpacesV2({ apiBase = "", getAuthHeaders = () => ({}), user, me, onBack, onRequireLogin, onOpenChat, onOpenAudioSpace }) {
  const api = useApi(apiBase, getAuthHeaders); const top = useZenPageTop(true);
  const userKey = user?.id == null ? null : String(user.id);
  const signedIn = Boolean(userKey && userKey.trim());
  const [tab, setTab] = useState("COMMUNITY"); const [loadedData, setLoadedData] = useState({ userKey: null, rows: null, loadErrors: {}, audioRooms: null, audioError: "" }); const [facet, setFacet] = useState("");
  const [open, setOpen] = useState(null); const [create, setCreate] = useState(false); const [toast, setToast] = useState("");
  const requestId = useRef(0);
  const userKeyRef = useRef(userKey); userKeyRef.current = userKey;
  const currentData = accountScopedResult(loadedData, userKey);
  const rows = currentData?.rows ?? null; const loadErrors = currentData?.loadErrors || {};
  const audioRooms = currentData?.audioRooms ?? null; const audioError = currentData?.audioError || "";
  const load = useCallback(async () => {
    if (userKeyRef.current !== userKey) return null;
    const request = ++requestId.current;
    const [communityResult, socialResult, audioResult] = await Promise.all([
      signedIn ? api("/api/connect/bootstrap").then((data) => ({ data })).catch((error) => ({ error })) : Promise.resolve({ data: { communities: [] } }),
      signedIn ? api("/api/connect/groups-channels").then((data) => ({ data })).catch((error) => ({ error })) : Promise.resolve({ data: { spaces: [] } }),
      api("/api/connect/spaces/recommended?limit=8").then((data) => ({ data })).catch((error) => ({ error })),
    ]);
    if (request !== requestId.current || userKeyRef.current !== userKey) return null;
    const errors = {
      community: communityResult.error
        ? (communityResult.error.message || "Unable to load Communities.")
        : Array.isArray(communityResult.data?.communities) ? "" : "Communities returned an incomplete response.",
      social: socialResult.error
        ? (socialResult.error.message || "Unable to load Groups and Channels.")
        : Array.isArray(socialResult.data?.spaces) ? "" : "Groups and Channels returned an incomplete response.",
    };
    const communities = (communityResult.data?.communities || []).filter((c) => !["LIVE", "SPACE"].includes(String(c.community_type || "").toUpperCase())).map(fromCommunity);
    const groups = (socialResult.data?.spaces || []).filter((s) => ["GROUP", "CHANNEL"].includes(String(s.space_type || "").toUpperCase())).map(fromSocial);
    const nextRows = [...communities, ...groups];
    const audioRows = Array.isArray(audioResult.data?.spaces) ? audioResult.data.spaces : null;
    const nextAudioError = audioResult.error ? (audioResult.error.message || "Unable to load audio Spaces.") : audioRows ? "" : "Audio Spaces returned an incomplete response.";
    setLoadedData({ userKey, rows: nextRows, loadErrors: errors, audioRooms: audioRows || [], audioError: nextAudioError });
    return { rows: nextRows, errors };
  }, [api, signedIn, userKey]);
  useEffect(() => {
    setOpen(null); setCreate(false);
    load();
    return () => { requestId.current += 1; };
  }, [load]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 2600); return () => clearTimeout(t); }, [toast]);
  const ofTab = (rows || []).filter((r) => r.kind === tab);
  // C08 proof: "Your Spaces" lists everything you belong to (a Community, a Group and a Space side by side); the tabs filter discovery.
  const mine = (rows || []).filter((r) => r.joined || r.pending);
  // Facets come only from what exists: categories and topics of open spaces of this type, plus your own service area.
  const facets = useMemo(() => { const set = new Map(); const add = (v) => { const k = String(v || "").trim(); if (k && k.length <= 24 && !set.has(k.toLowerCase())) set.set(k.toLowerCase(), k); };
    ofTab.forEach((r) => { add(cat(r.category)); add(r.area); String(r.tags || "").split(/[,#]/).forEach(add); }); if (me?.service_area) add(me.service_area);
    return [...set.values()].filter((v) => !/^(community|general)$/i.test(v)).slice(0, 8); }, [ofTab, me?.service_area]);
  const found = ofTab.filter((r) => !r.joined && !r.pending && (!facet || [r.category, r.area, r.tags, r.name, r.description].join(" ").toLowerCase().includes(facet.toLowerCase())));
  const join = async (r) => {
    if (!signedIn) return onRequireLogin?.();
    const accountAtStart = userKey;
    try {
      const d = await api(membershipPath(r, "join"), { method: "POST", body: "{}" });
      if (userKeyRef.current !== accountAtStart) return;
      await load();
      if (userKeyRef.current !== accountAtStart) return;
      setToast(d.membershipStatus === "PENDING" ? "Request sent — the owner will approve it" : `Joined ${r.name}`);
    } catch (e) {
      if (userKeyRef.current === accountAtStart) setToast(e.message || "Unable to join.");
    }
  };
  const listError = loadErrors[tab === "COMMUNITY" ? "community" : "social"];
  const audioSpaces = (audioRooms || []).filter((room) => String(room.community_type || "").toUpperCase() === "SPACE");
  const openAudioSpace = (room) => {
    if (onOpenAudioSpace) onOpenAudioSpace(room);
    else setToast("Audio Space opening isn't connected in this entry yet.");
  };
  const openedRow = open && rows !== null ? rows.find((r) => r.key === open) : null;
  if (openedRow) return <CommunityV2 api={api} row={openedRow} onBack={() => { setOpen(null); load(); }} onJoin={join} user={user} onOpenChat={onOpenChat} setToast={setToast} toast={toast} reload={load} />;
  return (
    <div className="sp2 page" role="region" aria-label="Spaces" style={{ top }}>
      <main className="sp2-in">
        <div className="sp2-head"><button className="sp2-ib" aria-label="Back" onClick={onBack}>{I.back}</button><h1>Spaces</h1></div>
        <div role="tablist" aria-label="Space types" className="sp2-seg">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setFacet(""); }}>{l}</button>)}
        </div>
        <section className="sp2-sec"><h2>Your Spaces</h2>
          {rows === null ? <p className="sp2-muted" role="status">Loading…</p>
            : !signedIn ? <p className="sp2-empty">Sign in to see the Spaces you have joined.</p>
            : !mine.length && (loadErrors.community || loadErrors.social) ? <p className="sp2-note err" role="alert">Your Spaces couldn't be loaded. <button className="sp2-link" type="button" onClick={load}>Retry</button></p>
            : !mine.length ? <p className="sp2-empty">You haven't joined any spaces yet.</p>
            : <div className="sp2-card">{mine.map((r) => <button key={r.key} className="sp2-row" onClick={() => setOpen(r.key)}>
                <span className="sp2-ic">{ICON[r.kind]}</span>
                <span className="sp2-t"><b>{r.name}</b><small>{r.privacy !== "PUBLIC" && I.lock}{KIND[r.kind]} · {r.pending ? "request pending" : `${r.members} ${r.members === 1 ? "member" : "members"}`}</small></span>{I.chev}</button>)}</div>}
          {rows !== null && signedIn && (loadErrors.community || loadErrors.social) && <p className="sp2-note err" role="alert">Some Spaces may be missing because a list couldn't be loaded. <button className="sp2-link" type="button" onClick={load}>Retry</button></p>}
        </section>
        <section className="sp2-sec"><h2>Audio Spaces</h2>
          {audioRooms === null ? <p className="sp2-muted" role="status">Loading audio Spaces…</p>
            : audioError ? <p className="sp2-note err" role="alert">{audioError} <button className="sp2-link" type="button" onClick={load}>Retry</button></p>
            : !audioSpaces.length ? <p className="sp2-empty">No open audio Spaces right now.</p>
            : <div className="sp2-card">{audioSpaces.map((room) => <button key={room.id} type="button" className="sp2-row" onClick={() => openAudioSpace(room)}>
                <span className="sp2-ic">{I.audio}</span>
                <span className="sp2-t"><b>{room.name}</b><small>Audio Space · {String(room.session_status || "Available").toLowerCase()}</small></span>{I.chev}</button>)}</div>}
        </section>
        <section className="sp2-sec"><h2>Find {PLURAL[tab]} by interest and area</h2>
          {facets.length > 0 && <div className="sp2-chips">{facets.map((f) => <button key={f} aria-pressed={facet === f} onClick={() => setFacet(facet === f ? "" : f)}>{f}</button>)}</div>}
          {rows === null ? <p className="sp2-muted" role="status">Loading…</p>
            : !signedIn ? <p className="sp2-empty">Sign in to find and join {PLURAL[tab]}.</p>
            : listError ? <p className="sp2-note err" role="alert">{listError} <button className="sp2-link" type="button" onClick={load}>Retry</button></p>
            : !found.length ? <p className="sp2-empty">{facet ? `Nothing open for “${facet}” yet.` : `No open ${PLURAL[tab]} to join right now.`}</p>
            : <div className="sp2-card">{found.map((r) => <div key={r.key} className="sp2-row as-div">
                <button className="sp2-open" onClick={() => setOpen(r.key)}><span className="sp2-ic">{ICON[r.kind]}</span>
                  <span className="sp2-t"><b>{r.name}</b><small>{r.privacy !== "PUBLIC" && I.lock}{[KIND[r.kind], cat(r.category), `${r.members} ${r.members === 1 ? "member" : "members"}`].filter(Boolean).join(" · ")}</small></span></button>
                <button className="sp2-join" onClick={() => join(r)}>{r.privacy === "PRIVATE" ? "Ask to join" : "Join"}</button></div>)}</div>}
        </section>
        <button className="sp2-cta" onClick={() => (signedIn ? setCreate(true) : onRequireLogin?.())}>{I.plus}{tab === "CHANNEL" ? "Create a channel" : tab === "GROUP" ? "Create a group" : "Create a group or channel"}</button>
      </main>
      {create && <CreateSheet api={api} defaultKind={tab === "CHANNEL" ? "CHANNEL" : "GROUP"} onClose={() => setCreate(false)} onCreated={async (s) => {
        const accountAtStart = userKey;
        if (userKeyRef.current !== accountAtStart) return;
        setCreate(false);
        await load();
        if (userKeyRef.current !== accountAtStart) return;
        setToast(`${s.name} is ready`); setOpen(`s${s.id}`);
      }} />}
      {toast && <div className="sp2-toast" role="status">{toast}</div>}
    </div>
  );
}

function CreateSheet({ api, defaultKind, onClose, onCreated }) {
  const [name, setName] = useState(""); const [kind, setKind] = useState(defaultKind); const [privacy, setPrivacy] = useState("PUBLIC"); const [desc, setDesc] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const kindLabel = kind === "CHANNEL" ? "channel" : "group";
  const go = async () => { if (name.trim().length < 3) return setErr("Give it a name of at least 3 letters."); setBusy(true); setErr("");
    try { const d = await api("/api/connect/groups-channels", { method: "POST", body: JSON.stringify({ name: name.trim(), spaceType: kind, privacy, description: desc.trim() }) }); onCreated(d.space || d.group || d); }
    catch (e) { setErr(e.message || "Unable to create."); } finally { setBusy(false); } };
  return (
    <div className="sp2-sheet-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="sp2-sheet" role="dialog" aria-label={`Create a ${kindLabel}`}>
        <div className="sp2-sh-h"><b>Create a {kindLabel}</b><button className="sp2-ib" aria-label="Close" onClick={onClose}>{I.x}</button></div>
        <label className="sp2-field"><span>Name</span><input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Warangal Makers" /></label>
        <label className="sp2-field"><span>About (optional)</span><textarea rows={2} maxLength={500} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What is this space for?" /></label>
        <div className="sp2-pick" role="group" aria-label="Type"><span>Type</span>{[["GROUP", "Group"], ["CHANNEL", "Channel"]].map(([k, l]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
        <div className="sp2-pick" role="group" aria-label="Who can join"><span>Who can join</span>{[["PUBLIC", "Anyone"], ["PRIVATE", "Approved"], ["INVITE_ONLY", "Invite only"]].map(([k, l]) => <button key={k} aria-pressed={privacy === k} onClick={() => setPrivacy(k)}>{l}</button>)}</div>
        {err && <p className="sp2-note err" role="alert">{err}</p>}
        <button className="sp2-cta" disabled={busy} onClick={go}>{busy ? "Creating…" : "Create"}</button>
      </section>
    </div>
  );
}

export function CommunityV2({ api, row, user, onBack, onJoin, onOpenChat, setToast, toast, reload }) {
  const top = useZenPageTop(true);
  const [tab, setTab] = useState("Posts"); const [posts, setPosts] = useState(null); const [members, setMembers] = useState(null);
  const [postState, setPostState] = useState({ kind: "loading" }); const [memberState, setMemberState] = useState({ kind: "loading" });
  const [detailRetry, setDetailRetry] = useState(0); const [report, setReport] = useState(false); const [membershipBusy, setMembershipBusy] = useState(false);
  const social = row?.sys === "social";
  useEffect(() => {
    let live = true;
    if (!row) return () => { live = false; };
    if (!social) {
      setPosts([]); setMembers([]);
      setPostState({ kind: "unavailable", message: "Posts aren't available for this community here yet." });
      setMemberState({ kind: "unavailable", message: "The member list isn't available for this community here yet." });
      return () => { live = false; };
    }
    setPosts(null); setMembers(null); setPostState({ kind: "loading" }); setMemberState({ kind: "loading" });
    const read = (path) => api(path).then((data) => ({ data })).catch((error) => ({ error }));
    Promise.all([
      read(`/api/connect/groups-channels/${row.id}/messages`),
      read(`/api/connect/groups-channels/${row.id}/members`),
    ]).then(([postResult, memberResult]) => {
      if (!live) return;
      if (postResult.data) {
        if (Array.isArray(postResult.data.messages)) {
          setPosts(postResult.data.messages); setPostState({ kind: "ready" });
        } else {
          setPosts([]); setPostState({ kind: "error", message: "Posts returned an incomplete response." });
        }
      } else {
        setPosts([]); setPostState(readFailure(postResult.error, row.joined, "posts"));
      }
      if (memberResult.data) {
        if (Array.isArray(memberResult.data.members)) {
          setMembers(memberResult.data.members); setMemberState({ kind: "ready" });
        } else {
          setMembers([]); setMemberState({ kind: "error", message: "The member list returned an incomplete response." });
        }
      } else {
        setMembers([]); setMemberState(readFailure(memberResult.error, row.joined, "members"));
      }
    });
    return () => { live = false; };
  }, [api, row?.id, social, row?.joined, detailRetry]);
  if (!row) return null;
  const mods = (members || []).filter((m) => ["OWNER", "ADMIN", "MODERATOR"].includes(String(m.role).toUpperCase()));
  const modLine = mods.length ? `Moderated by ${mods.map((m) => first(m.full_name)).join(" and ")}` : row.owner ? `Moderated by ${first(row.owner)}` : "";
  const leave = async () => {
    if (membershipBusy) return;
    setMembershipBusy(true);
    let mutationError = null;
    try { await api(membershipPath(row, "leave"), { method: "POST", body: "{}" }); } catch (error) { mutationError = error; }
    try {
      let readback;
      try { readback = await reload(); } catch (error) {
        setToast(error?.message || "Couldn't confirm your membership changed. Refresh Spaces to check.");
        return;
      }
      const sourceError = readback?.errors?.[social ? "social" : "community"];
      if (!readback || sourceError) {
        setToast("Couldn't confirm your membership changed. Refresh Spaces to check.");
        return;
      }
      const current = readback.rows.find((item) => item.key === row.key);
      if (current?.joined || current?.pending) {
        setToast(mutationError?.message || `Couldn't confirm that you left ${row.name}.`);
        return;
      }
      setToast(`You left ${row.name}`);
    } finally { setMembershipBusy(false); }
  };
  const owner = String(row.role).toUpperCase() === "OWNER";
  return (
    <div className="sp2 page" role="region" aria-label={row.name} style={{ top }}>
      <main className="sp2-in c09">
        <div className="sp2-head"><button className="sp2-ib" aria-label="Back" onClick={onBack}>{I.back}</button><h1>{KIND[row.kind]}</h1></div>
        <section className="sp2-hero">
          <div className="sp2-cover" aria-hidden="true">{row.cover ? <img src={row.cover} alt="" /> : ICON[row.kind]}</div>
          <div className="sp2-title">
            <div className="g"><h2>{row.name}</h2><p>{[KIND[row.kind], `${row.members} ${row.members === 1 ? "member" : "members"}`, row.area || cat(row.category)].filter(Boolean).join(" · ")}</p></div>
            {row.joined ? <button className="sp2-joined" aria-pressed="true" disabled={owner || membershipBusy} onClick={leave} title={owner ? "You own this space" : "Leave"}>{I.check}{membershipBusy ? "Leaving…" : "Joined"}</button>
              : row.pending ? <button className="sp2-joined" disabled>Requested</button>
              : <button className="sp2-joinbig" onClick={() => onJoin(row)}>{row.privacy === "PRIVATE" ? "Ask to join" : "Join"}</button>}
          </div>
        </section>
        <div role="tablist" aria-label="Community sections" className="sp2-tabs">
          {["Posts", "Events", "Members", "Rules"].map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>)}
        </div>
        {tab === "Posts" && (postState.kind === "loading" ? <p className="sp2-muted" role="status">Loading posts…</p>
          : postState.kind !== "ready" ? <p className={`sp2-note${postState.kind === "error" ? " err" : ""}`} role={postState.kind === "error" || postState.kind === "forbidden" ? "alert" : "status"}>{postState.message}{postState.kind === "error" && <> <button className="sp2-link" type="button" onClick={() => setDetailRetry((n) => n + 1)}>Retry</button></>}</p>
          : !posts?.length ? (
            <div style={{ textAlign: "center", padding: "16px 0" }}>
              <p className="sp2-empty" style={{ margin: "0 0 12px" }}>No posts yet. Start the conversation!</p>
              {social && row.joined && onOpenChat && <button type="button" className="sp2-cta" onClick={() => onOpenChat(row)}>Start the conversation</button>}
            </div>
          ) : (
            <div className="sp2-posts">
              {posts.slice(-8).reverse().map((m) => <article key={m.id} className="sp2-post"><b>{first(m.full_name) || "Member"}</b><span>{ago(m.created_at)}</span><p>{m.body || (m.message_type ? `[${String(m.message_type).toLowerCase()}]` : "")}</p></article>)}
              {social && row.joined && onOpenChat && <button type="button" className="sp2-link" onClick={() => onOpenChat(row)}>Open the conversation</button>}
            </div>
          ))}
        {tab === "Events" && <p className="sp2-empty">Events and RSVP aren't available for this space yet.</p>}
        {tab === "Members" && (memberState.kind === "loading" ? <p className="sp2-muted" role="status">Loading members…</p>
          : memberState.kind !== "ready" ? <p className={`sp2-note${memberState.kind === "error" ? " err" : ""}`} role={memberState.kind === "error" || memberState.kind === "forbidden" ? "alert" : "status"}>{memberState.message}{memberState.kind === "error" && <> <button className="sp2-link" type="button" onClick={() => setDetailRetry((n) => n + 1)}>Retry</button></>}</p>
          : !members?.length ? <p className="sp2-empty">No members are listed yet.</p>
          : <div className="sp2-card">{members.slice(0, 50).map((m) => <div className="sp2-mem" key={m.public_username || m.full_name}><span className="sp2-av">{String(m.full_name || "H").slice(0, 1)}</span>
              <span className="sp2-t"><b>{m.full_name}{m.is_self ? " (you)" : ""}</b><small>{String(m.role || "member").toLowerCase()}{m.status === "PENDING" ? " · pending" : ""}</small></span></div>)}</div>)}
        {tab === "Rules" && <p className="sp2-empty">Rules aren't available for this space yet.</p>}
        <div className="sp2-foot"><p>{modLine}</p><button className="sp2-link" onClick={() => setReport(true)}>Report</button></div>
      </main>
      {report && <ReportSheet api={api} row={row} onClose={() => setReport(false)} onDone={() => { setReport(false); setToast("Thanks — our safety team will review this."); }} />}
      {toast && <div className="sp2-toast" role="status">{toast}</div>}
    </div>
  );
}

function ReportSheet({ api, row, onClose, onDone }) {
  const [reason, setReason] = useState("SPAM"); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const send = async () => { setBusy(true); setErr(""); try { await api("/api/connect/trust-moderation/report", { method: "POST", body: JSON.stringify({ entityType: row.sys === "social" ? row.kind : "COMMUNITY", entityId: String(row.id), reason, details: `Reported from Spaces: ${row.name}` }) }); onDone(); } catch (e) { setErr(e.message || "Unable to send report."); } finally { setBusy(false); } };
  return (
    <div className="sp2-sheet-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="sp2-sheet" role="dialog" aria-label="Report">
        <div className="sp2-sh-h"><b>Report {row.name}</b><button className="sp2-ib" aria-label="Close" onClick={onClose}>{I.x}</button></div>
        <div className="sp2-reasons" role="radiogroup" aria-label="Reason">{[["SPAM", "Spam or scams"], ["HARASSMENT", "Harassment or hate"], ["UNSAFE", "Unsafe for children"], ["OTHER", "Something else"]].map(([k, l]) => <button key={k} role="radio" aria-checked={reason === k} onClick={() => setReason(k)}>{l}</button>)}</div>
        {err && <p className="sp2-note err" role="alert">{err}</p>}
        <button className="sp2-cta" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send report"}</button>
      </section>
    </div>
  );
}
