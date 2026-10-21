import React, { useState } from "react";
import { useLive, PageHead, stateView, EmptyState, useAct, Msg, when } from "../core.jsx";

export default function BoostApprovals() {
  const st = useLive("/api/admin/boosts");
  const act = useAct(st.reload);
  const [filter, setFilter] = useState("pending");
  const [selId, setSelId] = useState(null);
  const [reason, setReason] = useState("");
  const head = <PageHead kicker="BOOST · REVIEW QUEUE" title="Boost approvals" />;
  const sv = stateView(st, { what: "the approvals queue", need: "boost.read" });
  if (sv) return <>{head}{sv}</>;
  const { items, counts } = st.data;
  const rows = items.filter((q) => filter === "flagged" ? q.flags.length > 0 && q.status === "pending" : filter === "changes" ? q.status === "changes_requested" : q.status === "pending");
  const sel = rows.find((r) => r.code === selId) || rows[0];
  const filters = [["pending", "Pending", counts.pending], ["flagged", "Flagged", counts.flagged], ["changes", "Changes asked", counts.changes]];
  const decide = async (decision) => {
    const r = await act.run(`/api/admin/boosts/${sel.code}/decide`, { method: "POST", body: { decision, reason } }, "Decision recorded.");
    if (r.ok) { setReason(""); setSelId(null); }
  };
  return (
    <>
      <PageHead kicker="BOOST · REVIEW QUEUE" title="Boost approvals">
        <div className="row" role="group" aria-label="Queue filters" style={{ gap: 8 }}>
          {filters.map(([k, l, n]) => <button key={k} className={"pill" + (filter === k ? " active" : "")} aria-pressed={filter === k} onClick={() => { setFilter(k); setSelId(null); act.clear(); }}>{l}{n > 0 ? " · " + n : ""}</button>)}
        </div>
      </PageHead>
      {items.length === 0 ? <EmptyState what="campaigns awaiting review" hint="The queue is clear. New boost requests will appear here." /> : (
        <div className="split">
          <div className="card" style={{ overflow: "hidden" }}>
            <table className="tbl stackm" aria-label="Boost approval queue">
              <thead><tr><th scope="col">Campaign</th><th scope="col">Owner</th><th scope="col">Type</th><th scope="col" className="r">Budget</th><th scope="col">Flags</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.code} className={"rowbtn" + (sel && sel.code === r.code ? " rowsel" : "")} tabIndex={0} onClick={() => { setSelId(r.code); act.clear(); }}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelId(r.code); } }} aria-label={"Review " + r.name}>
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
                <div style={{ fontSize: 11, letterSpacing: 1, color: "var(--ink-2)", fontWeight: 700 }}>{(sel.creative && sel.creative.kicker) || "SPONSORED"}</div>
                <div style={{ fontWeight: 700, fontSize: 15, margin: "3px 0" }}>{(sel.creative && sel.creative.headline) || sel.name}</div>
                {sel.creative && sel.creative.sub && <div className="tsub">{sel.creative.sub}</div>}
                {sel.creative && sel.creative.prefs && <div className="tsub" style={{ marginTop: 6 }}>Audience: {sel.creative.prefs.mode === "auto" ? "Automatic" : [sel.creative.prefs.locations.join(", ") || "Nearby", `${sel.creative.prefs.radius_km} km`, `ages ${sel.creative.prefs.age_min}–${sel.creative.prefs.age_max}`].join(" · ")}{sel.creative.prefs.days ? ` · ${sel.creative.prefs.days} days` : ""}</div>}
              </div>
              <label className="fieldlbl" htmlFor="boost-reason">Reason (required to reject, ask for changes, or approve a flagged request)</label>
              <input id="boost-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Support or remove the claim." />
              <Msg m={act.msg} />
              <div className="btnrow nw" style={{ marginTop: 16 }}>
                <button className="btn primary" style={{ flex: "1 1 0" }} disabled={act.busy || sel.status !== "pending"} onClick={() => decide("approve")}>Approve</button>
                <button className="btn" style={{ flex: "1.3 1 0" }} disabled={act.busy || sel.status !== "pending"} onClick={() => decide("request_changes")}>Ask for changes</button>
                <button className="btn danger" style={{ flex: "1 1 0" }} disabled={act.busy || sel.status !== "pending"} onClick={() => decide("reject")}>Reject</button>
              </div>
              {sel.decided_by && <p className="auditline" style={{ marginTop: 14 }}>{sel.status.replace("_", " ")} · {sel.decided_by} · {when(sel.decided_at)}{sel.reason ? ` · "${sel.reason}"` : ""}</p>}
            </div></div>
          ) : <EmptyState what="campaigns in this filter" hint="Pick another filter to continue reviewing." />}
        </div>
      )}
    </>
  );
}
