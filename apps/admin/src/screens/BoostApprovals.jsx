import React, { useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, when } from "../core.jsx";
import { adminSessionBoundary, holds } from "../live.js";

const decisionStates = { approve: "approved", request_changes: "changes_requested", reject: "rejected" };

export default function BoostApprovals({ grants, search = "" }) {
  const [filter, setFilter] = useState("pending");
  const st = useLive(filter === "changes" ? "/api/admin/boosts?view=changes" : "/api/admin/boosts");
  const act = useAct(st.reload);
  const [selId, setSelId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [actionCode, setActionCode] = useState(null);
  const canReview = holds(grants, "boost.review");
  const boundary = adminSessionBoundary();
  const head = <PageHead kicker="BOOST · REVIEW QUEUE" title="Boost approvals" />;
  const expectedStatus = filter === "changes" ? "changes_requested" : "pending";
  const valid = Array.isArray(st.data?.items) && ["pending", "flagged", "changes"].every((key) => Number.isSafeInteger(st.data.counts?.[key]) && st.data.counts[key] >= 0)
    && st.data.items.every((item) => item && /^BST-\d{1,8}$/.test(item.code) && item.status === expectedStatus
      && [item.name, item.owner, item.type, item.budget].every((value) => typeof value === "string")
      && Array.isArray(item.flags) && item.flags.every((flag) => typeof flag === "string"));
  const state = st.kind === "ok" && !valid ? { kind: "error", message: "The Admin service returned an unexpected approval queue." } : st;
  const sv = stateView(state, { what: "the approvals queue", need: "boost.read" });
  if (sv) return <>{head}{sv}{["unavailable", "error", "invalid"].includes(state.kind) && <button type="button" className="btn" onClick={st.reload}>Retry</button>}</>;
  const { items, counts } = st.data;
  const needle = search.trim().toLowerCase();
  const rows = items.filter((item) => (filter !== "flagged" || item.flags.length > 0) &&
    (!needle || [item.name, item.owner, item.code].some((value) => value.toLowerCase().includes(needle))));
  const sel = rows.find((r) => r.code === selId) || rows[0];
  const reason = draft?.code === sel?.code ? draft?.reason || "" : "";
  const filters = [["pending", "Pending", counts.pending], ["flagged", "Flagged", counts.flagged], ["changes", "Changes asked", counts.changes]];
  const select = (code) => { setSelId(code); setDraft(null); act.clear(); };
  const decide = async (decision) => {
    if (!canReview || act.busy || !sel || filter === "changes" || boundary == null || boundary !== adminSessionBoundary()) return;
    const code = sel.code;
    setActionCode(code);
    const r = await act.run(`/api/admin/boosts/${code}/decide`, { method: "POST", body: { decision, reason: reason.trim() } }, `Decision recorded for ${code}.`,
      (data) => data?.status === "success" && data.item?.code === code && data.item.status === decisionStates[decision]);
    if (r.ok) {
      setDraft((current) => current?.code === code ? null : current);
      setSelId((current) => current === code ? null : current);
    }
  };
  return (
    <>
      <PageHead kicker="BOOST · REVIEW QUEUE" title="Boost approvals">
        <div className="row" role="group" aria-label="Queue filters" style={{ gap: 8 }}>
          {filters.map(([k, l, n]) => <button key={k} className={"pill" + (filter === k ? " active" : "")} aria-pressed={filter === k} onClick={() => { setFilter(k); select(null); }}>{l}{n > 0 ? " · " + n : ""}</button>)}
        </div>
      </PageHead>
      {act.msg?.tone === "ok" && <Msg m={act.msg} />}
      {filter !== "changes" && (needle || items.length === 200) && <p className="hint">Search filters the latest {items.length} loaded {items.length === 1 ? "request" : "requests"}.</p>}
      {items.length === 0 ? <EmptyState what={filter === "changes" ? "requests awaiting applicant changes" : "campaigns awaiting review"}
        hint={filter === "changes" ? "Requests awaiting an applicant update will appear here." : "The queue is clear. New boost requests will appear here."} /> : (
        <div className="split">
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="tbl stackm" aria-label="Boost approval queue">
              <thead><tr><th scope="col">Campaign</th><th scope="col">Owner</th><th scope="col">Type</th><th scope="col" className="r">Budget</th><th scope="col">Flags</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.code} className={"rowbtn" + (sel && sel.code === r.code ? " rowsel" : "")} tabIndex={0} onClick={() => select(r.code)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(r.code); } }} aria-label={"Review " + r.name}>
                    <td className="noprefix"><div className="tname">{r.name}</div><div className="tsub">{r.code} · {when(r.submitted_at)}</div></td>
                    <td data-l="Owner" style={{ fontWeight: 600 }}>{r.owner}</td>
                    <td data-l="Type" className="hidem">{r.type}</td>
                    <td data-l="Budget" className="r hidem" style={{ color: "var(--ink-2)", fontWeight: 600 }}>{r.budget}</td>
                    <td className="noprefix">{r.flags.length ? r.flags.map((f) => <span key={f} className={"chip " + (f === "Minors" ? "danger" : "claim")}>{f}</span>) : <span className="dim">None</span>}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={5} style={{ color: "var(--ink-3)", textAlign: "center", padding: 28 }}>Nothing in this filter.</td></tr>}
              </tbody>
            </table>
          </div>
          {sel ? (
            <div className="card"><div className="pad">
              <div className="row spread" style={{ flexWrap: "nowrap", alignItems: "baseline" }}><strong style={{ fontSize: 18 }}>{sel.name}</strong><span className="dim" style={{ fontSize: 13 }}>{sel.code}</span></div>
              <div style={{ margin: "14px 0 6px", border: "1px solid var(--line)", borderRadius: 16, padding: 12 }}>
                <div style={{ fontSize: 11, letterSpacing: 1, color: "var(--ink-2)", fontWeight: 700 }}>{typeof sel.creative?.kicker === "string" ? sel.creative.kicker : "SPONSORED"}</div>
                <div style={{ fontWeight: 700, fontSize: 15, margin: "3px 0" }}>{typeof sel.creative?.headline === "string" ? sel.creative.headline : sel.name}</div>
                {typeof sel.creative?.sub === "string" && sel.creative.sub && <div className="tsub">{sel.creative.sub}</div>}
                <Audience preferences={sel.creative?.prefs} />
              </div>
              {filter === "changes" ? <>
                <p className="auditline" style={{ marginTop: 14 }}>Changes requested{sel.decided_by ? ` · ${sel.decided_by}` : ""}{sel.decided_at ? ` · ${when(sel.decided_at)}` : ""}</p>
                <p className="hint"><b>Reviewer reason:</b> {sel.reason || "No reason was recorded."}</p>
                <p className="hint">Waiting for the applicant to resubmit. An updated request returns to Pending for review.</p>
              </> : <>
                {!canReview && <p className="hint">Your access to this queue is read only.</p>}
                <label className="fieldlbl" htmlFor="boost-reason">Reason (required to reject, ask for changes, or approve a flagged request)</label>
                <input id="boost-reason" className="input" value={reason} onChange={(e) => setDraft({ code: sel.code, reason: e.target.value })} disabled={!canReview || act.busy} maxLength={400} placeholder="e.g. Support or remove the claim." />
                <Msg m={actionCode === sel.code && act.msg?.tone === "bad" ? act.msg : null} />
                <div className="btnrow" style={{ marginTop: 16 }}>
                  <button className="btn primary" style={{ flex: "1 1 0" }} disabled={!canReview || act.busy} onClick={() => decide("approve")}>Approve</button>
                  <button className="btn" style={{ flex: "1.3 1 0" }} disabled={!canReview || act.busy} onClick={() => decide("request_changes")}>Ask for changes</button>
                  <button className="btn danger" style={{ flex: "1 1 0" }} disabled={!canReview || act.busy} onClick={() => decide("reject")}>Reject</button>
                </div>
                {typeof sel.decided_by === "string" && sel.decided_by && <p className="auditline" style={{ marginTop: 14 }}>{sel.status.replace("_", " ")} · {sel.decided_by} · {when(sel.decided_at)}{typeof sel.reason === "string" && sel.reason ? ` · "${sel.reason}"` : ""}</p>}
              </>}
            </div></div>
          ) : <EmptyState what="campaigns in this filter" hint="Pick another filter to continue reviewing." />}
        </div>
      )}
    </>
  );
}

function Audience({ preferences }) {
  if (!preferences) return null;
  const detail = preferences.mode === "auto" ? "Automatic"
    : Array.isArray(preferences.locations) && preferences.locations.every((location) => typeof location === "string")
      && [preferences.radius_km, preferences.age_min, preferences.age_max].every(Number.isFinite)
      ? [preferences.locations.join(", ") || "Nearby", `${preferences.radius_km} km`, `ages ${preferences.age_min}–${preferences.age_max}`].join(" · ")
      : "Unavailable";
  return <div className="tsub" style={{ marginTop: 6 }}>Audience: {detail}{Number.isSafeInteger(preferences.days) ? ` · ${preferences.days} days` : ""}</div>;
}
