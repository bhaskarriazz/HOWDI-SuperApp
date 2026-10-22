// Zen V2 — Organisation OS, Batch 25 (operations). Connected to org-ops.cjs, org-grocery.cjs (returns), org-hospitality.cjs (housekeeping, room service) — migration 0026.
//   OAD008 Org settings (about/city/notice, owner edits)   ORG014 Service catalogue   ORG015 Operating hours    EMP008 Expense claim (RECORDS ONLY: approval never reimburses or pays)
//   HRM001 HR dashboard / EMP001 Employee workspace (composed from existing endpoints)   STR009 Barcode labels (Code 128 drawn on this device)   STRPO1 Purchase orders & goods received
//   GRORET1 Grocery return requests (staff review: approve, record physical receipt, restock once — never a refund)   HOTHK1 Housekeeping   HOTRS1 Room service (checked-in guests only)
// NEW ZEN V2 PROPOSALS awaiting final visual acceptance. The server decides who may do what and its refusal is shown in words; nothing is shown as done unless the server said so.
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZField, ZInput, ZList, ZNote, ZPill, ZRow, ZSection } from "../../ZenKit.jsx";
import { Read, useGet, send, say, human, when } from "./org.jsx";
import { Make, useDo, frame } from "./orgWork.jsx";

export const LIVE = new Set(["OAD008", "ORG014", "ORG015", "EMP008", "HRM001", "EMP001", "STR009", "STRPO1", "GRORET1", "HOTHK1", "HOTRS1"]);
const O = "/api/v8/org", X = O + "/ops", H = O + "/hospitality", G = O + "/grocery";
const rupees = (p) => (p == null ? "" : "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: p % 100 ? 2 : 0 }));
const toPaise = (s) => { const n = Number(String(s || "0").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
const None = ({ t }) => <ZCard><p>{t}</p></ZCard>;
const Link = ({ onClick, children }) => <button type="button" className="zk-link" style={{ marginLeft: 6 }} onClick={onClick}>{children}</button>;
const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>Zen V2 proposal awaiting final visual acceptance.</p>;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const parseLines = (t) => String(t || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.split(/[\s,x×:]+/).filter(Boolean); return { sku: m[0], code: m[0], qty: Number(m[1]) }; });

// ------------------------------------------------------------ OAD008 settings
function Settings({ space, ctx }) {
  const [st, retry] = useGet(X + "/settings", space.code, { ctx });
  return <Read st={st} retry={retry} what="organisation settings">{(d) => <>
    <div className="zk-card zk-list" data-testid="org-settings">{[[space.name, "Organisation name"], [human(space.kind), "Type"], [space.code, "Organisation code"], [space.role_label || human(space.role), "Your role"], [d.city || "Not set", "City"], [d.about || "Not set", "About"], [d.notice || "None", "Notice for members"]]
      .map(([a, b]) => <div key={b} className="zk-row"><span className="zk-rt"><b>{a}</b><small>{b}</small></span></div>)}</div>
    {d.can_edit ? <Make key={d.updated_at || "new"} title="Edit details" ok="Saved." done={retry} run={(v) => send(ctx, space.code, X + "/settings", { about: v.about ?? d.about, city: v.city ?? d.city, notice: v.notice ?? d.notice })}
      fields={[{ k: "city", label: "City", max: 60, opt: true, ph: d.city }, { k: "about", label: "About (500 characters)", max: 500, opt: true, ph: d.about }, { k: "notice", label: "Notice for members (200 characters)", max: 200, opt: true, ph: d.notice }]} />
      : <ZNote kind="shield"><span>Only roles that manage the organisation structure can edit these details.</span></ZNote>}
    <ZNote kind="info"><span>The name and type are changed through HOWDI support after verification. Nothing here is shown to the public.</span></ZNote></>}</Read>;
}
// ------------------------------------------------------------ ORG014 services
function Services({ space, ctx }) {
  const [st, retry] = useGet(X + "/services", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="the service catalogue">{(d) => d.rows.length ? <ZList>{d.rows.map((s) => <ZRow key={s.code} icon={ZI.doc} title={`${s.name} (${s.code})`} sub={[s.description, s.duration_minutes ? s.duration_minutes + " min" : "", s.list_price_paise != null ? "List price " + rupees(s.list_price_paise) : "", s.branch ? "Branch " + s.branch : ""].filter(Boolean).join(" · ") || "No details"}
    right={s.status === "active" ? <Link onClick={() => run(X + "/services/update", { code: s.code, status: "archived" }, "Archived.")}>Archive</Link> : <span><ZPill>Archived</ZPill><Link onClick={() => run(X + "/services/update", { code: s.code, status: "active" }, "Restored.")}>Restore</Link></span>} />)}</ZList> : <None t="No services listed yet." />}</Read>{note}
    <Make title="Add a service" ok="Service added." done={retry} run={(v) => send(ctx, space.code, X + "/services", { name: v.name.trim(), description: (v.d || "").trim() || undefined, duration_minutes: v.m ? Number(v.m) : undefined, list_price_paise: v.p ? toPaise(v.p) : undefined, branch: (v.b || "").trim() || undefined })}
      fields={[{ k: "name", label: "Service name", max: 80 }, { k: "d", label: "Description (optional)", max: 400, opt: true }, { k: "m", label: "Minutes (optional)", max: 4, opt: true }, { k: "p", label: "List price in ₹ (optional)", max: 10, opt: true }, { k: "b", label: "Branch code (optional)", max: 16, opt: true }]} />
    <ZNote kind="info"><span>A list price is a reference only. Nothing is billed, booked or published to customers from here.</span></ZNote></>;
}
// ------------------------------------------------------------ ORG015 hours
function Hours({ space, ctx }) {
  const [br] = useGet(O + "/branches", space.code, { ctx }); const [b, setB] = useState("");
  const branches = (br.data?.branches || []).filter((x) => x.status === "active"); const code = b || branches[0]?.code || "";
  const [st, retry] = useGet(X + "/hours?branch=" + encodeURIComponent(code), code ? space.code : null, { ctx }); const [run, note] = useDo(space, ctx, retry); const [v, setV] = useState({});
  if (br.status === "loading" || br.status === "idle") return <None t="Loading…" />;
  if (!branches.length) return <None t="Add a branch first (Branch setup)." />;
  return <><div className="zh-chips">{branches.map((x) => <button key={x.code} type="button" className={`zh-chip${code === x.code ? " on" : ""}`} onClick={() => setB(x.code)}>{x.name}</button>)}</div>
    <Read st={st} retry={retry} what="hours">{(d) => <ZList>{d.days.map((x) => <ZRow key={x.weekday} icon={ZI.calendar} title={DAYS[x.weekday]} sub={x.opens ? `${x.opens} – ${x.closes}` : "Closed"} right={<Link onClick={() => setV({ ...v, wd: String(x.weekday), o: x.opens || "", c: x.closes || "" })}>Edit</Link>} />)}</ZList>}</Read>{note}
    {v.wd != null && <ZCard><div style={{ display: "grid", gap: 8 }}><b>{DAYS[Number(v.wd)]} at {code}</b><ZField label="Opens (HH:MM)"><ZInput value={v.o} maxLength={5} placeholder="09:00" onChange={(e) => setV({ ...v, o: e.target.value })} /></ZField><ZField label="Closes (HH:MM)"><ZInput value={v.c} maxLength={5} placeholder="18:00" onChange={(e) => setV({ ...v, c: e.target.value })} /></ZField>
      <ZBtn onClick={() => run(X + "/hours", { branch: code, weekday: Number(v.wd), opens: v.o, closes: v.c }, "Hours saved.")} disabled={!v.o || !v.c}>Save hours</ZBtn><ZBtn onClick={() => run(X + "/hours", { branch: code, weekday: Number(v.wd), closed: true }, "Marked closed.")}>Mark closed</ZBtn></div></ZCard>}
    <ZNote kind="info"><span>These are the organisation's own records of its hours. Restaurant booking slots are set separately in Hospitality.</span></ZNote></>;
}
// ------------------------------------------------------------ EMP008 expense claims (records only)
const CATS = [["travel", "Travel"], ["meals", "Meals"], ["supplies", "Supplies"], ["software", "Software"], ["training", "Training"], ["other", "Other"]];
function Expenses({ space, ctx }) {
  const [mine, retry] = useGet(X + "/expenses/mine", space.code, { ctx }); const [all, retryA] = useGet(X + "/expenses?status=submitted", space.code, { ctx }); const [run, note] = useDo(space, ctx, () => { retry(); retryA(); });
  const [why, setWhy] = useState({});
  return <><ZNote kind="shield"><span>A claim is a record only. Approving it does not reimburse or pay anything, and HOWDI holds no bank or payment details.</span></ZNote>
    <ZSection title="My claims"><Read st={mine} retry={retry} what="your claims">{(d) => d.rows.length ? <ZList>{d.rows.map((c) => <ZRow key={c.code} icon={ZI.doc} title={`${rupees(c.amount_paise)} · ${human(c.category)}`} sub={`${c.code} · ${c.incurred_on} · ${c.description}${c.decision_note ? " · " + c.decision_note : ""}`} right={c.status === "submitted" ? <span><ZPill>Pending</ZPill><Link onClick={() => run(X + "/expenses/withdraw", { code: c.code }, "Withdrawn.")}>Withdraw</Link></span> : <ZPill>{human(c.status)}</ZPill>} />)}</ZList> : <None t="You haven't recorded any claims." />}</Read></ZSection>{note}
    <Make title="Record an expense claim" ok="Claim recorded. It stays pending until someone reviews it." done={retry} run={(v) => send(ctx, space.code, X + "/expenses", { category: v.cat || "travel", description: v.d.trim(), amount_paise: toPaise(v.a), incurred_on: v.on, receipt_ref: (v.r || "").trim() || undefined })}
      fields={[{ k: "cat", label: "Category", options: CATS }, { k: "d", label: "What was it for?", max: 300 }, { k: "a", label: "Amount in ₹", max: 10 }, { k: "on", label: "Date", type: "date" }, { k: "r", label: "Receipt reference (optional)", max: 80, opt: true }]} />
    {all.status === "ready" && <ZSection title="Claims waiting for review"><Read st={all} retry={retryA} what="claims to review">{(d) => d.rows.length ? <ZList>{d.rows.map((c) => <ZRow key={c.code} icon={ZI.doc} title={`${c.user_handle || "A member"} · ${rupees(c.amount_paise)} · ${human(c.category)}`} sub={`${c.code} · ${c.incurred_on} · ${c.description}${c.receipt_ref ? " · receipt " + c.receipt_ref : ""}`}
      right={<span><Link onClick={() => run(X + "/expenses/decide", { code: c.code, decision: "approve" }, "Approved (record only).")}>Approve</Link><Link onClick={() => { const n = (why[c.code] || window.prompt("Reason for rejecting") || "").trim(); if (n.length > 2) { setWhy({ ...why, [c.code]: n }); run(X + "/expenses/decide", { code: c.code, decision: "reject", note: n }, "Rejected."); } }}>Reject</Link></span>} />)}</ZList> : <None t="Nothing to review." />}</Read></ZSection>}</>;
}
// ------------------------------------------------------------ HRM001 / EMP001 dashboards (composed from existing endpoints)
const Tile = ({ label, value, onClick }) => <button type="button" className="zk-row" onClick={onClick}><span className="zk-rt"><b>{value}</b><small>{label}</small></span></button>;
function HrDash({ space, ctx, go }) {
  const [emp] = useGet(O + "/employees", space.code, { ctx }); const [lv] = useGet(O + "/leave/review", space.code, { ctx }); const [ex] = useGet(X + "/expenses?status=submitted", space.code, { ctx });
  const n = (s, f) => (s.status === "ready" ? f(s.data) : s.status === "error" && s.error?.status === 403 ? "No access" : "…");
  return <><div className="zk-card zk-list">
    <Tile label="Active employee records" value={n(emp, (d) => (d.employees || []).filter((e) => e.status === "active").length)} onClick={() => go("HRM009", { space: space.code })} />
    <Tile label="Leave requests waiting" value={n(lv, (d) => (d.leave || []).filter((l) => l.status === "pending").length)} onClick={() => go("HRM011", { space: space.code })} />
    <Tile label="Expense claims waiting (records only)" value={n(ex, (d) => d.rows.length)} onClick={() => go("EMP008", { space: space.code })} /></div>
    <ZSection title="HR tools"><ZList>{[["HRM009", "Employee directory"], ["HRM011", "Attendance and leave"], ["HRM010", "Shift roster"], ["HRM013", "Performance review"], ["HRM002", "Job requisition"], ["HRM005", "Applicant tracking"], ["HRM008", "Employee onboarding"]].map(([id, t]) => <ZRow key={id} icon={ZI.users} title={t} chev onClick={() => go(id, { space: space.code })} />)}</ZList></ZSection>
    <ZNote kind="info"><span>Counts come from the live records. Payroll, career listings and applications stay unavailable until their rules are agreed.</span></ZNote></>;
}
function Workspace({ space, ctx, go }) {
  const [at] = useGet(O + "/attendance", space.code, { ctx }); const [lv] = useGet(O + "/leave", space.code, { ctx }); const [ex] = useGet(X + "/expenses/mine", space.code, { ctx });
  const today = at.status === "ready" ? at.data.days?.[0] : null; const key = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); const isToday = today && String(today.day).slice(0, 10) === key;
  return <><div className="zk-card zk-list">
    <Tile label="Today" value={at.status !== "ready" ? "…" : isToday ? (today.out_at ? "Done for today" : "Punched in") : "Not punched in"} onClick={() => go("EMP002", { space: space.code })} />
    <Tile label="Leave requests pending" value={lv.status === "ready" ? (lv.data.leave || []).filter((l) => l.status === "pending").length : "…"} onClick={() => go("EMP005", { space: space.code })} />
    <Tile label="Expense claims pending" value={ex.status === "ready" ? ex.data.rows.filter((c) => c.status === "submitted").length : "…"} onClick={() => go("EMP008", { space: space.code })} /></div>
    <ZSection title="My work"><ZList>{[["EMP002", "Punch in / out"], ["EMP003", "My attendance"], ["EMP004", "Apply leave"], ["EMP005", "Leave status"], ["EMP008", "Expense claim"]].map(([id, t]) => <ZRow key={id} icon={ZI.calendar} title={t} chev onClick={() => go(id, { space: space.code })} />)}</ZList></ZSection>
    <ZNote kind="shield"><span>Only you see your own attendance, leave and claims here.</span></ZNote></>;
}
// ------------------------------------------------------------ STR009 labels: Code 128 (set B) drawn on this device
const C128 = ["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"];
export function code128(text) {
  const s = String(text); const codes = [104]; for (const ch of s) { const c = ch.charCodeAt(0) - 32; if (c < 0 || c > 94) return null; codes.push(c); }
  let sum = codes[0]; for (let i = 1; i < codes.length; i++) sum += codes[i] * i; codes.push(sum % 103, 106);
  const bars = []; let x = 0; for (const c of codes) { const pat = C128[c]; for (let i = 0; i < pat.length; i++) { const w = Number(pat[i]); if (i % 2 === 0) bars.push([x, w]); x += w; } }
  return { bars, width: x };
}
function Barcode({ value }) {
  const b = code128(value); if (!b) return <small>Can't draw this value</small>;
  return <svg role="img" aria-label={`Barcode ${value}`} viewBox={`-10 0 ${b.width + 20} 50`} style={{ width: "100%", maxWidth: 220, height: 56 }}>{b.bars.map(([x, w], i) => <rect key={i} x={x} y="0" width={w} height="50" fill="currentColor" />)}</svg>;
}
function Labels({ space, ctx }) {
  const [skus, setSkus] = useState(""); const [q, setQ] = useState(""); const [st, retry] = useGet(X + "/labels?skus=" + encodeURIComponent(q), space.code, { ctx });
  return <><ZCard><form style={{ display: "grid", gap: 8 }} onSubmit={(e) => { e.preventDefault(); setQ(skus.replace(/\s+/g, "")); }}><ZField label="SKUs, comma separated (leave empty for all active items)"><ZInput value={skus} maxLength={400} onChange={(e) => setSkus(e.target.value)} /></ZField><ZBtn type="submit">Show labels</ZBtn></form></ZCard>
    <Read st={st} retry={retry} what="labels">{(d) => d.rows.length ? <><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(180px,1fr))", gap: 8 }}>{d.rows.map((r) => <div key={r.sku} className="zk-card" style={{ padding: 10, textAlign: "center" }}><b style={{ fontSize: 13 }}>{r.name}</b><Barcode value={r.value} /><small>{r.value}{r.has_barcode ? "" : " (SKU)"} · {rupees(r.price_paise)}</small></div>)}</div>
      <ZBtn onClick={() => window.print()}>Print labels</ZBtn></> : <None t="No matching items." />}</Read>
    <ZNote kind="info"><span>Labels use each item's barcode, or its SKU where none is set. Nothing is changed on the item.</span></ZNote></>;
}
// ------------------------------------------------------------ STRPO1 purchase orders
function PurchaseOrders({ space, ctx }) {
  const [st, retry] = useGet(X + "/po", space.code, { ctx }); const [open, setOpen] = useState(null); const [det, retryD] = useGet(X + "/po/detail?code=" + (open || ""), open ? space.code : null, { ctx });
  const [run, note] = useDo(space, ctx, () => { retry(); retryD(); }); const [rv, setRv] = useState({});
  return <><Read st={st} retry={retry} what="purchase orders">{(d) => d.rows.length ? <ZList>{d.rows.map((p) => <ZRow key={p.code} icon={ZI.doc} title={`${p.code} · ${human(p.status)}`} sub={`${p.supplier_name} → ${p.branch} · ${p.qty_received} of ${p.qty_ordered} received`} chev onClick={() => setOpen(open === p.code ? null : p.code)} />)}</ZList> : <None t="No purchase orders yet." />}</Read>{note}
    {open && <Read st={det} retry={retryD} what="the order">{(d) => <ZCard><b>{d.code} · {human(d.status)}</b><small>{d.supplier_name} → {d.branch}{d.note ? " · " + d.note : ""}</small>
      {d.lines.map((l) => <div key={l.sku} className="zk-rt"><span>{l.sku} {l.name}</span><small>{l.qty_received}/{l.qty_ordered}{l.tracks_batches ? " · batch" : ""}</small></div>)}
      {d.status === "draft" && <div><Link onClick={() => run(X + "/po/place", { code: d.code }, "Marked as ordered. Nothing was sent to the supplier.")}>Mark as ordered</Link><Link onClick={() => run(X + "/po/cancel", { code: d.code }, "Cancelled.")}>Cancel</Link></div>}
      {d.status === "ordered" && <Link onClick={() => run(X + "/po/cancel", { code: d.code }, "Cancelled.")}>Cancel</Link>}
      {["ordered", "partial"].includes(d.status) && <div style={{ display: "grid", gap: 6, marginTop: 8 }}><b>Record goods received</b>
        <select className="zk-input" value={rv.sku || ""} onChange={(e) => setRv({ ...rv, sku: e.target.value })}><option value="">Choose item</option>{d.lines.filter((l) => l.qty_outstanding > 0).map((l) => <option key={l.sku} value={l.sku}>{l.sku} (still {l.qty_outstanding})</option>)}</select>
        <ZInput value={rv.qty || ""} maxLength={7} placeholder="Quantity received" onChange={(e) => setRv({ ...rv, qty: e.target.value.replace(/\D/g, "") })} /><ZInput value={rv.batch || ""} maxLength={24} placeholder="Batch code (if batch-tracked)" onChange={(e) => setRv({ ...rv, batch: e.target.value })} /><ZInput type="date" value={rv.exp || ""} onChange={(e) => setRv({ ...rv, exp: e.target.value })} />
        <ZBtn disabled={!rv.sku || !rv.qty} onClick={async () => { await run(X + "/po/receive", { code: d.code, sku: rv.sku, qty: Number(rv.qty), batch: rv.batch || undefined, expiry_on: rv.exp || undefined }, "Received into stock."); setRv({}); }}>Receive into stock</ZBtn></div>}
      {d.receipts.length > 0 && <small>Receipts: {d.receipts.map((r) => `${r.sku}×${r.qty_received}${r.batch_code ? " " + r.batch_code : ""}`).join(", ")}</small>}</ZCard>}</Read>}
    <Make title="New purchase order" ok="Draft order created." done={retry} run={(v) => send(ctx, space.code, X + "/po", { supplier: v.s.trim(), branch: v.b.trim(), note: (v.n || "").trim() || undefined, lines: parseLines(v.l).map((l) => ({ sku: l.sku, qty: l.qty })) })} fields={[{ k: "s", label: "Supplier code", max: 16 }, { k: "b", label: "Receiving branch code", max: 16 }, { k: "l", label: "Items: SKU quantity, separated by commas or new lines", max: 600 }, { k: "n", label: "Note (optional)", max: 200, opt: true }]} />
    <ZNote kind="shield"><span>Receiving writes to the same stock ledger as every other movement, matched to the order: you can't receive more than was ordered. No supplier payment or invoice is created.</span></ZNote></>;
}
// ------------------------------------------------------------ GRORET1 return requests (staff)
function Returns({ space, ctx }) {
  const [f, setF] = useState("requested"); const [st, retry] = useGet(G + "/returns?status=" + f, space.code, { ctx }); const [open, setOpen] = useState(null); const [det, retryD] = useGet(G + "/returns/detail?code=" + (open || ""), open ? space.code : null, { ctx });
  const [run, note] = useDo(space, ctx, () => { retry(); retryD(); }); const [rc, setRc] = useState({});
  return <><div className="zh-chips">{[["requested", "Waiting"], ["approved", "Approved"], ["received", "Received"], ["rejected", "Rejected"]].map(([k, l]) => <button key={k} type="button" className={`zh-chip${f === k ? " on" : ""}`} onClick={() => { setF(k); setOpen(null); }}>{l}</button>)}</div>
    <Read st={st} retry={retry} what="return requests">{(d) => d.rows.length ? <ZList>{d.rows.map((r) => <ZRow key={r.code} icon={ZI.doc} title={`${r.code} · order ${r.order_code}`} sub={`${human(r.reason)} · ${r.units} unit(s) · ${when(r.created_at)}${r.restocked ? " · restocked" : ""}`} chev onClick={() => setOpen(open === r.code ? null : r.code)} />)}</ZList> : <None t="Nothing here." />}</Read>{note}
    {open && <Read st={det} retry={retryD} what="the return">{(d) => <ZCard><b>{d.code} · {human(d.status)}</b><small>{human(d.reason)}{d.note ? " · " + d.note : ""}{d.review_note ? " · Review: " + d.review_note : ""}</small>
      {d.lines.map((l) => <div key={l.sku} className="zk-rt"><span>{l.name} ({l.sku})</span><small>asked {l.qty_requested}{l.qty_received != null ? ` · got ${l.qty_received}${l.resellable ? " · resellable" : ""}` : ""}</small></div>)}
      {d.status === "requested" && <div><Link onClick={() => run(G + "/returns/decide", { code: d.code, decision: "approve" }, "Approved. Nothing is refunded or restocked yet.")}>Approve</Link><Link onClick={() => { const n = (window.prompt("Reason for rejecting") || "").trim(); if (n.length > 2) run(G + "/returns/decide", { code: d.code, decision: "reject", note: n }, "Rejected."); }}>Reject</Link></div>}
      {d.status === "approved" && <div style={{ display: "grid", gap: 6 }}><b>Record what physically came back</b>{d.lines.map((l) => <div key={l.sku} style={{ display: "flex", gap: 6, alignItems: "center" }}><span>{l.sku}</span><ZInput value={rc[l.sku]?.q ?? ""} maxLength={5} placeholder={`0–${l.qty_requested}`} onChange={(e) => setRc({ ...rc, [l.sku]: { ...rc[l.sku], q: e.target.value.replace(/\D/g, "") } })} /><label><input type="checkbox" checked={!!rc[l.sku]?.r} onChange={(e) => setRc({ ...rc, [l.sku]: { ...rc[l.sku], r: e.target.checked } })} /> resellable</label></div>)}
        <ZBtn disabled={d.lines.some((l) => rc[l.sku]?.q == null || rc[l.sku]?.q === "")} onClick={() => run(G + "/returns/receive", { code: d.code, lines: d.lines.map((l) => ({ sku: l.sku, qty_received: Number(rc[l.sku].q), resellable: !!rc[l.sku].r })) }, "Receipt recorded.")}>Confirm physical receipt</ZBtn></div>}
      {d.status === "received" && !d.restocked && <ZBtn onClick={() => run(G + "/returns/restock", { code: d.code }, "Resellable goods returned to stock (once).")}>Return resellable goods to stock</ZBtn>}</ZCard>}</Read>}
    <ZNote kind="shield"><span>No refund is ever issued here. Stock goes back to the ledger only after you confirm the goods arrived, only for resellable, non-batch items, and only once.</span></ZNote></>;
}
// ------------------------------------------------------------ HOTHK1 housekeeping, HOTRS1 room service
function Housekeeping({ space, ctx }) {
  const [st, retry] = useGet(H + "/housekeeping", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry);
  return <><Read st={st} retry={retry} what="housekeeping tasks">{(d) => d.rows.length ? <ZList>{d.rows.map((t) => <ZRow key={t.code} icon={ZI.calendar} title={`Room ${t.room} · ${human(t.kind)}${t.priority === "urgent" ? " · urgent" : ""}`} sub={`${t.code} · ${t.branch} · ${human(t.status)}${t.auto ? " · after check-out" : ""}${t.note ? " · " + t.note : ""}`}
    right={["open", "in_progress"].includes(t.status) ? <span>{t.status === "open" && <Link onClick={() => run(H + "/housekeeping/start", { code: t.code }, "Started.")}>Start</Link>}<Link onClick={() => run(H + "/housekeeping/done", { code: t.code }, "Done.")}>Done</Link><Link onClick={() => run(H + "/housekeeping/cancel", { code: t.code }, "Cancelled.")}>Cancel</Link></span> : <ZPill>{human(t.status)}</ZPill>} />)}</ZList> : <None t="No housekeeping tasks. One is created automatically when a guest checks out." />}</Read>{note}
    <Make title="Add a task" ok="Task added." done={retry} run={(v) => send(ctx, space.code, H + "/housekeeping", { branch: v.b.trim(), room: v.r.trim(), kind: v.k || "clean", priority: v.p || "normal", note: (v.n || "").trim() || undefined })}
      fields={[{ k: "b", label: "Branch code", max: 16 }, { k: "r", label: "Room number", max: 10 }, { k: "k", label: "Kind", options: [["clean", "Clean"], ["turndown", "Turndown"], ["inspect", "Inspect"], ["maintenance", "Maintenance"]] }, { k: "p", label: "Priority", options: [["normal", "Normal"], ["urgent", "Urgent"]] }, { k: "n", label: "Note (optional)", max: 200, opt: true }]} />
    <Make title="Assign a task to a staff member" ok="Assigned." done={retry} run={(v) => send(ctx, space.code, H + "/housekeeping/assign", { code: v.c.trim(), handle: v.h.trim() })} fields={[{ k: "c", label: "Task code", max: 16, ph: "HK12" }, { k: "h", label: "Their @handle", max: 41, ph: "@name" }]} />
    <ZNote kind="info"><span>Tasks never change a room's reservation status or availability.</span></ZNote></>;
}
function RoomService({ space, ctx }) {
  const [st, retry] = useGet(H + "/orders", space.code, { ctx }); const [run, note] = useDo(space, ctx, retry); const [v, setV] = useState({}); const [msg, setMsg] = useState(null); const set = (k, x) => setV({ ...v, [k]: x });
  const go = async () => { setMsg(null); const lines = parseLines(v.lines).map((l) => ({ code: l.code, qty: l.qty })); if (lines.some((l) => !Number.isInteger(l.qty))) return setMsg({ ok: false, t: "Write each line as CODE quantity, e.g. DOSA 2." });
    try { const r = await send(ctx, space.code, H + "/orders", { kind: "room_service", branch: v.branch.trim(), reservation: v.res.trim(), note: (v.note || "").trim() || undefined, lines }); setMsg({ ok: true, t: `Order ${r.item.code} for room ${r.item.room} sent to the kitchen.` }); setV({}); retry(); } catch (e) { setMsg({ ok: false, t: say(e) }); } };
  return <><Read st={st} retry={retry} what="room-service orders">{(d) => { const r = d.rows.filter((o) => o.kind === "room_service" && ["placed", "preparing", "ready"].includes(o.status)); return r.length ? <ZList>{r.map((o) => <ZRow key={o.code} icon={ZI.doc} title={`${o.code} · ${human(o.status)}`} sub={o.items}
    right={o.status === "ready" ? <Link onClick={() => run(H + "/orders/serve", { number: o.code }, "Delivered to the room.")}>Delivered</Link> : null} />)}</ZList> : <None t="No open room-service orders." />; }}</Read>{note}
    <ZCard><div style={{ display: "grid", gap: 8 }}><b>Room-service order</b>
      <ZField label="Branch code"><ZInput value={v.branch || ""} maxLength={16} onChange={(e) => set("branch", e.target.value)} /></ZField><ZField label="Reservation number (guest must be checked in)"><ZInput value={v.res || ""} maxLength={16} onChange={(e) => set("res", e.target.value)} /></ZField>
      <ZField label="Items, one per line: CODE quantity"><textarea className="zk-input" rows={3} value={v.lines || ""} onChange={(e) => set("lines", e.target.value)} /></ZField><ZField label="Note (optional)"><ZInput value={v.note || ""} maxLength={200} onChange={(e) => set("note", e.target.value)} /></ZField>
      <ZBtn disabled={!v.branch || !v.res || !v.lines} onClick={go}>Send to kitchen</ZBtn>{msg && <ZNote kind={msg.ok ? "info" : "err"} icon={msg.ok ? undefined : ZI.alert}><span>{msg.t}</span></ZNote>}</div></ZCard>
    <ZNote kind="info"><span>Uses the restaurant menu and kitchen flow. Only checked-in guests can order. Delivered orders are added once to the stay's room bill record at check-out. No payment is taken.</span></ZNote></>;
}
export const OPS_WORK = {
  OAD008: frame("OAD008", "Org settings", Settings), ORG014: frame("ORG014", "Service catalog", Services), ORG015: frame("ORG015", "Operating hours", Hours), EMP008: frame("EMP008", "Expense claim", Expenses),
  HRM001: frame("HRM001", "HR dashboard", HrDash), EMP001: frame("EMP001", "Employee workspace", Workspace), STR009: frame("STR009", "Barcode labels", Labels), STRPO1: frame("STRPO1", "Purchase orders", PurchaseOrders),
  GRORET1: frame("GRORET1", "Return requests", Returns), HOTHK1: frame("HOTHK1", "Housekeeping", Housekeeping), HOTRS1: frame("HOTRS1", "Room service", RoomService)
};
