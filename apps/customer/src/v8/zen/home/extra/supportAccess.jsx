// NEW PROPOSAL (no Atlas screen id) — "Support access": the customer sees who asked HOWDI support for access, chooses what they may see and for how long, and can revoke at any time.
// API: /api/v8/support-access (backend/admin-support-access.cjs). Staff can only look, read-only and masked; they never sign in as you.
import { useEffect, useState } from "react";
import { ZI, ZBtn, ZCard, ZNote, ZPill } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";

const LBL = { profile: "Your profile (name, @handle, masked contact, status)", ride_trips: "Your ride trips (list only, no addresses)" };
const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p>;
function Item({ it, api, reload }) {
  const [sel, setSel] = useState(it.scopes); const [mins, setMins] = useState(it.requested_minutes); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [log, setLog] = useState(null);
  const post = async (what, body) => { setBusy(true); setErr(""); try { await api(`/api/v8/support-access/${it.code}/${what}`, { method: "POST", body: body || {} }); reload(); } catch (e) { setErr(e?.message || "Couldn't save that."); } setBusy(false); };
  const showLog = async () => { try { setLog((await api(`/api/v8/support-access/${it.code}/activity`)).events); } catch { setLog([]); } };
  return <ZCard><b>{it.requested_by} · case {it.case_ref}</b><p>{it.reason}</p><ZPill>{it.state}</ZPill>
    {it.state === "requested" && <>
      <p>Choose what they may see (read-only, masked):</p>
      {it.scopes.map((s) => <label key={s} style={{ display: "flex", gap: 8 }}><input type="checkbox" checked={sel.includes(s)} onChange={() => setSel((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]))} />{LBL[s] || s}</label>)}
      <label>Minutes of access (up to {it.requested_minutes}): <input type="number" min="5" max={it.requested_minutes} value={mins} onChange={(e) => setMins(Number(e.target.value))} style={{ width: 70 }} /></label>
      <ZBtn disabled={busy || !sel.length} onClick={() => post("approve", { scopes: sel, minutes: mins })}>Allow</ZBtn> <ZBtn kind="sec" disabled={busy} onClick={() => post("decline")}>Decline</ZBtn></>}
    {it.state === "granted" && <><p>They can see: {it.granted_scopes.map((s) => LBL[s] || s).join("; ")}. Until {new Date(it.expires_at).toLocaleTimeString()}.</p><ZBtn kind="sec" disabled={busy} onClick={() => post("revoke")}>Stop access now</ZBtn></>}
    {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}
    <p><button type="button" className="zk-link" onClick={showLog}>What happened</button></p>
    {log && (log.length ? <ul>{log.map((e, i) => <li key={i}>{new Date(e.at).toLocaleString()} · {e.by} · {e.action}</li>)}</ul> : <small>No activity.</small>)}</ZCard>;
}
export function SUPACC1({ back, ctx }) {
  const user = signedIn(ctx); const [items, setItems] = useState(null); const [err, setErr] = useState("");
  const load = async () => { try { setItems((await ctx.api("/api/v8/support-access")).items); } catch (e) { setErr(e?.message || "Couldn't load."); } };
  useEffect(() => { if (user) load(); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Page id="SUPACC1" bare><Head title="Support access" onBack={back} pill={<ZPill>Proposal</ZPill>} />
    {!user ? <ZCard><p>Sign in to see support access requests.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard> : <>
      <ZNote kind="shield" icon={ZI.lock}><span>HOWDI support can only look if you allow it. They never sign in as you, can't change anything, see masked details, and access ends on its own. You can stop it at any time.</span></ZNote>
      {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}
      {items && !items.length && <ZCard><p>No requests. Nobody from support has access to your account.</p></ZCard>}
      {(items || []).map((it) => <Item key={it.code} it={it} api={ctx.api} reload={load} />)}</>}
    <Foot /></Page>;
}
