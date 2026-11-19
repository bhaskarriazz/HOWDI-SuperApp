// ARV-013 Support view-as session (NEW ZEN-CONSISTENT PROPOSAL, awaiting final visual acceptance): Support access request. Staff ask a customer for read-only, scoped, expiring access; nothing is visible until the customer approves.
// API: /api/admin/support-access (backend/admin-support-access.cjs). No impersonation: the data is shown here as a masked, read-only view.
import React, { useEffect, useRef, useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, when } from "../core.jsx";
import { adminSessionBoundary, call, holds } from "../live.js";
import { supportConsentDeadline, supportViewCurrent, supportViewDeadline } from "./support-access-view.mjs";

const SC = [["profile", "Profile (name, @handle, masked contact, status)"], ["ride_trips", "Ride trips (list only, no addresses)"]];
export default function SupportAccess({ grants }) {
  const st = useLive("/api/admin/support-access"); const act = useAct(st.reload);
  const [f, setF] = useState({ handle: "", case_ref: "", reason: "", minutes: 30, scopes: ["profile"] }); const [view, setView] = useState(null); const [vmsg, setVmsg] = useState("");
  const boundary = adminSessionBoundary();
  const selected = useRef(null);
  const canRequest = holds(grants, "support.access.request");
  const canWrite = canRequest && !act.busy;
  const items = st.kind === "ok" ? st.data.items || [] : [];
  const activeItem = items.find((item) => item.code === view?.code);
  const deadline = supportViewDeadline(view, activeItem, boundary);
  const visibleView = deadline ? view : null;
  const scopes = visibleView?.view_as.scopes;
  const profile = scopes?.includes("profile") ? visibleView.data.profile : null;
  const trips = scopes?.includes("ride_trips") ? visibleView.data.ride_trips : null;

  useEffect(() => () => { selected.current = null; }, [boundary]);
  useEffect(() => {
    if (st.kind === "ok") return;
    selected.current = null;
    setView(null);
    setVmsg("");
  }, [st.kind]);
  useEffect(() => {
    if (!view) return;
    if (!deadline) {
      setView(null);
      return;
    }
    const timer = setTimeout(() => setView((current) => current === view ? null : current), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [view, deadline]);

  const head = <PageHead kicker="ARV-013 · PROPOSAL" title="Support view-as session" />;
  const sv = stateView(st, { what: "Support access", need: "support.access.read" }); if (sv) return <>{head}{sv}</>;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v })); const tog = (s) => set("scopes", f.scopes.includes(s) ? f.scopes.filter((x) => x !== s) : [...f.scopes, s]);
  const liveStaff = () => boundary != null && boundary === adminSessionBoundary();
  const send = async () => {
    if (!canWrite || !liveStaff()) return;
    const r = await act.run("/api/admin/support-access", { method: "POST", body: { ...f, handle: f.handle.trim(), minutes: Number(f.minutes) } }, "Request sent. Nothing is visible until the customer approves.");
    if (r.ok && liveStaff()) setF((current) => ({ ...current, handle: "", case_ref: "", reason: "" }));
  };
  const open = async (it) => {
    if (!liveStaff() || act.busy || !supportConsentDeadline(it)) return;
    const request = { code: it.code, boundary };
    selected.current = request;
    setView(null);
    setVmsg("");

    const r = await call(`/api/admin/support-access/${it.code}/view`);
    if (!supportViewCurrent(selected.current, request, adminSessionBoundary())) return;
    const next = { ...request, view_as: r.data?.view_as, data: r.data?.data };
    if (r.ok && supportViewDeadline(next, it, boundary)) setView(next);
    else setVmsg(r.message || "Not available.");
  };
  const end = (it) => {
    if (!canWrite || !liveStaff() || !["requested", "granted"].includes(it.state)) return;
    if (selected.current?.code === it.code) {
      selected.current = null;
      setView(null);
      setVmsg("");
    }
    return act.run(`/api/admin/support-access/${it.code}/end`, { method: "POST", body: {} }, "Ended.");
  };
  return <>{head}<p className="hint">Read-only. The customer chooses what you can see and for how long. Every request and view is logged and the customer can see it.</p>
    <div className="split"><div className="card"><div className="pad">
      <div className="sectionlbl">NEW REQUEST</div>
      <label className="fieldlbl" htmlFor="sa-h">Customer @handle</label><input id="sa-h" className="input" value={f.handle} disabled={!canRequest} onChange={(e) => set("handle", e.target.value)} />
      <label className="fieldlbl" htmlFor="sa-c">Case reference</label><input id="sa-c" className="input" value={f.case_ref} disabled={!canRequest} onChange={(e) => set("case_ref", e.target.value)} />
      <label className="fieldlbl" htmlFor="sa-r">Reason (the customer sees this)</label><input id="sa-r" className="input" value={f.reason} disabled={!canRequest} onChange={(e) => set("reason", e.target.value)} />
      {SC.map(([k, l]) => <label className="checkline" key={k}><span>{l}</span><input type="checkbox" checked={f.scopes.includes(k)} disabled={!canRequest} onChange={() => tog(k)} aria-label={l} /></label>)}
      <label className="fieldlbl" htmlFor="sa-m">Minutes (5–60)</label><input id="sa-m" className="input" type="number" min="5" max="60" value={f.minutes} disabled={!canRequest} onChange={(e) => set("minutes", e.target.value)} />
      <div className="btnrow" style={{ marginTop: 10 }}><button className="btn primary" disabled={!canWrite || !f.handle.trim() || !f.case_ref.trim() || f.reason.trim().length < 10 || !f.scopes.length} onClick={send}>Ask the customer</button></div><Msg m={act.msg} /></div></div>
    <div className="card"><div className="pad"><div className="sectionlbl">YOUR REQUESTS</div>
      {!items.length ? <EmptyState what="requests" hint="No requests yet." /> : <ul className="audit plain" aria-label="Requests">{items.map((it) => <li key={it.code}>{it.code} · {it.case_ref} · <span className="chip soft">{it.state}</span>{it.expires_at && it.state === "granted" ? ` until ${when(it.expires_at)}` : ""}{" "}
        {it.state === "granted" && <button className="btn" disabled={act.busy || !supportConsentDeadline(it)} onClick={() => open(it)}>View</button>}{" "}{["requested", "granted"].includes(it.state) && <button className="btn" disabled={!canWrite} onClick={() => end(it)}>End</button>}</li>)}</ul>}
      {vmsg && <p role="status">{vmsg}</p>}
      {visibleView && <div data-testid="sa-view"><div className="sectionlbl">READ-ONLY VIEW · expires {when(deadline)}</div>
        {profile && <p>{profile.name} · @{profile.handle || "—"} · {profile.email || "—"} · {profile.phone || "—"} · {profile.account_status}</p>}
        {Array.isArray(trips) && <ul className="audit plain">{trips.map((t) => <li key={t.code}>{t.code} · {t.state} · {t.side} · {t.vehicle_class}</li>)}{!trips.length && <li>No trips.</li>}</ul>}</div>}
    </div></div></div></>;
}
