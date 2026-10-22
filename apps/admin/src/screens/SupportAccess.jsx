// ARV-013 Support view-as session (NEW ZEN-CONSISTENT PROPOSAL, awaiting final visual acceptance): Support access request. Staff ask a customer for read-only, scoped, expiring access; nothing is visible until the customer approves.
// API: /api/admin/support-access (backend/admin-support-access.cjs). No impersonation: the data is shown here as a masked, read-only view.
import React, { useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, when } from "../core.jsx";
import { call } from "../live.js";

const SC = [["profile", "Profile (name, @handle, masked contact, status)"], ["ride_trips", "Ride trips (list only, no addresses)"]];
export default function SupportAccess() {
  const st = useLive("/api/admin/support-access"); const act = useAct(st.reload);
  const [f, setF] = useState({ handle: "", case_ref: "", reason: "", minutes: 30, scopes: ["profile"] }); const [view, setView] = useState(null); const [vmsg, setVmsg] = useState("");
  const head = <PageHead kicker="ARV-013 · PROPOSAL" title="Support view-as session" />;
  const sv = stateView(st, { what: "Support access", need: "support.access.read" }); if (sv) return <>{head}{sv}</>;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v })); const tog = (s) => set("scopes", f.scopes.includes(s) ? f.scopes.filter((x) => x !== s) : [...f.scopes, s]);
  const send = async () => { const r = await act.run("/api/admin/support-access", { method: "POST", body: { ...f, handle: f.handle.trim(), minutes: Number(f.minutes) } }, "Request sent. Nothing is visible until the customer approves."); if (r.ok) setF({ ...f, handle: "", case_ref: "", reason: "" }); };
  const open = async (it) => { setVmsg(""); const r = await call(`/api/admin/support-access/${it.code}/view`); if (r.ok) setView({ code: it.code, ...r.data }); else { setView(null); setVmsg(r.message || "Not available."); } };
  const items = st.data.items || [];
  return <>{head}<p className="hint">Read-only. The customer chooses what you can see and for how long. Every request and view is logged and the customer can see it.</p>
    <div className="split"><div className="card"><div className="pad">
      <div className="sectionlbl">NEW REQUEST</div>
      <label className="fieldlbl" htmlFor="sa-h">Customer @handle</label><input id="sa-h" className="input" value={f.handle} onChange={(e) => set("handle", e.target.value)} />
      <label className="fieldlbl" htmlFor="sa-c">Case reference</label><input id="sa-c" className="input" value={f.case_ref} onChange={(e) => set("case_ref", e.target.value)} />
      <label className="fieldlbl" htmlFor="sa-r">Reason (the customer sees this)</label><input id="sa-r" className="input" value={f.reason} onChange={(e) => set("reason", e.target.value)} />
      {SC.map(([k, l]) => <label className="checkline" key={k}><span>{l}</span><input type="checkbox" checked={f.scopes.includes(k)} onChange={() => tog(k)} aria-label={l} /></label>)}
      <label className="fieldlbl" htmlFor="sa-m">Minutes (5–60)</label><input id="sa-m" className="input" type="number" min="5" max="60" value={f.minutes} onChange={(e) => set("minutes", e.target.value)} />
      <div className="btnrow" style={{ marginTop: 10 }}><button className="btn primary" disabled={act.busy || !f.handle.trim() || !f.case_ref.trim() || f.reason.trim().length < 10 || !f.scopes.length} onClick={send}>Ask the customer</button></div><Msg m={act.msg} /></div></div>
    <div className="card"><div className="pad"><div className="sectionlbl">YOUR REQUESTS</div>
      {!items.length ? <EmptyState what="requests" hint="No requests yet." /> : <ul className="audit plain" aria-label="Requests">{items.map((it) => <li key={it.code}>{it.code} · {it.case_ref} · <span className="chip soft">{it.state}</span>{it.expires_at && it.state === "granted" ? ` until ${when(it.expires_at)}` : ""}{" "}
        {it.state === "granted" && <button className="btn" onClick={() => open(it)}>View</button>}{" "}{["requested", "granted"].includes(it.state) && <button className="btn" disabled={act.busy} onClick={() => act.run(`/api/admin/support-access/${it.code}/end`, { method: "POST", body: {} }, "Ended.")}>End</button>}</li>)}</ul>}
      {vmsg && <p role="status">{vmsg}</p>}
      {view && <div data-testid="sa-view"><div className="sectionlbl">READ-ONLY VIEW · expires {when(view.view_as.expires_at)}</div>
        {view.data.profile && <p>{view.data.profile.name} · @{view.data.profile.handle || "—"} · {view.data.profile.email || "—"} · {view.data.profile.phone || "—"} · {view.data.profile.account_status}</p>}
        {view.data.ride_trips && <ul className="audit plain">{view.data.ride_trips.map((t) => <li key={t.code}>{t.code} · {t.state} · {t.side} · {t.vehicle_class}</li>)}{!view.data.ride_trips.length && <li>No trips.</li>}</ul>}</div>}
    </div></div></div></>;
}
