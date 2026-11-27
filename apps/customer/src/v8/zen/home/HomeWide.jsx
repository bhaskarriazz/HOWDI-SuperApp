// G01 desktop/tablet panels — approved Gallery X01 (Home Desktop) / X04 (Home Tablet): "Your orders & bookings" and "Spaces" beside/below the mobile Home content.
// Real data only: orders/bookings come from the existing read-only activity timeline; spaces are the signed-in person's real spaces (Personal + approved organisations).
// "Coming up" (birthdays/festivals in the frames) has NO data source in the app, so it is not rendered (recorded mismatch; needs a backend decision). Hidden below 768px.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZCard, ZRow, ZList, ZSection, ZNote, ZLink, ZChips, money } from "../ZenKit.jsx";
import { moduleSessionKey, moduleSessionReady, sessionRequests } from "../sessionRequest.mjs";
import { lsGet, signedIn } from "./homeShared.jsx";
import { homeOwnOrderDestination } from "../shop/homeDestinations.mjs";

const SPACE_KEY = "howdi.zen.space";
const fmtDay = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""; };

export default function HomeWide({ ctx, go }) {
  const scope = moduleSessionKey(ctx);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const isCurrent = useCallback(() => activeScope.current === scope && moduleSessionReady(ctx), [ctx, scope]);
  const scoped = useMemo(() => sessionRequests(ctx), [ctx]);
  return <HomeWideContent key={scope} ctx={scoped} go={go} isCurrent={isCurrent} />;
}

function HomeWideContent({ ctx, go, isCurrent }) {
  const user = isCurrent() && signedIn(ctx);
  const [orders, setOrders] = useState({ status: "loading", items: [] });
  const [spaces, setSpaces] = useState({ status: "loading", items: [] });
  const [ordersRetry, setOrdersRetry] = useState(0);
  const [spacesRetry, setSpacesRetry] = useState(0);
  useEffect(() => {
    if (!user) { setOrders({ status: "ready", items: [] }); return undefined; }
    let live = true;
    const ctl = new AbortController();
    const canSettle = () => live && !ctl.signal.aborted && isCurrent();
    setOrders({ status: "loading", items: [] });
    Promise.resolve().then(() => canSettle() ? ctx.api("/api/v8/activity/timeline?limit=8", { signal: ctl.signal }) : undefined).then((d) => {
      if (!canSettle()) return;
      if (!Array.isArray(d?.items) || (d.status && d.status !== "success")) throw new Error("Invalid activity response");
      const items = d.items.filter((x) => x && (x.kind === "order" || x.kind === "booking")).slice(0, 3);
      setOrders({ status: "ready", items });
    }).catch((error) => { if (canSettle() && error?.name !== "AbortError") setOrders({ status: "error", items: [] }); });
    return () => { live = false; ctl.abort(); };
  }, [ctx, user, ordersRetry, isCurrent]);
  useEffect(() => {
    if (!user) { setSpaces({ status: "ready", items: [] }); return undefined; }
    let live = true;
    const ctl = new AbortController();
    const canSettle = () => live && !ctl.signal.aborted && isCurrent();
    setSpaces({ status: "loading", items: [] });
    Promise.resolve().then(() => canSettle() ? ctx.api("/api/v8/org/spaces", { signal: ctl.signal }) : undefined).then((d) => {
      if (!canSettle()) return;
      if (!Array.isArray(d?.spaces) || (d.status && d.status !== "success")) throw new Error("Invalid spaces response");
      setSpaces({ status: "ready", items: d.spaces.filter((s) => s && s.code && s.name) });
    }).catch((error) => { if (canSettle() && error?.name !== "AbortError") setSpaces({ status: "error", items: [] }); });
    return () => { live = false; ctl.abort(); };
  }, [ctx, user, spacesRetry, isCurrent]);
  const cur = lsGet(SPACE_KEY, "personal"); const active = cur && cur !== "personal" ? cur.code : "personal";
  if (!user) return null;
  return (
    <aside className="zh-wide" aria-label="Activity, Spaces and discovery">
      {/* 1. My Spaces */}
      <ZSection title="My Spaces" action="Manage" onAction={() => go("G24")}>
        <div className="zh-spaces">
          <button type="button" className={`zh-chip${active === "personal" ? " on" : ""}`} onClick={() => go("G24")} aria-pressed={active === "personal"}>
            <span style={{ marginRight: 4 }}>👤</span>Personal
          </button>
          {spaces.items.map((s) => (
            <button key={s.code} type="button" className={`zh-chip${active === s.code ? " on" : ""}`} onClick={() => go("G24")} aria-pressed={active === s.code}>
              {s.name}
            </button>
          ))}
        </div>
        {spaces.status === "loading" ? <ZNote>Loading spaces…</ZNote> : null}
        {spaces.status === "error" ? <ZNote kind="err" icon={ZI.alert}>Couldn't load your spaces. <ZLink onClick={() => setSpacesRetry((n) => n + 1)}>Try again</ZLink></ZNote> : null}
        {spaces.status === "ready" && spaces.items.length === 0 ? <p className="zh-empty-copy" style={{ fontSize: 13, margin: "8px 0 0", color: "var(--z-muted)" }}>No other spaces to show.</p> : null}
      </ZSection>

      {/* 2. Activity */}
      <ZSection title="Activity">
        <div>
          <div className="zh-side-row-head">
            <h3 style={{ fontSize: 13.5, margin: 0, fontWeight: 700 }}>Orders and bookings</h3>
            <button type="button" className="zh-text-action" onClick={() => ctx.openAccount("orders")}>View all {ZI.chev}</button>
          </div>
          {orders.status === "loading" ? <ZNote>Loading…</ZNote>
            : orders.status === "error" ? <ZNote kind="err" icon={ZI.alert}>Couldn't load your orders. <ZLink onClick={() => setOrdersRetry((n) => n + 1)}>Try again</ZLink></ZNote>
            : orders.items.length === 0 ? <p className="zh-empty-copy" style={{ fontSize: 13, margin: "6px 0", color: "var(--z-muted)" }}>Orders and bookings you make show up here.</p>
            : <ZList>{orders.items.map((it) => {
                const dest = homeOwnOrderDestination(it);
                return (
                  <ZRow key={it.key || it.id || it.title} icon={it.kind === "booking" ? ZI.tool : ZI.bag} title={it.title} sub={[it.sub, fmtDay(it.at)].filter(Boolean).join(" · ")}
                    right={it.amount != null ? <b>{money(Math.abs(Number(it.amount) || 0))}</b> : undefined} chev={it.amount == null}
                    onClick={() => {
                      if (dest?.area) ctx.openArea(dest.area, dest.params);
                      else ctx.openAccount("orders");
                    }} />
                );
              })}</ZList>}
        </div>
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--z-line)" }}>
          <div className="zh-side-row-head">
            <h3 style={{ fontSize: 13.5, margin: 0, fontWeight: 700 }}>Recent activity</h3>
            <button type="button" className="zh-text-action" onClick={() => go("G25")}>Timeline {ZI.chev}</button>
          </div>
          <p className="zh-empty-copy" style={{ fontSize: 13, margin: "6px 0", color: "var(--z-muted)" }}>No recent updates to show.</p>
        </div>
      </ZSection>

      {/* 3. Discover */}
      <ZSection title="Discover">
        <div>
          <div className="zh-side-row-head">
            <h3 style={{ fontSize: 13.5, margin: 0, fontWeight: 700 }}>Hype · Creators</h3>
            <button type="button" className="zh-text-action" onClick={() => ctx.openArea("connect", "creators")}>Explore {ZI.chev}</button>
          </div>
          <p className="zh-empty-copy" style={{ fontSize: 13, margin: "6px 0", color: "var(--z-muted)" }}>No creator recommendations yet.</p>
        </div>
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--z-line)" }}>
          <div className="zh-side-row-head">
            <h3 style={{ fontSize: 13.5, margin: 0, fontWeight: 700 }}>Trending articles and tips</h3>
            <button type="button" className="zh-text-action" onClick={() => ctx.openArea("connect", "articles")}>Explore {ZI.chev}</button>
          </div>
          <p className="zh-empty-copy" style={{ fontSize: 13, margin: "6px 0", color: "var(--z-muted)" }}>No articles or tips to show yet.</p>
        </div>
      </ZSection>
    </aside>
  );
}
