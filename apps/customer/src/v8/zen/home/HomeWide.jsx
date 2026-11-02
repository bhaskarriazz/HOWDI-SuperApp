// G01 desktop/tablet panels — approved Gallery X01 (Home Desktop) / X04 (Home Tablet): "Your orders & bookings" and "Spaces" beside/below the mobile Home content.
// Real data only: orders/bookings come from the existing read-only activity timeline; spaces are the signed-in person's real spaces (Personal + approved organisations).
// "Coming up" (birthdays/festivals in the frames) has NO data source in the app, so it is not rendered (recorded mismatch; needs a backend decision). Hidden below 768px.
import { useEffect, useState } from "react";
import { ZI, ZCard, ZRow, ZList, ZSection, ZNote, ZChips, money } from "../ZenKit.jsx";
import { lsGet, signedIn } from "./homeShared.jsx";

const SPACE_KEY = "howdi.zen.space";
const fmtDay = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""; };

export default function HomeWide({ ctx, go }) {
  const user = signedIn(ctx);
  const [orders, setOrders] = useState({ status: "loading", items: [] });
  const [spaces, setSpaces] = useState([]);
  useEffect(() => {
    if (!user) { setOrders({ status: "ready", items: [] }); return undefined; }
    let live = true;
    ctx.api("/api/v8/activity/timeline?limit=8").then((d) => { if (!live) return; const items = (Array.isArray(d?.items) ? d.items : []).filter((x) => x && (x.kind === "order" || x.kind === "booking")).slice(0, 3); setOrders({ status: "ready", items }); })
      .catch(() => live && setOrders({ status: "error", items: [] }));
    ctx.api("/api/v8/org/spaces").then((d) => live && setSpaces(Array.isArray(d?.spaces) ? d.spaces.filter((s) => s && s.code && s.name) : [])).catch(() => {});
    return () => { live = false; };
  }, [ctx, user]);
  const cur = lsGet(SPACE_KEY, "personal"); const active = cur && cur !== "personal" ? cur.code : "personal";
  if (!user) return null;
  return (
    <aside className="zh-wide" aria-label="Your orders and spaces">
      <ZSection title="Your orders & bookings" action="All" onAction={() => ctx.openAccount("orders")}>
        {orders.status === "loading" ? <ZNote>Loading…</ZNote>
          : orders.status === "error" ? <ZNote kind="err" icon={ZI.alert}>Couldn't load your orders.</ZNote>
          : orders.items.length === 0 ? <ZNote>Orders and bookings you make show up here.</ZNote>
          : <ZList>{orders.items.map((it) => (
              <ZRow key={it.key || it.id || it.title} icon={it.kind === "booking" ? ZI.tool : ZI.bag} title={it.title} sub={[it.sub, fmtDay(it.at)].filter(Boolean).join(" · ")}
                right={it.amount != null ? <b>{money(Math.abs(Number(it.amount) || 0))}</b> : undefined} chev={it.amount == null} onClick={() => ctx.openAccount("orders")} />))}</ZList>}
      </ZSection>
      <ZSection title="Spaces" action="Manage" onAction={() => go("G24")}>
        <div className="zh-spaces">
          <button type="button" className={`zh-chip${active === "personal" ? " on" : ""}`} onClick={() => go("G24")} aria-pressed={active === "personal"}>Personal</button>
          {spaces.map((s) => <button key={s.code} type="button" className={`zh-chip${active === s.code ? " on" : ""}`} onClick={() => go("G24")} aria-pressed={active === s.code}>{s.name}</button>)}
        </div>
      </ZSection>
    </aside>
  );
}
