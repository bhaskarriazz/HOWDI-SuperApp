// Reusable, approved-kit-only building blocks for the customer bridge (ZenKit components + spark.css tokens; no new visuals).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ZI, ZCard, ZRow, ZList, ZBtn, ZLink, ZNote, ZSheet, ZTimeline, ZInput, ZField, ZArea, ZPill } from "../../ZenKit.jsx";
import { Loading, ErrorBox, Empty, SignIn } from "../common.jsx";
import { describeError, boostApi, reportApi, plansApi, BOOST_PILL, planRows, reportTarget } from "./bridgeClient.mjs";
import { moduleSessionKey, sessionRequests } from "../../sessionRequest.mjs";

const bridgeScope = (ctx) => `${ctx?.user?.id ?? ctx?.user?.public_username ?? "guest"}:${moduleSessionKey(ctx)}`;

// One loader hook for every read: {status: loading|ok|signin|denied|unavailable|error, data, error, reload}
export function useBridgeRead(ctx, load, deps = []) {
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]); const scope = bridgeScope(ctx);
  const [s, setS] = useState(() => ({ scope, status: ctx.user ? "loading" : "signin", data: null, error: null })); const [n, setN] = useState(0);
  const ref = useRef(load); ref.current = load;
  useEffect(() => {
    if (!ctx.user) { setS({ scope, status: "signin", data: null, error: null }); return undefined; }
    let live = true; setS({ scope, status: "loading", data: null, error: null });
    Promise.resolve().then(() => ref.current(accountCtx.api)).then((d) => live && setS({ scope, status: "ok", data: d, error: null }))
      .catch((e) => { if (!live) return; const d = describeError(e); setS({ scope, status: d.kind === "signin" ? "signin" : d.kind === "denied" ? "denied" : d.kind === "unavailable" ? "unavailable" : "error", data: null, error: d }); });
    return () => { live = false; };
  }, [accountCtx, scope, ctx.user, n, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = s.scope === scope ? s : { scope, status: ctx.user ? "loading" : "signin", data: null, error: null };
  return { ...current, reload: useCallback(() => setN((x) => x + 1), []) };
}
// Renders the non-ok states; returns null when the data is ready.
export function BridgeState({ read, ctx, what, empty }) {
  if (read.status === "ok") return empty ? empty : null;
  if (read.status === "loading") return <Loading label={`Loading ${what}…`} />;
  if (read.status === "signin") return <SignIn ctx={ctx} what={what} />;
  if (read.status === "denied") return <Empty icon="lock" title="Not available for this account" sub={read.error?.message} />;
  if (read.status === "unavailable") return <ErrorBox message={read.error?.message} onRetry={read.reload} />;
  return <ErrorBox message={read.error?.message} onRetry={read.reload} />;
}

const when = (t) => { try { return new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" }); } catch { return ""; } };

// ---- Boost: status of one request (real data; nothing here implies delivery)
export function BoostRequestStatus({ request, onResubmit, onWithdraw, busy }) {
  const [label] = BOOST_PILL[request.status] || [request.status_label];
  return (
    <div data-testid="boost-status">
      <ZCard>
        <div className="zsp-post"><div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16 }}>{request.name}</b><small className="zsp-muted" style={{ display: "block" }}>{request.target_type} boost · {request.code}</small></div>
          <span className="zk-pill" data-testid="boost-pill">{label}</span></div>
        <ZTimeline items={(request.timeline || []).map((e, i, a) => ({ title: e.event, time: when(e.at), done: i < a.length - 1, now: i === a.length - 1 }))} />
      </ZCard>
      {request.message_from_review && <ZNote kind="info"><b>From the HOWDI review team:</b> {request.message_from_review}</ZNote>}
      {request.note && <ZNote kind="shield">{request.note}</ZNote>}
      {request.status === "pending" && <ZNote>We're reviewing this. You'll see the result here.</ZNote>}
      {request.status === "rejected" && <ZNote kind="info">You can start a new request any time.</ZNote>}
      <ZNote kind="lock">Paid promotion isn't available yet — nothing is running and nothing has been charged.</ZNote>
      {request.can_withdraw && onWithdraw && <ZBtn kind="sec" disabled={busy} onClick={onWithdraw} data-testid="boost-withdraw">Withdraw request</ZBtn>}
      {request.can_resubmit && onResubmit && <ZBtn disabled={busy} onClick={onResubmit}>Edit and send again</ZBtn>}
    </div>
  );
}

// ---- Boost: list of own requests grouped by tab
export function BoostRequestList({ requests, onOpen }) {
  return (
    <ZList>{requests.map((r) => {
      const [label] = BOOST_PILL[r.status] || [r.status_label];
      return <ZRow key={r.code} title={r.name} sub={`${r.target_type} boost · ${when(r.submitted_at)}`} chev onClick={() => onOpen(r.code)} right={<span className="zk-pill">{label}</span>} />;
    })}</ZList>
  );
}

// ---- SmartView: history of own reports
export function ReportHistory({ reports }) {
  if (!reports.length) return <p className="zsp-muted" data-testid="report-history-empty">You haven't reported any sites yet.</p>;
  return <ZList className="zsp-reports">{reports.map((r) => <ZRow key={r.code} title={r.domain} sub={`${r.code} · ${when(r.submitted_at)}`} right={<span className="zk-pill" data-testid="report-pill">{r.status_label}</span>} />)}</ZList>;
}

// ---- SmartView: "Report this link" sheet (explicit user action; only the site's address is sent, never the path or query)
export function ReportLinkSheet({ ctx, url, onClose, say }) {
  const accountCtx = useMemo(() => sessionRequests(ctx), [ctx]); const scope = bridgeScope(ctx);
  const [formState, setFormState] = useState(() => ({ scope, note: "", busy: false, res: null, err: null }));
  const liveScope = useRef(scope); liveScope.current = scope;
  const form = formState.scope === scope ? formState : { scope, note: "", busy: false, res: null, err: null };
  const patchForm = (patch) => setFormState((current) => {
    if (liveScope.current !== scope) return current;
    return current.scope === scope ? { ...current, ...patch } : { scope, note: "", busy: false, res: null, err: null, ...patch };
  });
  const { note, busy, res, err } = form;
  const target = reportTarget(url);
  const hist = useBridgeRead(ctx, (api) => reportApi(api).list(), [res && res.report && res.report.code]);
  const submit = async () => {
    if (!target.ok || busy) return; patchForm({ busy: true, err: null });
    try { const r = await reportApi(accountCtx.api).submit(target.origin, note.trim()); patchForm({ res: r }); say?.(r.already_blocked ? "That site is already blocked." : "Thanks — your report was sent."); }
    catch (e) {
      const d = e?.code === "SESSION_CHANGED" ? { kind: "error", message: e.message } : describeError(e);
      patchForm({ err: d }); if (d.kind === "signin") accountCtx.requireLogin?.();
    }
    finally { patchForm({ busy: false }); }
  };
  return (
    <ZSheet title="Report this link" sub={target.ok ? target.host : undefined} onClose={onClose}>
      {!ctx.user ? <SignIn ctx={ctx} what="reporting" /> : res ? (
        <div data-testid="report-done"><ZNote kind="shield">{res.already_blocked ? res.message : "Thanks. The HOWDI team will review this site. SmartView blocking isn't switched on yet, so your report doesn't block anything on its own."}</ZNote></div>
      ) : (
        <div data-testid="report-form">
          {!target.ok ? <ZNote kind="err">{target.message}</ZNote> : <>
            <ZField label="What looked wrong? (optional)" hint="Don't include passwords or personal details.">
              <ZArea maxLength={200} value={note} onChange={(e) => patchForm({ note: e.target.value })} placeholder="For example: asked me to pay a fee" aria-label="What looked wrong" />
            </ZField>
            <ZNote kind="lock">Only the website address ({target.host}) is sent — not the full link.</ZNote></>}
          {err && <ZNote kind="err">{err.kind === "duplicate" ? "You've already reported this site. It's still being reviewed." : err.message}</ZNote>}
          <ZBtn disabled={!target.ok || busy} onClick={submit}>{busy ? "Sending…" : "Send report"}</ZBtn>
        </div>
      )}
      <h2 className="zsp-h2">Your recent reports</h2>
      {hist.status === "ok" ? <ReportHistory reports={hist.data.reports || []} /> : hist.status === "loading" ? <Loading /> : hist.status === "signin" ? null : <p className="zsp-muted">Couldn't load your reports right now.</p>}
    </ZSheet>
  );
}

// ---- HOWDI memberships: informational catalog only; no purchase or access grant
export function PlanComparison({ ctx, onSelect }) {
  const read = useBridgeRead(ctx, (api) => plansApi(api).get());
  if (read.status !== "ok") return <BridgeState read={read} ctx={ctx} what="the plan comparison" />;
  const { plans, rows, missingPlans } = planRows(read.data);
  const plansWithoutBenefits = plans.filter((plan) => plan.benefits.length === 0).map((plan) => plan.name);
  const catalogLabel = (status) => ({ AVAILABLE: "Catalog entry available", UNAVAILABLE: "Unavailable", PRICING_NOT_FINAL: "Pricing not finalized", UNKNOWN: "Status not confirmed" })[status] || "Status not confirmed";
  return (
    <div data-testid="plan-comparison">
      {plans.length > 0 ? <div className="q011-membership-plans" aria-label="Global HOWDI membership options">
        {plans.map((p) => <ZCard key={p.slug} className="q011-plan-card" data-testid={`membership-plan-${p.slug.toLowerCase()}`}>
          <div className="q011-plan-heading">
            <h3>{p.name}</h3>
            <div className="q011-plan-markers"><span className="q011-plan-price">{p.price}</span><span className="q011-plan-status">{catalogLabel(p.catalogStatus)}</span></div>
          </div>
          {p.description ? <p className="q011-plan-description">{p.description}</p> : null}
          <div className="q011-plan-action">{onSelect ? <ZLink onClick={() => onSelect(p)}>Checkout availability</ZLink> : <span>Plan changes unavailable</span>}</div>
        </ZCard>)}
      </div> : null}
      {missingPlans.length > 0 ? <ZNote kind="info">The current catalog did not return: {missingPlans.map((code) => code.replace("HOWDI_", "")).join(", ")}. No substitute plans are shown.</ZNote> : null}
      {plans.length === 0 ? <Empty icon="lock" title="Membership catalog unavailable" sub="The server did not return any of the three canonical global plans." /> : null}
      {plansWithoutBenefits.length > 0 ? <ZNote kind="info">Benefit details have not been published for: {plansWithoutBenefits.join(", ")}. Only catalog benefits returned by the server are compared.</ZNote> : null}
      {rows.length > 0 ? <div className="q011-benefit-table zk-card" tabIndex={0} aria-label="Membership benefits returned by the catalog">
        <h2 className="zsp-h2">Benefits returned by the catalog</h2>
        <table className="zsp-cmp" aria-label="Server-listed membership benefits" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr><th scope="col" style={{ textAlign: "left", padding: "8px 6px" }}>Benefit</th>{plans.map((p) => <th scope="col" key={p.slug} style={{ padding: "8px 6px", textAlign: "center" }}>{p.name}<small style={{ display: "block", fontWeight: 500, color: "var(--z-muted)" }}>{p.price}</small></th>)}</tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.key} style={{ borderTop: "1px solid var(--z-line)" }}>
              <th scope="row" style={{ textAlign: "left", padding: "8px 6px", fontWeight: 600 }}>{r.label}</th>
              {r.cells.map((c) => <td key={c.plan} style={{ textAlign: "center", padding: "8px 6px" }} aria-label={`${r.label}: ${c.text} on ${c.plan}`}>{c.on ? ZI.check : <span aria-hidden="true">—</span>}<span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{c.text}</span></td>)}
            </tr>
          ))}</tbody>
        </table>
      </div> : null}
      <ZNote kind="lock">This is the global HOWDI membership catalog. Benefits are informational and do not grant access. Checkout, billing and entitlement verification are unavailable. Creator fan memberships are separate and do not change this plan.</ZNote>
    </div>
  );
}
