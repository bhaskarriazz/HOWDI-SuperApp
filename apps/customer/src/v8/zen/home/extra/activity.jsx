// Owner: A2 account-activity (ZEN-Z). Activity screens of the Home pillar, backed by real customer routes:
//   G22 Activity & receipts  → GET /api/orders/me (orders and payments; a tap opens the order in Shop, SH06)
//   G23 Help & legal         → navigation only (Help & support G15, Report X11, Account security G20); legal text is not connected yet
//   G25 Activity timeline    → GET /api/security/activity/me
import { useState } from "react";
import { ZI, ZCard, ZBtn, ZList, ZNote, ZPill, ZRow, ZChips, ZTimeline, ZLink, money } from "../../ZenKit.jsx";
import { Page, useApi, errText, clock, Skel } from "../homeShared.jsx";

const SignIn = ({ ctx, what }) => <ZCard><div style={{ display: "grid", gap: 10 }}><b>{what}</b><ZBtn onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></div></ZCard>;
const RetryNote = ({ error, onRetry, what }) => <ZNote kind="err" icon={ZI.alert}>{errText(error, `${what} didn't load.`)} <ZLink onClick={onRetry}>Try again</ZLink></ZNote>;
const dayLabel = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""; };
const words = (s) => { const t = String(s || "").replace(/_/g, " ").trim().toLowerCase(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ""; };
const itemCount = (o) => (Array.isArray(o?.items) ? o.items.reduce((n, i) => n + Number(i?.quantity || 1), 0) : 0);

// ---------------------------------------------------------------- G22 Activity & receipts
export function G22({ ctx, go, back, params }) {
  const O = useApi(ctx, () => ctx.api("/api/orders/me").then((j) => (Array.isArray(j?.orders) ? j.orders : [])));
  const [tab, setTab] = useState(params?.filter === "Payments" ? "payments" : params?.filter === "Orders" ? "orders" : "all");
  const orders = (O.data || []).slice().sort((a, b) => (Date.parse(b.created_at || "") || 0) - (Date.parse(a.created_at || "") || 0));
  const open = (o) => ctx.openArea?.("shop", `orders/${o.id}`);
  const shown = tab === "payments" ? orders.filter((o) => o.payment_status || o.payment_method) : orders;
  return (
    <Page id="G22" title="Activity & receipts" sub="Your orders and payments" onBack={back}>
      <ZChips items={[["all", "All"], ["orders", "Orders"], ["payments", "Payments"]]} value={tab} onChange={setTab} />
      {O.status === "guest" && <SignIn ctx={ctx} what="Sign in to see your orders and receipts." />}
      {O.status === "loading" && O.data == null && <><Skel h={70} /><Skel h={70} /></>}
      {O.status === "error" && <RetryNote error={O.error} onRetry={O.reload} what="Your activity" />}
      {O.data != null && (shown.length === 0
        ? <ZCard style={{ display: "grid", gap: 8 }}><b>{tab === "payments" ? "No payments yet" : "No orders yet"}</b><small style={{ color: "var(--z-muted)" }}>Orders and payments you make will appear here.</small><ZBtn onClick={() => ctx.openArea?.("shop")}>Browse Shop</ZBtn></ZCard>
        : <ZList>{shown.map((o) => tab === "payments"
            ? <ZRow key={o.id} icon={ZI.wallet} title={money(o.grand_total)} sub={[words(o.payment_method) || "Payment", words(o.payment_status), dayLabel(o.created_at)].filter(Boolean).join(" · ")} chev onClick={() => open(o)} />
            : <ZRow key={o.id} icon={ZI.bag} title={o.order_number ? `Order ${o.order_number}` : "Order"} sub={[dayLabel(o.created_at), itemCount(o) ? `${itemCount(o)} item${itemCount(o) === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")} right={<ZPill>{words(o.status) || "Placed"}</ZPill>} chev onClick={() => open(o)} />)}</ZList>)}
    </Page>
  );
}

// ---------------------------------------------------------------- G23 Help & legal (G23 with topic "safety" = Safety)
export function G23({ go, back, params }) {
  const safety = params?.topic === "safety";
  if (safety) return (
    <Page id="G23" title="Safety" sub="Get help quickly" onBack={back}>
      <ZNote kind="info" icon={ZI.shield}>If you are in immediate danger, contact your local emergency number first.</ZNote>
      <ZList>
        <ZRow icon={ZI.flag} title="Report a problem" sub="Tell us what happened" chev onClick={() => go("X11")} />
        <ZRow icon={ZI.msg} title="Contact support" sub="Message the HOWDI support team" chev onClick={() => go("G15")} />
        <ZRow icon={ZI.shield} title="Account security" sub="Devices and sign-ins" chev onClick={() => go("G20")} />
      </ZList>
    </Page>
  );
  return (
    <Page id="G23" title="Help & legal" sub="Support, reports and safety" onBack={back}>
      <ZList>
        <ZRow icon={ZI.msg} title="Help & support" sub="Your tickets and common questions" chev onClick={() => go("G15")} />
        <ZRow icon={ZI.flag} title="Report a problem" sub="Tell us what went wrong" chev onClick={() => go("X11")} />
        <ZRow icon={ZI.shield} title="Safety" sub="Urgent help and safety actions" chev onClick={() => go("G23", { topic: "safety" })} />
      </ZList>
      <ZNote kind="info">Terms and privacy policies aren't connected in this preview, so they can't be shown here yet.</ZNote>
    </Page>
  );
}

// ---------------------------------------------------------------- G25 Activity timeline (account security events)
const TYPE_FILTERS = (rows) => [["all", "All"], ...[...new Set(rows.map((r) => String(r.activity_type || "ACCOUNT")))].map((t) => [t, words(t)])];

export function G25({ ctx, back }) {
  const A = useApi(ctx, () => ctx.api("/api/security/activity/me?limit=50").then((j) => (Array.isArray(j?.activity) ? j.activity : [])));
  const [filter, setFilter] = useState("all");
  const rows = A.data || [];
  const shown = filter === "all" ? rows : rows.filter((r) => String(r.activity_type || "ACCOUNT") === filter);
  return (
    <Page id="G25" title="Activity timeline" sub="Sign-ins and changes to your account" onBack={back}>
      {A.status === "guest" && <SignIn ctx={ctx} what="Sign in to see your account activity." />}
      {A.status === "loading" && A.data == null && <><Skel h={44} /><Skel h={44} /></>}
      {A.status === "error" && <RetryNote error={A.error} onRetry={A.reload} what="Your activity" />}
      {A.data != null && (rows.length === 0
        ? <ZCard><b>No activity yet</b><small style={{ color: "var(--z-muted)" }}>Sign-ins and changes to your account will appear here.</small></ZCard>
        : <>
            <ZChips scroll items={TYPE_FILTERS(rows)} value={filter} onChange={setFilter} />
            <ZTimeline items={shown.map((a) => ({ title: a.title || "Account activity", sub: [a.device_name, a.description].filter(Boolean).join(" · ") || undefined, time: clock(a.created_at) }))} />
          </>)}
    </Page>
  );
}

export const SCREENS = { G22, G23, G25 };
