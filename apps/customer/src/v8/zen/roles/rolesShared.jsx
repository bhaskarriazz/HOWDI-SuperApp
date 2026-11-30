// Shared helpers for the Zen V2 roles module (Business / Civic / Filmy / Kisan / Startup).
import { useCallback, useEffect, useState } from "react";
import { ZPage, ZNote, ZBtn, ZCard, ZI, ZPreviewBanner } from "../ZenKit.jsx";
import "./roles-zen.css";
import { parseVendorOrderReport, VENDOR_REPORT_PERIODS } from "../shop/shopC29Contracts.mjs";

export const PREVIEW_MSG = "Preview — not connected yet";

// Screen frame: ZPage + a wrapper div carrying the data-testid (ZPage cannot forward arbitrary props).
export function S({ id, children, ...p }) {
  return <ZPage {...p}><div className="zr" data-testid={id}>{children}</div></ZPage>;
}

// GET helper over ctx.api with loading / error / reload. `pick` maps the response to the stored value.
export function useLoad(ctx, path, pick, enabled = true) {
  const [st, setSt] = useState({ loading: enabled, err: null, data: null, status: 0 });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled || !path) { setSt({ loading: false, err: null, data: null, status: 0 }); return undefined; }
    let live = true; setSt((s) => ({ ...s, loading: true, err: null }));
    ctx.api(path).then((d) => live && setSt({ loading: false, err: null, data: pick ? pick(d) : d, status: 200 }))
      .catch((e) => live && setSt({ loading: false, err: e?.message || "Something went wrong", data: null, status: e?.status || 0 }));
    return () => { live = false; };
  }, [ctx, path, enabled, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = useCallback(() => setN((x) => x + 1), []);
  return { ...st, reload };
}

export const Loading = ({ label = "Loading…" }) => <ZCard><p className="muted" role="status">{label}</p></ZCard>;
export const ErrorBox = ({ msg, onRetry }) => <><ZNote kind="err">{msg || "Couldn't load this."}</ZNote>{onRetry && <ZBtn kind="sec" onClick={onRetry}>Try again</ZBtn>}</>;
export function Empty({ title, sub, action, onAction }) {
  return <ZCard><div style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" }}><b style={{ fontSize: 15 }}>{title}</b>{sub && <p className="muted">{sub}</p>}{action && <ZBtn full={false} onClick={onAction}>{action}</ZBtn>}</div></ZCard>;
}
export const PreviewTag = ({ children = "Preview" }) => <span className="zk-pill prev">{children}</span>;
export { ZPreviewBanner };

// ---- Business: vendor store data (existing endpoints: /api/vendor/me, /products, /orders; vendor = the signed-in user's seller profile)
export const useVendor = (ctx) => useLoad(ctx, ctx.user ? "/api/vendor/me" : "", (d) => d.vendor || null, Boolean(ctx.user));
export const useVendorOrders = (ctx, enabled = true) => useLoad(ctx, enabled ? "/api/vendor/orders" : "", (d) => d.orders || [], enabled);
export const useVendorProducts = (ctx, enabled = true) => useLoad(ctx, enabled ? "/api/vendor/products" : "", (d) => d.products || [], enabled);
export const useVendorOrderReport = (ctx, period = "day", enabled = true) => {
  const valid = VENDOR_REPORT_PERIODS.includes(period);
  return useLoad(ctx, valid && enabled ? `/api/vendor/reports/orders?period=${period}` : "",
    d => parseVendorOrderReport(d, period), Boolean(enabled && valid));
};

// The vendor profile endpoint alone does not prove activation. The C29 owner-scoped
// report succeeds only after the server has verified every active vendor gate.
export function VendorGate({ ctx, go, children }) {
  const v = useVendor(ctx);
  const activation = useVendorOrderReport(ctx, "day", Boolean(ctx.user && v.data));
  if (!ctx.user) return <Empty title="Sign in to open Business OS" sub="Your store tools are tied to your HOWDI account." action="Sign in" onAction={() => ctx.requireLogin?.()} />;
  if (v.loading) return <Loading />;
  if (v.status === 403 || (!v.err && !v.data)) return <Empty title="You're not a HOWDI seller yet" sub="Apply to sell on HOWDI Shop — it takes about two minutes." action="Apply to sell" onAction={() => go("BZ01")} />;
  if (v.err) return <ErrorBox msg={v.err} onRetry={v.reload} />;
  if (activation.loading || (ctx.user && v.data && !activation.err && !activation.data)) return <Loading label="Verifying active Vendor capability…" />;
  if (activation.status === 403) return <Empty title="Vendor access is not active" sub="The server has not confirmed an active, verified Vendor capability. Your application may still be under review." />;
  if (activation.err) return <ErrorBox msg={`Vendor access could not be verified. ${activation.err}`} onRetry={activation.reload} />;
  return children(v.data);
}

// order stage from the item fulfilment statuses (NEW/PENDING → new; ACCEPTED/PACKED → packing; SHIPPED/DELIVERED → shipped)
export const orderStage = (o) => {
  const st = (o.items || []).map((i) => String(i.status || "NEW").toUpperCase());
  if (st.length && st.every((s) => s === "CANCELLED")) return "cancelled";
  if (st.some((s) => s === "NEW" || s === "PENDING")) return "new";
  if (st.some((s) => s === "ACCEPTED" || s === "PACKED")) return "packing";
  return "shipped";
};
export const firstName = (s) => String(s || "").trim().split(/\s+/)[0] || "Customer";
export const initial = (s) => String(s || "?").trim().slice(0, 1).toUpperCase();
export const dShort = (d) => { try { return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" }); } catch { return ""; } };
export const dTime = (d) => { try { const x = new Date(d); const same = x.toDateString() === new Date().toDateString(); return same ? x.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : dShort(d); } catch { return ""; } };
export const rupee = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
export const itemNames = (o) => (o.items || []).map((i) => i.name).filter(Boolean).slice(0, 2).join(", ");
export const itemCount = (o) => (o.items || []).reduce((a, i) => a + Number(i.qty || 1), 0);

export const Icon = ZI;

// Extra icons not in the kit (same 24px stroke style).
const sv = (d, s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
export const RI = {
  box: sv(<><path d="M4 8l8-4 8 4v8l-8 4-8-4z" /><path d="M4 8l8 4 8-4M12 12v8" /></>),
  tag: sv(<><path d="M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5z" /><circle cx="8" cy="8.5" r="1.3" /></>),
  pct: sv(<><path d="M18 5L6 19" /><circle cx="7.5" cy="7.5" r="2" /><circle cx="16.5" cy="16.5" r="2" /></>),
  gift: sv(<><rect x="4" y="9" width="16" height="11" rx="1.5" /><path d="M3 9h18v-3H3zM12 6v14M12 6c-2-3-5-3-5-1.2S10 6 12 6zm0 0c2-3 5-3 5-1.2S14 6 12 6z" /></>),
  truck: sv(<><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7" /><circle cx="7" cy="17.5" r="1.6" /><circle cx="17" cy="17.5" r="1.6" /></>),
  print: sv(<><path d="M7 9V4h10v5M7 17H5v-6h14v6h-2" /><rect x="7" y="14" width="10" height="6" /></>),
  layout: sv(<><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 10h16M10 10v9" /></>),
  chart: sv(<path d="M5 20V10M12 20V4M19 20v-7" />),
  upload: sv(<><path d="M12 15V4M8 8l4-4 4 4M4 20h16" /></>),
  bulb: sv(<><path d="M9 18h6M10 21h4M8 14a6 6 0 118 0c-1 1-1.5 2-1.5 4h-5C9.5 16 9 15 8 14z" /></>),
  drop: sv(<path d="M12 3.5s6 6.2 6 10.5a6 6 0 01-12 0c0-4.3 6-10.5 6-10.5z" />),
  waves: sv(<><path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 19c2-2 4-2 6 0s4 2 6 0 4-2 6 0" /></>),
  headset: sv(<><path d="M4 14v-2a8 8 0 0116 0v2" /><rect x="3" y="13" width="4" height="6" rx="1.5" /><rect x="17" y="13" width="4" height="6" rx="1.5" /></>),
  tractor: sv(<><circle cx="7" cy="16" r="3.5" /><circle cx="18" cy="17" r="2" /><path d="M10 16h6M4 13V7h6l2 6h6v-3h-3" /></>),
  receipt: sv(<><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></>),
  userplus: sv(<><circle cx="9" cy="9" r="3.5" /><path d="M3 20c.5-4 3-6 6-6s5.5 2 6 6M18 8v6M15 11h6" /></>),
  returnI: sv(<path d="M9 7L4 12l5 5M4 12h10a6 6 0 010 8" />),
  file: sv(<><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /></>),
  film: sv(<><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 9h16M8 5v4M16 5v4" /></>),
  replay: sv(<><path d="M5 12a7 7 0 107-7H8" /><path d="M8 2v6h6" /></>),
  headph: sv(<><path d="M4 15v-3a8 8 0 0116 0v3" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /></>),
  people: sv(<><circle cx="8" cy="9" r="2.6" /><circle cx="16" cy="9" r="2.6" /><circle cx="12" cy="15" r="2.6" /><path d="M3 19c.4-2.5 2-3.5 3.8-3.5M21 19c-.4-2.5-2-3.5-3.8-3.5" /></>),
  mapnav: sv(<path d="M4 11l16-7-7 16-2-7z" />),
  trash: sv(<><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></>),
  folder: sv(<path d="M3 6h7l2 2h9v11H3z" />),
};

// Section heading with an optional right slot (used for "Preview" tags on sample data).
export const SecH = ({ t, right, big }) => <div className="zk-sec-h"><h2 style={{ fontSize: big === false ? 15 : 20, fontWeight: 800 }}>{t}</h2>{right}</div>;
// Role chip + "Switch role" row on role-home screens.
export function RoleChip({ icon, label, ctx, say }) {
  return <div className="rolechip"><span className="pillrole">{icon}{label}</span><button type="button" className="zk-link" onClick={() => (ctx.hasExit ? ctx.exit() : ctx.openZen ? ctx.openZen("home", "G07") : ctx.openAccount ? ctx.openAccount("roles") : say(PREVIEW_MSG))}>Switch role</button></div>;
}
export const userName = (ctx) => ctx.user?.name || ctx.user?.full_name || ctx.user?.fullName || "";
