// A4 states — Shop: R03 Cancel order · R04 Delivery update (approved Zen V2 amendments, built from the frames).
// Real data and actions, no new backend:
//   GET  /api/orders/:id (customer-safe order incl. shipments + delivery_resolution.issues)   GET /api/orders/me (newest order when no id is given)
//   GET  /api/orders/:id/action-policy   POST /api/orders/:id/cancel {reason}   POST /api/orders/:id/delivery-exceptions/:exceptionId/action {action, note}
// Money rule: cancelling a PAID order is refund-backed (money movement) — that button stays inactive until the payment gateway is connected.
import { useState } from "react";
import { ZI, ZBtn, ZCard, ZChips, ZNote, ZSheet, ZArea, money, useDirtyGuard } from "../ZenKit.jsx";
import { ZrPage, ZrTop, ZrSafe, ZrPrev, ZrHead, ZrHelp, ZrThumb, ZrChoice, ZrLoading, ZrError, ZrEmpty, ZrSignIn, ZrOffline, ZrGetHelp, ZG, useLoad, useOnline, readText, writeText, fmtWhen } from "../zr/zrKit.jsx";

const itemsOf = (o) => (Array.isArray(o?.items) ? o.items : []);
const nameOf = (i) => i?.product_name || i?.name || "Item";
const titleOf = (o) => { const it = itemsOf(o); return it.length ? `${nameOf(it[0])}${it.length > 1 ? ` + ${it.length - 1} more` : ""}` : "Your order"; };
const totalOf = (o) => Number(o?.grand_total ?? o?.amount ?? 0);
const upper = (v) => String(v || "").toUpperCase();
const shipmentsOf = (o) => (Array.isArray(o?.shipments) ? o.shipments : []);
const issuesOf = (o) => (Array.isArray(o?.delivery_resolution?.issues) ? o.delivery_resolution.issues : []);

// The order a screen is about: params.orderId, else the newest order that fits (R03: still open; R04: has an open delivery issue).
function useOrder(ctx, orderId, { policy, pick }) {
  return useLoad(async () => {
    if (!ctx.user) { const e = new Error("Sign in"); e.status = 401; throw e; }
    let order;
    if (orderId) order = (await ctx.api(`/api/orders/${encodeURIComponent(orderId)}`))?.order;
    else { const list = (await ctx.api("/api/orders/me"))?.orders || []; order = list.find(pick) || list[0]; }
    if (!order) return { order: null, policy: null };
    const p = policy ? (await ctx.api(`/api/orders/${encodeURIComponent(order.id)}/action-policy`))?.policy || null : null;
    return { order, policy: p };
  }, [ctx, ctx.user, orderId]);
}
const Gate = ({ ctx, r, what, empty, children }) => (!ctx.user ? <ZrSignIn ctx={ctx} what={what} /> : r.status === "loading" && !r.data ? <ZrLoading label={`Loading ${what}…`} /> : r.status === "error" ? (r.error?.status === 404 ? empty : <ZrError message={readText(r.error, true)} onRetry={r.reload} />) : !r.data?.order ? empty : children());

// ---- R03 · Cancel order ---------------------------------------------------------------------------------------------------------------------
const WHY = ["Ordered by mistake", "Arrives too late", "Changed my mind", "Other"];
export function R03({ back, ctx, params }) {
  const r = useOrder(ctx, params.orderId, { policy: true, pick: (o) => !/cancel|deliver|complete/i.test(String(o.status || "")) });
  const online = useOnline();
  const [why, setWhy] = useState(""); const [refund, setRefund] = useState("hpay");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [unsure, setUnsure] = useState(false); const [done, setDone] = useState(false);
  const o = r.data?.order; const policy = r.data?.policy;
  const paid = upper(o?.payment_status) === "PAID"; const refundBacked = policy?.cancellation_mode === "REFUND_BACKED" || paid;
  const allowed = Boolean(policy?.cancellation_allowed); const status = upper(o?.status);
  const packed = shipmentsOf(o).some((s) => s.packed_at || /PACK/.test(upper(s.status)));
  const first = itemsOf(o)[0];
  useDirtyGuard(!done && why !== "");
  const cancel = async () => {
    if (!o || busy || refundBacked) return; setBusy(true); setErr(""); setUnsure(false);
    try { await ctx.api(`/api/orders/${encodeURIComponent(o.id)}/cancel`, { method: "POST", body: { reason: why || "Customer requested cancellation" } }); setDone(true); }
    catch (e) { if (e?.sent && !e?.status) setUnsure(true); else setErr(writeText(e, true)); }
    finally { setBusy(false); }
  };
  let head; // headline + sentence of the second block of the summary card
  if (done) head = null;
  else if (!allowed) {
    head = status.startsWith("CANCEL") ? ["This order is already cancelled", "There is nothing more to do."]
      : /DELIVERED|COMPLETED/.test(status) ? ["This order was delivered", "You can ask for a return or a refund instead."]
        : ["It has already left the maker", "Orders that are on their way can't be cancelled. If delivery goes wrong, you'll see your options on the order."];
  } else if (refundBacked) head = [packed ? "Packed, not shipped — you can still cancel" : "The maker hasn't packed it yet — you can cancel", `Cancelling asks for the full ${money(totalOf(o))} back. Nothing moves until you confirm.`];
  else head = [packed ? "Packed, not shipped — free cancellation" : "The maker hasn't packed it yet — free cancellation", "Nothing was charged for this order. Nothing moves until you confirm."];
  return (
    <ZrPage id="R03" title="Cancel order" onBack={back}>
      {!online && <ZrOffline />}
      <Gate ctx={ctx} r={r} what="this order" empty={<ZrEmpty icon={ZI.bag} title="No order to cancel" action="Back" onAction={back}>When you place an order it shows up here.</ZrEmpty>}>
        {() => (done ? <>
          <ZCard className="zr-card"><ZrTop icon={ZI.check} title="Order cancelled"><p>{titleOf(o)} was cancelled. Nothing was charged for it.</p></ZrTop></ZCard>
          <div className="zr-actions"><ZBtn onClick={back}>Back to your order</ZBtn></div>
          <ZrHelp>Questions? <ZrGetHelp ctx={ctx} /></ZrHelp>
        </> : <>
          <ZCard className="zr-card">
            <div className="zr-item"><ZrThumb src={first?.image_url} /><span className="n"><b>{titleOf(o)}</b><small>{o.order_number ? `#${o.order_number}` : fmtWhen(o.created_at)}</small></span><span className="p">{money(totalOf(o))}</span></div>
            <div className="zr-sep"><ZrTop icon={ZI.bag} title={head[0]}><p className="zr-ink">{head[1]}</p></ZrTop></div>
          </ZCard>
          {allowed && <>
            <ZrHead title="Why cancel?" hint="Optional" />
            <ZChips items={WHY} value={why} onChange={(k) => setWhy(why === k ? "" : k)} />
            {refundBacked && <>
              <ZrHead title="Refund to" right={<ZrPrev>Preview — payments not live</ZrPrev>} />
              <ZrChoice label="Refund to" value={refund} onChange={setRefund} items={[{ key: "hpay", title: "HPay wallet", sub: "Instant" }, { key: "orig", title: o.payment_method ? `Original method · ${o.payment_method}` : "Original method", sub: "5–7 working days" }]} />
              <ZNote kind="lock">Cancelling a paid order needs a refund, and the payment gateway is not connected yet — so this stays off for now.</ZNote>
            </>}
          </>}
          {unsure && <ZNote kind="err">We couldn't confirm the cancellation. Check your order before trying again.</ZNote>}
          {err && <ZNote kind="err">{err}</ZNote>}
          <div className="zr-actions two">
            <ZBtn kind="sec" onClick={back}>{allowed ? "Keep my order" : "Back to your order"}</ZBtn>
            {allowed && <ZBtn disabled={busy || refundBacked} aria-disabled={busy || refundBacked} onClick={cancel}>{busy ? "Cancelling…" : "Cancel order"}</ZBtn>}
          </div>
          {unsure && <ZBtn kind="sec" icon={ZI.refresh} onClick={r.reload}>Check my order</ZBtn>}
          <ZrHelp>{allowed ? "Cancelling is free until it ships. " : ""}Questions? <ZrGetHelp ctx={ctx} /></ZrHelp>
        </>)}
      </Gate>
    </ZrPage>
  );
}

// ---- R04 · Delivery update ------------------------------------------------------------------------------------------------------------------
const ISSUE_TEXT = {
  NDR: (n) => `The courier couldn't deliver your ${n}. Pick what works for you.`,
  DELIVERY_FAILED: (n) => `The courier couldn't deliver your ${n}. Pick what works for you.`,
  CUSTOMER_UNREACHABLE: (n) => `The courier couldn't reach you with your ${n}. Pick what works for you.`,
  ADDRESS_ISSUE: (n) => `The courier needs a better address for your ${n}.`,
  RTO: (n) => `Your ${n} is on its way back to the maker.`,
  LOST: (n) => `Your ${n} was reported lost on the way.`,
  DAMAGED: (n) => `Your ${n} was reported damaged on the way.`,
  PICKUP_FAILED: (n) => `Pickup of your ${n} from the maker is delayed.`,
};
const DONE_TITLE = { REATTEMPT: "Reschedule requested", CONFIRM_ADDRESS: "New address sent", REPLACEMENT_REVIEW: "Replacement review opened", REFUND_REVIEW: "Refund review opened" };
const CTA = { REATTEMPT: "Reschedule delivery", CONFIRM_ADDRESS: "Send new address", REPLACEMENT_REVIEW: "Ask for a replacement" };
const ACTION_WORD = { REATTEMPT: "a new delivery attempt", CONFIRM_ADDRESS: "a change of address", CONTACT_ME: "a call from the courier", REFUND_REVIEW: "a refund review", REPLACEMENT_REVIEW: "a replacement review" };
export function R04({ back, ctx, params }) {
  const r = useOrder(ctx, params.orderId, { pick: (o) => issuesOf(o).length > 0 });
  const online = useOnline();
  const [pick, setPick] = useState(""); const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [unsure, setUnsure] = useState(false); const [done, setDone] = useState(null); const [ask, setAsk] = useState(false);
  const o = r.data?.order; const issues = issuesOf(o);
  const issue = issues.find((i) => String(i.exception_id) === String(params.exceptionId)) || issues[0];
  const actions = issue?.actions || [];
  useDirtyGuard(!done && note.trim() !== "");
  const name = itemsOf(o)[0] ? nameOf(itemsOf(o)[0]).toLowerCase() : "order";
  const rows = [];
  if (actions.includes("REATTEMPT")) rows.push({ key: "REATTEMPT", title: "Reschedule", sub: issue.next_attempt_at ? `Next try ${fmtWhen(issue.next_attempt_at)}` : "Same address · we ask the courier to try again" });
  if (actions.includes("REATTEMPT") || actions.includes("CONFIRM_ADDRESS")) rows.push({ key: "PICKUP", title: "Pick up from a hub", sub: "Collect it yourself", right: <ZrPrev sm>Not available yet</ZrPrev>, disabled: true });
  if (actions.includes("CONFIRM_ADDRESS")) rows.push({ key: "CONFIRM_ADDRESS", title: "Change address", sub: "Send it somewhere you'll be", extra: <label className="zk-field"><span className="zk-fl">New address or delivery instruction</span><ZArea value={note} maxLength={900} onChange={(e) => setNote(e.target.value)} placeholder="House or flat, street, landmark, pincode" /></label> });
  if (actions.includes("REPLACEMENT_REVIEW")) rows.push({ key: "REPLACEMENT_REVIEW", title: "Ask for a replacement", sub: "HOWDI checks the shipment first" });
  const sel = rows.find((x) => x.key === pick && !x.disabled) || rows.find((x) => !x.disabled);
  const refundOnly = !rows.some((x) => !x.disabled) && actions.includes("REFUND_REVIEW");
  const send = async (action, text) => {
    if (!o || !issue || busy) return; setErr(""); setUnsure(false);
    if (action === "CONFIRM_ADDRESS" && text.trim().length < 6) { setErr("Add the address or delivery instruction first."); return; }
    setBusy(true);
    try { const out = await ctx.api(`/api/orders/${encodeURIComponent(o.id)}/delivery-exceptions/${encodeURIComponent(issue.exception_id)}/action`, { method: "POST", body: { action, ...(text.trim() ? { note: text.trim() } : {}) } }); setDone({ action, ...(out?.resolution || {}) }); setAsk(false); }
    catch (e) { if (e?.sent && !e?.status) setUnsure(true); else setErr(writeText(e, true)); setAsk(false); }
    finally { setBusy(false); }
  };
  const when = issue?.opened_at ? fmtWhen(issue.opened_at) : "";
  return (
    <ZrPage id="R04" title="Delivery update" onBack={back}>
      {!online && <ZrOffline />}
      <Gate ctx={ctx} r={r} what="your delivery" empty={<ZrEmpty icon={ZG.truck} title="No order here" action="Back" onAction={back}>We couldn't find an order with a delivery update.</ZrEmpty>}>
        {() => (!issue ? <>
          <ZrEmpty icon={ZG.truck} title="No delivery problem to fix" action="Back to your order" onAction={back}>This order has no open delivery issue. If something looks wrong, ask for help.</ZrEmpty>
          <ZrHelp>Not sure what happened? <ZrGetHelp ctx={ctx} /></ZrHelp>
        </> : done ? <>
          <ZCard className="zr-card"><ZrTop icon={ZI.check} title={DONE_TITLE[done.action] || "Request sent"}>
            <p>{done.message || "Your request was recorded."}</p>
            {done.next_attempt_at && <p className="zr-ink">Next attempt: {fmtWhen(done.next_attempt_at)}</p>}
            <ZrSafe>Your money is safe — nothing is charged twice.</ZrSafe></ZrTop></ZCard>
          <div className="zr-actions"><ZBtn onClick={back}>Back to your order</ZBtn></div>
          <ZrHelp>Not sure what happened? <ZrGetHelp ctx={ctx} /></ZrHelp>
        </> : <>
          <ZCard className="zr-card"><ZrTop icon={ZG.truck} title={`${issue.title}${when ? ` — ${when}` : ""}`}>
            <p>{(ISSUE_TEXT[issue.type] || (() => issue.help_text || "Choose what happens next."))(name)}</p>
            <ZrSafe>Your money is safe — nothing is charged twice.</ZrSafe></ZrTop></ZCard>
          {issue.customer_action && <ZNote kind="info">You already asked for {ACTION_WORD[issue.customer_action] || "an update"}. You can change your mind below.</ZNote>}
          {rows.length > 0 && <>
            <ZrHead title="What works for you?" />
            <ZrChoice label="What works for you?" value={sel?.key} onChange={setPick} items={rows} />
          </>}
          {unsure && <ZNote kind="err">We couldn't confirm that went through. Check your order before trying again.</ZNote>}
          {err && <ZNote kind="err">{err}</ZNote>}
          {!rows.length && !refundOnly && <ZNote kind="info">There is nothing for you to do right now. We'll update this order when it moves.</ZNote>}
          <div className="zr-actions">
            {sel && <ZBtn disabled={busy} onClick={() => send(sel.key, sel.key === "CONFIRM_ADDRESS" ? note : "")}>{busy ? "Sending…" : CTA[sel.key]}</ZBtn>}
            {actions.includes("REFUND_REVIEW") ? <ZBtn kind={refundOnly ? "pri" : "sec"} disabled={busy} onClick={() => setAsk(true)}>Cancel and get a refund</ZBtn>
              : rows.length > 0 && <><ZBtn kind="sec" aria-disabled="true" aria-describedby="r04-why" onClick={(e) => e.preventDefault()}>Cancel and get a refund</ZBtn><p id="r04-why" className="zr-why">Cancelling an order that has already shipped isn't available yet. Ask for help if you want your money back.</p></>}
            {unsure && <ZBtn kind="sec" icon={ZI.refresh} onClick={r.reload}>Check my order</ZBtn>}
          </div>
          <ZrHelp>Not sure what happened? <ZrGetHelp ctx={ctx} /></ZrHelp>
        </>)}
      </Gate>
      {ask && <ZSheet title="Open a refund review?" sub="HOWDI checks the shipment and payment records first. A refund isn't promised until they're verified." onClose={() => setAsk(false)}>
        <div className="zr-actions"><ZBtn disabled={busy} onClick={() => send("REFUND_REVIEW", "")}>{busy ? "Sending…" : "Open refund review"}</ZBtn><ZBtn kind="sec" onClick={() => setAsk(false)}>Not now</ZBtn></div>
      </ZSheet>}
    </ZrPage>
  );
}

export const SCREENS = { R03, R04 };
