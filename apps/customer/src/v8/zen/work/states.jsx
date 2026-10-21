// Owner: A6 work. State screens R09 (Work-Cancel) and R10 (Work-No-Show) of the approved amendments, the WBK booking-link resolver
// and TA01 (teacher application — NO APPROVED FRAME). Every screen here reads the real booking (GET /api/v8/works/bookings/{code}).
//   R09  Cancel booking   — customer cancels (POST …/cancel {reason}); reached from W04 "Cancel booking" and from R10 "Cancel free".
//   R10  Booking update   — the worker hasn't arrived (15+ min after the start of a confirmed / on-the-way booking); reached from the LateNote row in W04/W06.
//   WBK  Booking link     — { code }: loads the booking and replaces itself with the screen that fits its state (W04/W06/W07/W11).
import { useEffect, useState } from "react";
import { ZCard, ZChips, ZBtn, ZLink, ZList, ZRow, ZNote, ZPreview, ZI } from "../ZenKit.jsx";
import { Scr, useBook, useNow, NeedBooking, Skeleton, ErrorCard, EmptyCard, SignIn, Av, wname, first, fetchBooking, postBooking, bookingScreen, useLoad, STATE_TEXT } from "./work-shared.jsx";
import * as B from "./bookLogic.mjs";
import { TA01 } from "./ZenWorkApply.jsx";

const WHY = ["Fixed it myself", "Time doesn't suit", "Booked by mistake", "Other"];
const NO_SHOW_REASON = "Worker did not arrive (no-show)";
const help = (ctx) => ctx.openZen?.("home", "G23");
const Hint = ({ icon, children }) => <div className="zw-hint">{icon}<span>{children}</span></div>;

// ------------------------------------------------------------------------------------------------------------------------------------ R09
export function R09({ go, back, replace, home, ctx, say, params }) {
  const code = params.code; const now = useNow(60000); const L = useBook(ctx, code, 0);
  const [why, setWhy] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [done, setDone] = useState(false);
  return <NeedBooking id="R09" title="Cancel booking" back={back} ctx={ctx} code={code} L={L}>{(b) => {
    const nm = first(wname(b.worker)); const svc = String(b.service || "worker").toLowerCase();
    if (b.role === "worker") return <Scr id="R09" title="Cancel booking" onBack={back}><EmptyCard title="This is your job card" action="Open the job card" onAction={() => replace("W11", { code })}>Customers cancel their own bookings. Open the job card to manage this job.</EmptyCard></Scr>;
    const cancelled = done || b.state === "cancelled";
    if (cancelled) return (
      <Scr id="R09" title="Booking cancelled" onBack={back}>
        <ZCard><div className="rowf" style={{ alignItems: "flex-start" }}><span className="zk-ric tile">{ZI.check}</span><div className="zk-rt"><b className="zw-b15">Your booking is cancelled</b><small>{nm} has been told. {b.payment?.state === "refunded" ? "Your payment was refunded." : "You weren't charged."}</small></div></div></ZCard>
        <ZBtn onClick={() => go("W02", { svcName: b.service })}>Find another {svc}</ZBtn>
        <ZBtn kind="sec" onClick={home}>Back to Work</ZBtn>
      </Scr>);
    if (!(b.actions || []).includes("cancel")) {
      const ended = ["declined", "expired"].includes(b.state); const started = ["arrived", "in_progress", "completed", "closed", "disputed"].includes(b.state);
      return <Scr id="R09" title="Cancel booking" onBack={back}><EmptyCard title={ended ? `This booking already ended (${(STATE_TEXT[b.state] || b.state).toLowerCase()})` : started ? `${nm} has already started` : "This booking can't be cancelled now"} action={started ? "Raise an issue" : "Back"} onAction={started ? () => go("W08", { code }) : back}>{started ? "The job is under way, so it can't be cancelled here. If something is wrong, raise an issue and HOWDI support will help." : "Nothing was changed."}</EmptyCard></Scr>;
    }
    const ms = Date.parse(b.starts_at);
    const cancel = async () => {
      if (busy) return; setBusy(true); setErr("");
      const reason = why || (params.noShow ? NO_SHOW_REASON : "");
      try { await postBooking(ctx, code, "cancel", reason ? { reason } : {}); setDone(true); L.reload(true); } catch (e) { setErr(B.cancelError(e)); }
      setBusy(false);
    };
    return (
      <Scr id="R09" title="Cancel booking" onBack={back}>
        <ZCard><div className="zw" style={{ gap: 12 }}>
          <div className="rowf" style={{ minWidth: 0 }}><Av w={b.worker} size={44} /><div className="zk-rt"><b className="zw-b15">{nm} · Verified {svc}</b><small className="zw-1l">{[Number.isFinite(ms) ? B.slotLabel(ms, now) : "", b.summary].filter(Boolean).join(" · ")}</small></div></div>
          <div className="zw-div" />
          <div className="rowf" style={{ alignItems: "flex-start" }}><span className="zk-ric tile">{ZI.clock}</span><div className="zk-rt"><b className="zw-b15">{params.noShow ? `${nm} hasn't arrived` : `Free to cancel until ${nm} arrives`}</b><small>{params.noShow ? "Cancel now and you pay nothing." : "Cancel now and you pay nothing."}{b.payment?.state === "held" ? " Your held payment is refunded." : ""}</small></div></div>
        </div></ZCard>
        <div className="zw-whyh"><h2 className="zw-h">Why cancel?</h2><small>Optional</small></div>
        <ZChips items={WHY.map((w) => [w, w])} value={why} onChange={(v) => setWhy((x) => (x === v ? "" : v))} />
        {err && <ZNote kind="err">{err}</ZNote>}
        <ZBtn disabled={busy} onClick={cancel}>{busy ? "Cancelling…" : "Cancel booking"}</ZBtn>
        <ZBtn kind="sec" className="zw-neutral" disabled={busy} onClick={() => ((b.actions || []).includes("reschedule") ? replace("W04", { code, reschedule: true }) : b.reschedule?.pending ? replace("W04", { code }) : say("This booking can't be rescheduled now. Your booking is unchanged."))}>Reschedule instead</ZBtn>
        <Hint icon={ZI.shield}>{nm} is told politely. Your number stays hidden. <ZLink onClick={() => help(ctx)}>Get help</ZLink></Hint>
      </Scr>);
  }}</NeedBooking>;
}

// ------------------------------------------------------------------------------------------------------------------------------------ R10
export function R10({ go, back, replace, ctx, say, params }) {
  const code = params.code; const now = useNow(30000); const L = useBook(ctx, code, 15000);
  return <NeedBooking id="R10" title="Booking update" back={back} ctx={ctx} code={code} L={L}>{(b) => {
    const nm = first(wname(b.worker)); const svc = String(b.service || "worker").toLowerCase(); const ms = Date.parse(b.starts_at);
    if (b.role === "worker") return <Scr id="R10" title="Booking update" onBack={back}><EmptyCard title="This is your job card" action="Open the job card" onAction={() => replace("W11", { code })}>This update is for the customer. Open the job card to manage this job.</EmptyCard></Scr>;
    if (!B.isNoShow(b, now)) return <Scr id="R10" title="Booking update" onBack={back}><EmptyCard title={["arrived", "in_progress", "completed", "closed"].includes(b.state) ? `${nm} has arrived` : `${nm} isn't running late`} action="View booking" onAction={() => replace(bookingScreen(b), { code })}>{["cancelled", "declined", "expired"].includes(b.state) ? "This booking has ended." : "There is nothing to do here right now."}</EmptyCard></Scr>;
    const late = B.lateMinutes(b, now); const enr = B.eventTime(b, "en_route", "on_the_way"); const conf = B.eventTime(b, "consent", "confirm");
    const first1 = Number.isFinite(enr) ? ["On the way", B.clockText(enr)] : ["Booking confirmed", Number.isFinite(conf) ? B.clockText(conf) : ""];
    return (
      <Scr id="R10" title="Booking update" onBack={back}>
        <ZCard><div className="zw" style={{ gap: 12 }}>
          <div className="rowf" style={{ alignItems: "flex-start" }}><span className="zk-ric tile">{ZI.clock}</span><div className="zk-rt"><b className="zw-b17">{nm} hasn't arrived ({B.lateText(late)})</b><small>Booked for {B.slotRange(ms)} {B.dayWord(ms, now)}</small></div></div>
          <div className="zw-div" />
          <div className="zw-nsl" role="list" aria-label="Updates from the booking">
            <div className="r" role="listitem"><i className="f" aria-hidden="true" /><b>{first1[0]}</b><em>{first1[1]}</em></div>
            <div className="r" role="listitem"><i aria-hidden="true" /><b>Last location update</b><em>Not shared</em></div>
          </div>
        </div></ZCard>
        <ZBtn onClick={() => go("W03", { svcName: b.service, when: "now", area: b.area, summary: b.summary, skip: b.worker?.ref })}>Get another verified {svc} now</ZBtn>
        <ZList>
          <ZRow tile icon={ZI.phone} title="Call via HOWDI" sub="Both numbers stay hidden" right={<ZPreview />} chev onClick={() => say("Preview — calls inside HOWDI aren't connected yet")} />
          <ZRow tile icon={<span className="zw-cx">{ZI.x}</span>} title="Cancel free" sub="No-show, so nothing is charged" chev onClick={() => go("R09", { code, noShow: true })} />
        </ZList>
        <Hint icon={ZI.lock}>Your Job PIN is still private — share it only at your door. <ZLink onClick={() => help(ctx)}>Get help</ZLink></Hint>
      </Scr>);
  }}</NeedBooking>;
}

// ------------------------------------------------------------------------------------------------------------------------------------ WBK
export function WBK({ replace, back, ctx, params }) {
  const code = params.code; const L = useLoad(() => fetchBooking(ctx, code), [code], { enabled: Boolean(code && ctx.user) });
  useEffect(() => { if (L.status === "ready" && L.data) replace(bookingScreen(L.data), { code }); }, [L.status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ctx.user) return <Scr id="WBK" title="Booking" onBack={back}><SignIn ctx={ctx} what="Sign in to open this booking." /></Scr>;
  if (!code) return <Scr id="WBK" title="Booking" onBack={back}><EmptyCard title="No booking selected" action="Back to Work" onAction={back}>This link has no booking code.</EmptyCard></Scr>;
  if (L.status === "error") return <Scr id="WBK" title="Booking" onBack={back}>{L.code === 404 ? <EmptyCard title="We couldn't find that booking" action="Back to Work" onAction={back}>It may belong to another account, or the link may be wrong.</EmptyCard> : <ErrorCard title="Couldn't open this booking" message={L.error} onRetry={L.reload} />}</Scr>;
  return <Scr id="WBK" title="Booking" onBack={back}><Skeleton h={110} /><Skeleton h={160} /></Scr>;
}

export const SCREENS = { R09, R10, WBK, TA01 };
