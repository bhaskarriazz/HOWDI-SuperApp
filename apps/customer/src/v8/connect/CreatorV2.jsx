// HOWDI Connect — Zen v2 C15 Creator workspace + C16 Memberships (project/C15-Connect-Creator.dc.html, C16-Connect-Memberships.dc.html, founder-approved).
// C15: Back · Creator workspace; tabs Overview · Content · Community · Memberships · Insights · Earnings; "This week" tiles Views / New followers / Members;
// Safety card (held comments → Review); Earnings card (teal); "Boost a post".
// C16: Memberships — "<name> · <headline> · N tiers", tier rows (Supporter / Class Circle …), Add tier, "What fans see", cancel note, Publish tiers.
// Real data only: own Vibes (GET /api/v1/vibes/mine), own profile (GET /api/v8/me/profile) and its follower total (public-profile by username).
// C15-AN1: weekly Views / New followers from GET /api/v1/vibes/mine/insights (own data, session-derived). Not available — nothing faked: Members, C15-SF1 held-comment queue,
// C15-ER1 earnings (HPay HOLD), C16-PL1 creator-plans routes (money path, trust body.userId, no list-my-plans, no member counts; HPay HOLD).
// Tabs without a screen in the proof: Content = real list of your Vibes (NEW PROPOSAL), Community → Spaces, Memberships → C16, Insights / Earnings explain.
import { useCallback, useEffect, useRef, useState } from "react";
import { useZenPageTop } from "./zenPage.js";
import "./creator-v2.css";

import { withCustomerScope, useCustomerApi } from './CustomerScope.jsx';
const sv = (d, o = {}) => <svg width={o.s || 18} height={o.s || 18} viewBox="0 0 24 24" fill="none" stroke={o.stroke || "currentColor"} strokeWidth={o.w || 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I = {
  back: sv(<path d="M15 6l-6 6 6 6" />, { s: 22, w: 1.9 }),
  shield: sv(<><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" /><path d="M9 12l2 2 4-4" /></>, { s: 22 }),
  chev: sv(<path d="M9 6l6 6-6 6" />, { w: 2 }),
  trend: sv(<><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></>),
  heart: sv(<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" />, { s: 22 }),
  cap: sv(<><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5" /></>, { s: 22 }),
  plus: sv(<path d="M12 5v14M5 12h14" />, { w: 2 }),
  eye: sv(<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>, { s: 20 }),
};
const TABS = [["OVERVIEW", "Overview"], ["CONTENT", "Content"], ["COMMUNITY", "Community"], ["MEMBERSHIPS", "Memberships"], ["INSIGHTS", "Insights"], ["EARNINGS", "Earnings"]];
const n = (v) => Number(v || 0).toLocaleString("en-IN");
const weekLabel = () => { const e = new Date(); const s = new Date(e.getTime() - 6 * 864e5); const f = (d) => `${d.getDate()} ${d.toLocaleDateString("en-IN", { month: "short" })}`; return `${f(s)} – ${f(e)}`; };
const first = (s) => String(s || "").trim().split(/\s+/)[0] || "";

function useApi(apiBase, getAuthHeaders) {
  const authRef = useRef(getAuthHeaders); authRef.current = getAuthHeaders;
  return useCallback(async (path, opts = {}) => {
    const r = await fetch(`${apiBase}${path}`, { cache: "no-store", ...opts, headers: { "Content-Type": "application/json", ...authRef.current(), ...(opts.headers || {}) } });
    const d = await r.json().catch(() => ({})); if (!r.ok || d.status === "error") { const e = new Error(d.message || "Request failed"); e.status = r.status; throw e; } return d;
  }, [apiBase]);
}

function CreatorV2({ sessionScope, apiBase = "", getAuthHeaders = () => ({}), user, initialTab = "OVERVIEW", onBack, onRequireLogin, onOpenSpaces, onOpenStudio, onOpenSticker }) {
  const fallbackScope = { isCurrent: () => true };
  const effectiveScope = sessionScope && typeof sessionScope.isCurrent === "function" ? sessionScope : fallbackScope;
  const send = useApi(apiBase, getAuthHeaders);
  const customerApi = useCustomerApi(effectiveScope, send);
  const api = sessionScope ? customerApi : send;
  const top = useZenPageTop(true);
  const [tab, setTab] = useState(initialTab); const [me, setMe] = useState(null); const [vibes, setVibes] = useState(null); const [followers, setFollowers] = useState(null); const [ins, setIns] = useState(undefined); const [toast, setToast] = useState("");
  const insightRequest = useRef(0); const contentRequest = useRef(0); const [contentError,setContentError]=useState(false);
  const loadContent=useCallback(async()=>{const n=++contentRequest.current;setContentError(false);try{const d=await api("/api/v1/vibes/mine");if(effectiveScope.isCurrent()&&n===contentRequest.current)setVibes(d.items||[])}catch{if(effectiveScope.isCurrent()&&n===contentRequest.current)setContentError(true)}},[api, effectiveScope]);
  const loadInsights = useCallback(async (isLive = () => true, showLoading = false) => {
    const request = ++insightRequest.current;
    if (showLoading) setIns(undefined);
    try {
      const d = await api("/api/v1/vibes/mine/insights?days=7");
      if (!effectiveScope.isCurrent() || !isLive() || request !== insightRequest.current) return;
      setIns(d && d.status === "success" ? d : null);
    } catch {
      if (effectiveScope.isCurrent() && isLive() && request === insightRequest.current) setIns(null);
    }
  }, [api, effectiveScope]);
  useEffect(() => { if (!user) { onRequireLogin?.(); return undefined; } let live = true;
    api("/api/v8/me/profile").then((d) => { if (!live||!effectiveScope.isCurrent()) return; const p = d.profile || d; setMe(p.me || p);
      const h = (p.me || p).public_username || p.public_username; if (h) api(`/api/connect/public-profile/username/${encodeURIComponent(h)}`).then((x) => live && effectiveScope.isCurrent() && setFollowers(Number((x.profile || x).follower_count ?? (x.profile || x).followers_count ?? NaN))).catch(() => {}); }).catch(() => {});
    loadContent();
    loadInsights(() => live); return () => { live = false; insightRequest.current += 1; contentRequest.current += 1; }; }, [api, user, onRequireLogin, loadInsights, loadContent, effectiveScope]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 2800); return () => clearTimeout(t); }, [toast]);
  const pick = (k) => { if (k === "COMMUNITY") return onOpenSpaces?.(); setTab(k); };
  const name = first(me?.name || me?.full_name);
  if (tab === "MEMBERSHIPS") return <MembershipsV2 top={top} me={me} onBack={() => setTab("OVERVIEW")} tabs={<Tabs tab={tab} pick={pick} />} />;
  return (
    <div className="cw2 page" role="region" aria-label="Creator workspace" style={{ top }}>
      <main className="cw2-in">
        <div className="cw2-head"><button className="cw2-ib" aria-label="Back" onClick={onBack}>{I.back}</button><h1>Creator workspace</h1></div>
        <Tabs tab={tab} pick={pick} />
        {tab === "OVERVIEW" && <>
          <div className="cw2-row"><h2>This week</h2><span>{weekLabel()}</span></div>
          <div className="cw2-tiles">
            <div className="cw2-tile"><small>Views</small><b data-testid="cw2-views" title={ins ? "Plays of your Vibes in the last 7 days" : "Weekly views aren't available right now"}>{ins ? n(ins.views) : "—"}</b></div>
            <div className="cw2-tile"><small>New followers</small><b data-testid="cw2-newf" title={ins ? "Followers gained in the last 7 days" : "Not available right now"}>{ins ? n(ins.newFollowers) : "—"}</b></div>
            <div className="cw2-tile"><small>Members</small><b title="Memberships aren't live yet">—</b></div>
          </div>
          {ins === null ? <div data-testid="cw2-insights-error"><p className="cw2-muted" role="alert">This week's numbers didn't load. Members aren't counted — memberships aren't live yet.</p><button type="button" className="cw2-link" onClick={() => loadInsights(undefined, true)}>Retry insights</button></div>
            : <p className="cw2-muted" data-testid="cw2-na" role={ins === undefined ? "status" : undefined}>{ins ? "Last 7 days. A view is a play of one of your Vibes. Members aren't counted — memberships aren't live yet." : "Loading this week's numbers…"}</p>}
          <div className="cw2-card cw2-safe"><span className="cw2-ic">{I.shield}</span><span className="g"><b>Safety</b><small>Held-comment review isn't available yet</small></span><button className="off" aria-disabled="true" onClick={() => setToast("Held comments aren't available yet.")}>Review</button></div>
          <button className="cw2-earn" onClick={() => setToast("Earnings are on hold while HOWDI Pay is on hold.")}><small>EARNINGS · {new Date().toLocaleDateString("en-IN", { month: "long" }).toUpperCase()}</small><b>On hold</b><span>payouts start after HOWDI Pay is approved</span>{I.chev}</button>
          <button className="cw2-link off" aria-disabled="true" onClick={() => setToast("Boost is on hold until payments are cleared.")}>{I.trend}Boost a post</button>
        </>}
        {tab === "CONTENT" && <section aria-label="Your content">
          <div className="cw2-row"><h2>Your Vibes</h2>{onOpenStudio && <button className="cw2-link" onClick={onOpenStudio}>{I.plus}New</button>}</div>
          {contentError ? <div role="alert"><p className="cw2-muted">Your content didn’t load. Try again.</p><button type="button" className="cw2-link" onClick={loadContent}>Retry content</button></div> : vibes === null ? <p className="cw2-muted" role="status">Loading…</p> : !vibes.length ? <p className="cw2-empty">You haven't posted a Vibe yet.</p>
            : <div className="cw2-card cw2-list">{vibes.slice(0, 30).map((v) => <div key={v.id} className="cw2-li"><span className="cw2-th">{v.cover_url ? <img src={v.cover_url} alt="" /> : I.eye}</span><span className="g"><b>{String(v.caption || "Untitled Vibe").slice(0, 80)}</b><small>{String(v.status || "").toLowerCase()} · {new Date(v.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small></span></div>)}</div>}
          {onOpenSticker && <button className="cw2-link" onClick={onOpenSticker}>Make a sticker from a clip</button>}
        </section>}
        {tab === "INSIGHTS" && <section aria-label="Insights" data-testid="cw2-insights">
          {ins === undefined && <p className="cw2-muted" role="status">Loading…</p>}
          {ins === null && <div data-testid="cw2-insights-error"><p className="cw2-empty" role="alert">Insights didn't load. Nothing here is estimated.</p><button type="button" className="cw2-link" onClick={() => loadInsights(undefined, true)}>Retry insights</button></div>}
          {ins && <>
            <div className="cw2-tiles"><div className="cw2-tile"><small>Views · 7 days</small><b>{n(ins.views)}</b></div><div className="cw2-tile"><small>New followers</small><b>{n(ins.newFollowers)}</b></div><div className="cw2-tile"><small>Vibes viewed</small><b>{n(ins.vibesViewed)}</b></div></div>
            <div className="cw2-row"><h2>Top Vibes</h2><span>{weekLabel()}</span></div>
            {!ins.topVibes.length ? <p className="cw2-empty">No plays yet this week.</p> : <div className="cw2-card cw2-list">{ins.topVibes.map((t) => { const v = (vibes || []).find((x) => x.id === t.id); return <div key={t.id} className="cw2-li"><span className="g"><b>{String(v?.caption || "Vibe").slice(0, 80)}</b><small>{n(t.views)} views</small></span></div>; })}</div>}
            <p className="cw2-muted">Reach and follower growth over time aren't tracked yet. Members aren't counted — memberships aren't live yet.</p>
            <div className="cw2-card" style={{ padding: "14px 16px", marginTop: "14px", border: "1px solid var(--v8-line, #e1e8f4)", borderRadius: "14px", background: "var(--v8-surface, #fff)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <b style={{ display: "block", fontSize: "14px" }}>Boost Management</b>
                  <small style={{ color: "var(--v8-muted, #64748b)" }}>Post promotions and campaign reach</small>
                </div>
                <span style={{ fontSize: "11px", fontWeight: 700, padding: "3px 8px", borderRadius: "999px", background: "#f1f5f9", color: "#475569" }}>Preview</span>
              </div>
              <p style={{ margin: "10px 0 0", fontSize: "12px", color: "var(--v8-muted, #64748b)" }}>No active paid campaigns. To boost a post, open any of your own posts in the Connect feed and select Boost.</p>
            </div>
          </>}
        </section>}
        {tab === "EARNINGS" && <p className="cw2-empty">Earnings are on hold while HOWDI Pay is on hold. No balances or payouts are shown until it's approved.</p>}
      </main>
      {toast && <div className="cw2-toast" role="status">{toast}</div>}
    </div>
  );
}

function Tabs({ tab, pick }) {
  return <div className="cw2-tabs" role="tablist" aria-label="Creator sections">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => pick(k)}>{l}</button>)}</div>;
}

function MembershipsV2({ top, me, onBack, tabs }) {
  const [note, setNote] = useState("");
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(""), 3000); return () => clearTimeout(t); }, [note]);
  const sub = [first(me?.name || me?.full_name), me?.headline].filter(Boolean).join(" · ");
  return (
    <div className="cw2 page" role="region" aria-label="Memberships" style={{ top }}>
      <main className="cw2-in">
        <div className="cw2-head"><button className="cw2-ib" aria-label="Back" onClick={onBack}>{I.back}</button><h1>Memberships</h1></div>
        {tabs}
        <p className="cw2-sub">{sub ? `${sub} · ` : ""}0 tiers</p>
        <div className="cw2-card cw2-tiers">
          <p className="cw2-empty in" data-testid="cw2-notiers">You haven't set up a tier yet. Tiers like Supporter or Class Circle appear here once memberships are available.</p>
          <button className="cw2-add off" aria-disabled="true" onClick={() => setNote("Adding tiers is on hold until HOWDI Pay is approved.")}>{I.plus}Add tier</button>
        </div>
        <div className="cw2-fans"><span className="cw2-ic sm">{I.eye}</span><span className="g"><b>What fans see</b><small>Members get the Premium badge on comments.</small></span></div>
        <p className="cw2-muted">Members can cancel anytime and keep access until the month ends. They can resume with one tap.</p>
        {note && <p className="cw2-note" role="status">{note}</p>}
        <button className="cw2-cta" disabled aria-disabled="true">Publish tiers</button>
        <p className="cw2-muted c">Publishing opens after HOWDI Pay security approval.</p>
      </main>
    </div>
  );
}

export default withCustomerScope(CreatorV2);
