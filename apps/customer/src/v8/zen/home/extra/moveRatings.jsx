// Zen V2 — RID008 Ratings + trip history. Reads only the signed-in user's own trips (GET /api/v8/rides/history, /ratings in backend/rides-v8.cjs).
// Ratings are saved with POST /api/v8/rides/{code}/rating (only a customer or the assigned driver of a completed trip). Nothing is invented: when Rides is off it says so.
import { useEffect, useState } from "react";
import { ZI, ZBtn, ZCard, ZNote, ZPill } from "../../ZenKit.jsx";
import { Page, Head, signedIn } from "../homeShared.jsx";

const Foot = () => <p className="zv-foot" style={{ textAlign: "center", fontSize: 12, opacity: 0.7 }}>New Zen V2 proposal — awaiting final visual acceptance.</p>;
const money = (n, c) => `${c === "INR" ? "₹" : ""}${(n / 100).toFixed(2)}`;
export function RID008({ back, ctx }) {
  const user = signedIn(ctx); const [d, setD] = useState(null); const [r, setR] = useState(null); const [cs, setCs] = useState([]); const [off, setOff] = useState(false); const [err, setErr] = useState(""); const [busy, setBusy] = useState("");
  const load = async () => { try { const [h, g, c] = await Promise.all([ctx.api("/api/v8/rides/history"), ctx.api("/api/v8/rides/ratings"), ctx.api("/api/v8/rides/cases").catch(() => ({ cases: [] }))]); setD(h.trips || []); setR(g); setCs(c.cases || []); } catch (e) { if (e?.code === "PREVIEW_DISABLED" || e?.status === 404) setOff(true); else setErr(e?.message || "Couldn't load your trips."); } };
  useEffect(() => { if (user) load(); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  const rate = async (code, stars) => { setBusy(code); setErr(""); try { await ctx.api(`/api/v8/rides/${code}/rating`, { method: "POST", body: { stars } }); await load(); } catch (e) { setErr(e?.message || "Couldn't save the rating."); } setBusy(""); };
  return <Page id="RID008" bare><Head title="Ratings" onBack={back} pill={<ZPill>Preview</ZPill>} />
    {!user ? <ZCard><p>Sign in to see your trips and ratings.</p><ZBtn onClick={() => ctx.requireLogin()}>Sign in</ZBtn></ZCard>
      : off ? <ZNote kind="info" icon={ZI.alert}><span>Rides is not switched on here, so there are no trips or ratings to show.</span></ZNote> : <>
        {err && <ZNote kind="err" icon={ZI.alert}><span>{err}</span></ZNote>}
        {r && <ZCard><b>Ratings on your trips</b><p>{r.received.count ? `${r.received.average} average from ${r.received.count} rating${r.received.count > 1 ? "s" : ""}. Raters aren't named.` : "No one has rated you yet."}</p></ZCard>}
        {cs.length > 0 && <ZCard><b>Your support cases</b>{cs.map((c) => <p key={c.code}>{c.code} · {c.kind.replace(/_/g, " ")} · trip {c.ride_code} · {c.state === "open" ? "with staff for review" : "resolved"}{c.resolution ? ` — ${c.resolution}` : ""}</p>)}<small>Staff review cases by hand. No emergency dispatch, call or live location is involved.</small></ZCard>}
        {d && !d.length && <ZCard><p>No finished trips yet.</p></ZCard>}
        {(d || []).map((t) => <ZCard key={t.code}><b>{t.state === "completed" ? "Completed" : t.state === "cancelled" ? "Cancelled" : "Expired"} · {t.vehicle_class}</b>
          <p>{new Date(t.completed_at || t.scheduled_at).toLocaleString()} · {t.side === "customer" ? "You rode" : "You drove"} · {money(t.fare_total, t.currency)} {t.payment === "cash" ? "cash" : "HPay Test"} ({t.payment_state})</p>
          {t.my_rating ? <small>You rated this trip {t.my_rating} of 5.</small> : t.can_rate ? <div role="group" aria-label="Rate this trip" style={{ display: "flex", gap: 6 }}>{[1, 2, 3, 4, 5].map((n) => <ZBtn key={n} kind="sec" disabled={busy === t.code} onClick={() => rate(t.code, n)}>{n}</ZBtn>)}</div> : null}</ZCard>)}</>}
    <Foot /></Page>;
}
