// HOWDI Connect — Zen v2 C08 Spaces + C09 Community (project/C08-Connect-Spaces.dc.html, C09-Connect-Community.dc.html,
// founder-approved). Real data only:
//   Communities tab → GET /api/connect/bootstrap → communities (non-realtime types) · join POST /api/connect/communities/:id/join
//   Groups / Channels → GET /api/connect/groups-channels?type=GROUP|CHANNEL · join/leave POST …/:id/(join|leave)
//   C09 Posts → GET …/:id/messages · Members → GET …/:id/members · Report → POST /api/connect/trust-moderation/report
// Not wired (no backend — CODEX-API-CONTRACT §G9): Community as its own space type with area/cover (S8-CM1), Events + RSVP (S9-EV1),
// Rules (S9-RU1), community members/posts for the Communities system (S9-CM2), interest/area discovery facets (S8-DF1).
// ZEN V2 CONSISTENT — NEW PROPOSAL / FOUNDER VISUAL APPROVAL PENDING: the "Create a community" sheet (C08's button links to C14,
// which is the post composer; there is no approved space-creation screen).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useZenPageTop } from "./zenPage.js";
import { REQUEST_GATE, boundaryOf, gateError, mayStartRequest, settleIfCurrent } from "./connect-request-gate.mjs";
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

// Normalise both systems to one row shape.
const fromSocial = (s) => ({ key: `s${s.id}`, sys: "social", id: s.id, kind: s.space_type, name: s.name, description: s.description || "", category: s.category || "", privacy: s.privacy || "PUBLIC",
  members: Number(s.member_count || 0), joined: Boolean(s.joined), pending: s.membership_status === "PENDING", role: s.membership_role || "", owner: s.owner_name, ownerHandle: s.owner_username, area: "", cover: s.cover_data || "" });
const fromCommunity = (c) => ({ key: `c${c.id}`, sys: "community", id: c.id, kind: "COMMUNITY", name: c.name, description: c.description || "", category: c.category || "", privacy: c.privacy || "PUBLIC",
  members: Number(c.member_count || 0), joined: Boolean(c.joined), pending: false, role: "", owner: c.owner_name, ownerHandle: c.owner_username, area: c.topic || "", tags: c.tags || "", cover: c.live_thumbnail_data || "" });

export function spacesSessionState(user, sessionBoundary) {
  const signedIn = Boolean(user);
  const boundary = boundaryOf(sessionBoundary);
  return { signedIn, boundary, ready: !signedIn || boundary !== null, key: signedIn ? (boundary ? `session:${boundary}` : "unvalidated") : "guest" };
}

export function spacesRequestGate({ instanceKey, currentKey, signedIn, boundary }) {
  if (instanceKey !== currentKey) return REQUEST_GATE.STALE;
  if (!mayStartRequest({ signedIn, boundary })) return REQUEST_GATE.NO_SESSION;
  return null;
}

function useApi(apiBase, getAuthHeaders, sessionState, activeScopeRef) {
  const authRef = useRef(getAuthHeaders); authRef.current = getAuthHeaders;
  const { key: instanceKey, signedIn, boundary } = sessionState;
  return useCallback((path, opts = {}) => {
    const currentKey = activeScopeRef.current;
    const blocked = spacesRequestGate({ instanceKey, currentKey, signedIn, boundary });
    if (blocked) return Promise.reject(gateError(blocked));
    return settleIfCurrent(instanceKey, () => activeScopeRef.current, (async () => {
      const r = await fetch(`${apiBase}${path}`, { cache: "no-store", ...opts, headers: { "Content-Type": "application/json", ...authRef.current(), ...(opts.headers || {}) } });
      const d = await r.json().catch(() => ({})); if (!r.ok || d.status === "error") { const e = new Error(d.message || "Request failed"); e.status = r.status; e.code = d.code || ""; throw e; } return d;
    })());
  }, [apiBase, instanceKey, signedIn, boundary, activeScopeRef]);
}

// A successful response with no rows is different from a failed or malformed response.
export async function loadSpaceRows(api) {
  const [bootstrap, social] = await Promise.all([api("/api/connect/bootstrap"), api("/api/connect/groups-channels")]);
  if (bootstrap?.status !== "success" || social?.status !== "success" || !Array.isArray(bootstrap.communities) || !Array.isArray(social.spaces)) throw new Error("Spaces aren't available right now.");
  return [
    ...bootstrap.communities.filter((c) => !["LIVE", "SPACE"].includes(String(c.community_type || "").toUpperCase())).map(fromCommunity),
    ...social.spaces.map(fromSocial),
  ];
}

export async function loadCommunityRows(api, id, resource) {
  const data = await api(`/api/connect/groups-channels/${id}/${resource}`);
  const rows = data?.[resource];
  if (data?.status !== "success" || !Array.isArray(rows)) throw new Error(`${resource === "members" ? "Members" : "Posts"} aren't available right now.`);
  return rows;
}

export const spaceFailureKind = (error) => error?.status === 401 ? "auth" : error?.status === 403 ? "denied" : "error";

export default function SpacesV2(props) {
  const sessionState = spacesSessionState(props.user, props.sessionBoundary);
  const activeScopeRef = useRef(sessionState.key);
  activeScopeRef.current = sessionState.key;
  const top = useZenPageTop(true);
  if (!sessionState.ready) return (
    <div className="sp2 page" role="region" aria-label="Spaces" style={{ top }}>
      <main className="sp2-in"><div className="sp2-head"><button className="sp2-ib" aria-label="Back" onClick={props.onBack}>{I.back}</button><h1>Spaces</h1></div>
        <p className="sp2-note" role="status">Checking your session before loading Spaces…</p>
        <button type="button" className="sp2-link" onClick={() => props.onRequireLogin?.()}>Sign in again</button>
      </main>
    </div>
  );
  return <SpacesSession key={sessionState.key} {...props} sessionState={sessionState} activeScopeRef={activeScopeRef} top={top} />;
}

function SpacesSession({ apiBase = "", getAuthHeaders = () => ({}), user, me, onBack, onRequireLogin, onOpenChat, sessionState, activeScopeRef, top }) {
  const api = useApi(apiBase, getAuthHeaders, sessionState, activeScopeRef);
  const [tab, setTab] = useState("COMMUNITY"); const [rows, setRows] = useState(null); const [err, setErr] = useState(""); const [facet, setFacet] = useState("");
  const [open, setOpen] = useState(null); const [create, setCreate] = useState(false); const [toast, setToast] = useState("");
  const [loadState, setLoadState] = useState(() => user ? "loading" : "auth");
  const requestId = useRef(0);
  const load = useCallback(async ({ preserve = false } = {}) => {
    const request = ++requestId.current;
    if (!user) { setRows(null); setOpen(null); setErr(""); setLoadState("auth"); return; }
    setLoadState("loading"); setErr("");
    if (!preserve) setRows(null);
    try {
      const next = await loadSpaceRows(api);
      if (request !== requestId.current) return;
      setRows(next); setLoadState("ready");
    } catch (e) {
      if (request !== requestId.current) return;
      setRows(null); setErr(e.message || "Unable to load Spaces."); setLoadState(spaceFailureKind(e));
    }
  }, [api, user]);
  useEffect(() => { load(); return () => { requestId.current += 1; }; }, [load]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 2600); return () => clearTimeout(t); }, [toast]);
  const ofTab = (rows || []).filter((r) => r.kind === tab);
  // C08 proof: "Your Spaces" lists everything you belong to (a Community, a Group and a Space side by side); the tabs filter discovery.
  const mine = (rows || []).filter((r) => r.joined || r.pending);
  // Facets come only from what exists: categories and topics of open spaces of this type, plus your own service area.
  const facets = useMemo(() => { const set = new Map(); const add = (v) => { const k = String(v || "").trim(); if (k && k.length <= 24 && !set.has(k.toLowerCase())) set.set(k.toLowerCase(), k); };
    ofTab.forEach((r) => { add(cat(r.category)); add(r.area); String(r.tags || "").split(/[,#]/).forEach(add); }); if (me?.service_area) add(me.service_area);
    return [...set.values()].filter((v) => !/^(community|general)$/i.test(v)).slice(0, 8); }, [ofTab, me?.service_area]);
  const found = ofTab.filter((r) => !r.joined && !r.pending && (!facet || [r.category, r.area, r.tags, r.name, r.description].join(" ").toLowerCase().includes(facet.toLowerCase())));
  const join = async (r) => { if (!user) return onRequireLogin?.();
    try { const d = r.sys === "social" ? await api(`/api/connect/groups-channels/${r.id}/join`, { method: "POST", body: "{}" }) : await api(`/api/connect/communities/${r.id}/join`, { method: "POST", body: "{}" });
      setToast(d.membershipStatus === "PENDING" ? "Request sent — the owner will approve it" : `Joined ${r.name}`); await load({ preserve: true }); } catch (e) { setToast(e.message || "Unable to join."); } };
  if (open && user && loadState === "ready") return <CommunityV2 key={`${sessionState.key}:${open}`} api={api} row={rows?.find((r) => r.key === open) || null} onBack={() => { setOpen(null); load(); }} onJoin={join} user={user} onRequireLogin={onRequireLogin} onOpenChat={onOpenChat} setToast={setToast} toast={toast} reload={load} />;
  return (
    <div className="sp2 page" role="region" aria-label="Spaces" style={{ top }}>
      <main className="sp2-in">
        <div className="sp2-head"><button className="sp2-ib" aria-label="Back" onClick={onBack}>{I.back}</button><h1>Spaces</h1></div>
        <div role="tablist" aria-label="Space types" className="sp2-seg">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setFacet(""); }}>{l}</button>)}
        </div>
        <section className="sp2-sec"><h2>Your Spaces</h2>
          {loadState === "loading" ? <p className="sp2-muted" role="status">Loading Spaces…</p>
            : loadState === "auth" ? <div className="sp2-note" role="status">Sign in to see your Spaces. <button type="button" className="sp2-link" onClick={() => onRequireLogin?.()}>Sign in</button></div>
            : loadState === "denied" ? <p className="sp2-note err" role="alert">You don't have permission to view these Spaces.</p>
            : loadState === "error" ? <div className="sp2-note err" role="alert">{err || "Unable to load Spaces."} <button type="button" className="sp2-link" onClick={() => load()}>Retry loading Spaces</button></div>
            : !mine.length ? <p className="sp2-empty">You haven't joined any spaces yet.</p>
            : <div className="sp2-card">{mine.map((r) => <button key={r.key} className="sp2-row" onClick={() => setOpen(r.key)}>
                <span className="sp2-ic">{ICON[r.kind]}</span>
                <span className="sp2-t"><b>{r.name}</b><small>{r.privacy !== "PUBLIC" && I.lock}{KIND[r.kind]} · {r.pending ? "request pending" : `${r.members} ${r.members === 1 ? "member" : "members"}`}</small></span>{I.chev}</button>)}</div>}
        </section>
        {loadState === "ready" && <section className="sp2-sec"><h2>Find {PLURAL[tab]} by interest and area</h2>
          {facets.length > 0 && <div className="sp2-chips">{facets.map((f) => <button key={f} aria-pressed={facet === f} onClick={() => setFacet(facet === f ? "" : f)}>{f}</button>)}</div>}
          {rows !== null && (!found.length ? <p className="sp2-empty">{facet ? `Nothing open for “${facet}” yet.` : `No open ${PLURAL[tab]} to join right now.`}</p>
            : <div className="sp2-card">{found.map((r) => <div key={r.key} className="sp2-row as-div">
                <button className="sp2-open" onClick={() => setOpen(r.key)}><span className="sp2-ic">{ICON[r.kind]}</span>
                  <span className="sp2-t"><b>{r.name}</b><small>{r.privacy !== "PUBLIC" && I.lock}{[KIND[r.kind], cat(r.category), `${r.members} ${r.members === 1 ? "member" : "members"}`].filter(Boolean).join(" · ")}</small></span></button>
                <button className="sp2-join" onClick={() => join(r)}>{r.privacy === "PRIVATE" ? "Ask to join" : "Join"}</button></div>)}</div>)}
        </section>}
        <button className="sp2-cta" onClick={() => (user ? setCreate(true) : onRequireLogin?.())}>{I.plus}Create a community</button>
      </main>
      {create && <CreateSheet api={api} defaultKind={tab === "CHANNEL" ? "CHANNEL" : "GROUP"} onClose={() => setCreate(false)} onCreated={async (s) => { setCreate(false); setToast(`${s.name} is ready`); await load(); setOpen(`s${s.id}`); }} />}
      {toast && <div className="sp2-toast" role="status">{toast}</div>}
    </div>
  );
}

function CreateSheet({ api, defaultKind, onClose, onCreated }) {
  const [name, setName] = useState(""); const [kind, setKind] = useState(defaultKind); const [privacy, setPrivacy] = useState("PUBLIC"); const [desc, setDesc] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const go = async () => { if (name.trim().length < 3) return setErr("Give it a name of at least 3 letters."); setBusy(true); setErr("");
    try { const d = await api("/api/connect/groups-channels", { method: "POST", body: JSON.stringify({ name: name.trim(), spaceType: kind, privacy, description: desc.trim() }) }); onCreated(d.space || d.group || d); }
    catch (e) { setErr(e.message || "Unable to create."); } finally { setBusy(false); } };
  return (
    <div className="sp2-sheet-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="sp2-sheet" role="dialog" aria-label="Create a community">
        <div className="sp2-sh-h"><b>Create a community</b><button className="sp2-ib" aria-label="Close" onClick={onClose}>{I.x}</button></div>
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

export function CommunityV2({ api, row, user, onBack, onJoin, onRequireLogin, onOpenChat, setToast, toast, reload }) {
  const top = useZenPageTop(true);
  const [tab, setTab] = useState("Posts"); const [posts, setPosts] = useState(null); const [members, setMembers] = useState(null); const [postFailure, setPostFailure] = useState(""); const [memberFailure, setMemberFailure] = useState(""); const [report, setReport] = useState(false); const [retryKey, setRetryKey] = useState(0);
  const social = row?.sys === "social";
  useEffect(() => { if (!row || !social) { setPosts([]); setMembers([]); return; } let live = true;
    setPosts(null); setMembers(null); setPostFailure(""); setMemberFailure("");
    if (!user) { setPostFailure("auth"); setMemberFailure("auth"); return () => { live = false; }; }
    loadCommunityRows(api, row.id, "messages").then((next) => { if (live) setPosts(next); }).catch((e) => { if (live) setPostFailure(spaceFailureKind(e)); });
    loadCommunityRows(api, row.id, "members").then((next) => { if (live) setMembers(next); }).catch((e) => { if (live) setMemberFailure(spaceFailureKind(e)); });
    return () => { live = false; }; }, [api, row?.id, social, row?.joined, user, retryKey]);
  const resourceState = (failure, label) => failure === "auth"
    ? <div className="sp2-note" role="status">Sign in to see {label}. <button type="button" className="sp2-link" onClick={() => onRequireLogin?.()}>Sign in</button></div>
    : failure === "denied" ? <p className="sp2-note err" role="alert">You don't have permission to view {label}.</p>
      : <div className="sp2-note err" role="alert">Couldn't load {label}. <button type="button" className="sp2-link" onClick={() => setRetryKey((n) => n + 1)}>Retry loading {label}</button></div>;
  if (!row) return null;
  const mods = (members || []).filter((m) => ["OWNER", "ADMIN", "MODERATOR"].includes(String(m.role).toUpperCase()));
  const modLine = mods.length ? `Moderated by ${mods.map((m) => first(m.full_name)).join(" and ")}` : row.owner ? `Moderated by ${first(row.owner)}` : "";
  const leave = async () => { try { await api(`/api/connect/groups-channels/${row.id}/leave`, { method: "POST", body: "{}" }); setToast(`You left ${row.name}`); await reload(); } catch (e) { setToast(e.message || "Unable to leave."); } };
  const owner = String(row.role).toUpperCase() === "OWNER";
  return (
    <div className="sp2 page" role="region" aria-label={row.name} style={{ top }}>
      <main className="sp2-in c09">
        <div className="sp2-head"><button className="sp2-ib" aria-label="Back" onClick={onBack}>{I.back}</button><h1>{KIND[row.kind]}</h1></div>
        <section className="sp2-hero">
          <div className="sp2-cover" aria-hidden="true">{row.cover ? <img src={row.cover} alt="" /> : ICON[row.kind]}</div>
          <div className="sp2-title">
            <div className="g"><h2>{row.name}</h2><p>{[KIND[row.kind], `${row.members} ${row.members === 1 ? "member" : "members"}`, row.area || cat(row.category)].filter(Boolean).join(" · ")}</p></div>
            {row.joined ? <button className="sp2-joined" aria-pressed="true" disabled={owner} onClick={leave} title={owner ? "You own this space" : "Leave"}>{I.check}Joined</button>
              : row.pending ? <button className="sp2-joined" disabled>Requested</button>
              : <button className="sp2-joinbig" onClick={() => onJoin(row)}>{row.privacy === "PRIVATE" ? "Ask to join" : "Join"}</button>}
          </div>
        </section>
        <div role="tablist" aria-label="Community sections" className="sp2-tabs">
          {["Posts", "Events", "Members", "Rules"].map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>)}
        </div>
        {tab === "Posts" && (postFailure ? resourceState(postFailure, "posts") : posts === null ? <p className="sp2-muted" role="status">Loading posts…</p> : !posts.length ? <p className="sp2-empty">No posts yet.</p>
          : <div className="sp2-posts">{posts.slice(-8).reverse().map((m) => <article key={m.id} className="sp2-post"><b>{first(m.full_name) || "Member"}</b><span>{ago(m.created_at)}</span><p>{m.body || (m.message_type ? `[${String(m.message_type).toLowerCase()}]` : "")}</p></article>)}
            {social && row.joined && onOpenChat && <button className="sp2-link" onClick={() => onOpenChat(row)}>Open the conversation</button>}</div>)}
        {tab === "Events" && <p className="sp2-empty">No events yet. Events and RSVP are coming to Spaces.</p>}
        {tab === "Members" && (memberFailure ? resourceState(memberFailure, "members") : members === null ? <p className="sp2-muted" role="status">Loading members…</p> : !members.length ? <p className="sp2-empty">{social ? "No members to show yet." : "The member list isn't available for this community yet."}</p>
          : <div className="sp2-card">{members.slice(0, 50).map((m) => <div className="sp2-mem" key={m.public_username || m.full_name}><span className="sp2-av">{String(m.full_name || "H").slice(0, 1)}</span>
              <span className="sp2-t"><b>{m.full_name}{m.is_self ? " (you)" : ""}</b><small>{String(m.role || "member").toLowerCase()}{m.status === "PENDING" ? " · pending" : ""}</small></span></div>)}</div>)}
        {tab === "Rules" && <p className="sp2-empty">{row.description ? row.description : "No rules posted yet."}</p>}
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
