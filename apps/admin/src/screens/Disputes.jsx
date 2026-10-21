import React from "react";
import { useLive, PageHead, stateView, EmptyState, IconChevron, IconLock, href } from "../core.jsx";

// AJ01–AJ07: Queue → Record → Evidence → Authorized decision → Confirmation → Outcome → Audit.
// Data is the real shop disputes queue (finance.read). Held amounts, SLA, assignment and decisions have no live source:
// they are shown as unavailable, and the decision step stays disabled because moving money is switched off.
const STEPS = [["", "Queue"], ["record", "Record"], ["evidence", "Evidence"], ["decision", "Authorized decision"], ["confirmation", "Confirmation"], ["outcome", "Outcome"], ["audit", "Audit"]];
const caseCode = (id) => "DSP-" + String(id).padStart(6, "0");
const ago = (iso) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 60 ? m + "m ago" : m < 1440 ? Math.round(m / 60) + "h ago" : Math.round(m / 1440) + "d ago"; };
const stateChip = (s) => <span className={"chip " + (s === "OPEN" ? "soft" : "neutral")}>{String(s || "").replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase())}</span>;

function Stepper({ step, id }) {
  const idx = STEPS.findIndex(([k]) => k === step);
  return (
    <div className="stepper" role="navigation" aria-label="Dispute journey">
      {STEPS.map(([k, label], i) => (
        <React.Fragment key={label}>
          {i > 0 && <span className="ln" aria-hidden="true" />}
          <a className={"st" + (i === idx ? " cur" : i < idx ? " done" : "") + (i > 0 && !id ? " off" : "")} href={href(k ? "disputes/" + k : "disputes", id ? { id } : {})} aria-current={i === idx ? "step" : undefined}>
            <span className="n">{i < idx ? "✓" : i + 1}</span>{label}
          </a>
        </React.Fragment>
      ))}
    </div>
  );
}

export default function Disputes({ route, params, me }) {
  const step = route.startsWith("disputes/") ? route.slice("disputes/".length) : "";
  const st = useLive("/api/shop/v162d/admin/queues");
  const head = (kicker, title, right) => <PageHead kicker={kicker} title={title}>{right}</PageHead>;
  const sv = stateView(st, { what: "disputes", need: "finance.read" });
  const rows = st.kind === "ok" ? (st.data.disputes || []) : [];
  const cur = rows.find((r) => String(r.id) === String(params.id));
  const body = () => {
    if (sv) return <>{head("DISPUTES · SORTED BY AGE", "Disputes queue")}{sv}</>;
    if (!step) {
      return (
        <>
          {head("DISPUTES · NEWEST FIRST", "Disputes queue", <span className="hint">{rows.length} open case{rows.length === 1 ? "" : "s"}</span>)}
          <p className="hint" style={{ margin: "-6px 0 14px" }}>Phone numbers and addresses stay hidden in every case. Held amounts, SLA and assignment aren't tracked yet.</p>
          {rows.length === 0 ? <EmptyState what="open disputes" hint="No disputes in the queue." /> : (
            <div className="card" style={{ overflowX: "auto" }}>
              <table className="tbl" aria-label="Disputes queue">
                <thead><tr><th>Case</th><th>Claim</th><th>Parties</th><th>Held in HPay</th><th>SLA</th><th>Status</th><th>Assigned</th><th /></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.id} className="rowbtn" onClick={() => { window.location.hash = href("disputes/record", { id: r.id }).slice(1); }}>
                    <td><div className="tsub" style={{ fontWeight: 700, letterSpacing: ".6px" }}>SHOP</div><a className="tname" href={href("disputes/record", { id: r.id })}>{caseCode(r.id)}</a></td>
                    <td className="tname">{String(r.dispute_type || "").replace(/_/g, " ")}</td>
                    <td className="dim">Hidden</td><td className="dim">Unavailable</td><td className="dim">Not tracked</td>
                    <td>{stateChip(r.status)}</td><td className="dim">—</td><td><IconChevron width="16" height="16" /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      );
    }
    if (!cur) return <>{head("DISPUTES", "Case not found")}<EmptyState what="matching case" hint="This case is closed, doesn't exist, or you can't see it. Return to the queue." /></>;
    const code = caseCode(cur.id);
    if (step === "record") return (
      <>{head(code + " · RECORD", String(cur.dispute_type || "").replace(/_/g, " "), stateChip(cur.status))}
        <div className="card"><div className="pad">
          <div className="checkline plainw"><span>Order</span><span>#{cur.order_id}</span></div>
          <div className="checkline plainw"><span>Opened</span><span>{new Date(cur.created_at).toLocaleString()} · {ago(cur.created_at)}</span></div>
          <div className="checkline plainw"><span>Last updated</span><span>{new Date(cur.updated_at).toLocaleString()}</span></div>
          <div className="checkline plainw"><span>Parties</span><span className="dim">Hidden — contact details are never shown here</span></div>
          <div className="sectionlbl" style={{ marginTop: 18 }}>CUSTOMER'S ACCOUNT</div>
          <p style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{cur.description || "No description was provided."}</p>
          <div className="row" style={{ marginTop: 20 }}><a className="btn primary" href={href("disputes/evidence", { id: cur.id })} style={{ display: "inline-grid", placeItems: "center" }}>Review evidence</a></div>
        </div></div></>
    );
    if (step === "evidence") {
      const ev = Array.isArray(cur.evidence_json) ? cur.evidence_json : [];
      return (
        <>{head(code + " · EVIDENCE", "Evidence")}
          {ev.length === 0 ? <EmptyState what="evidence" hint="Nothing was attached to this case." /> : (
            <div className="card"><div className="pad">{ev.map((e, i) => (
              <div className="checkline plainw" key={i}><span>Item {i + 1}</span><span style={{ textAlign: "right", overflowWrap: "anywhere", maxWidth: "70%" }}>{typeof e === "string" ? e : (e && (e.name || e.type)) || "Attachment"}</span></div>
            ))}</div></div>
          )}
          <div className="row" style={{ marginTop: 16 }}><a className="btn primary" href={href("disputes/decision", { id: cur.id })} style={{ display: "inline-grid", placeItems: "center" }}>Continue to decision</a></div></>
      );
    }
    if (step === "decision") return (
      <>{head(code + " · AUTHORIZED DECISION", "Decide this case", <span className="chip hold">Money operations disabled</span>)}
        <div className="split">
          <div className="card"><div className="pad">
            <div className="sectionlbl">OUTCOME</div>
            {["Release the held amount to the seller", "Partial refund", "Full refund to the customer"].map((o) => (
              <div className="optrow" key={o} aria-disabled="true"><div><b>{o}</b><div className="hint">Unavailable — moving money is switched off</div></div></div>
            ))}
            <p className="hint">Held amounts aren't available to Admin yet, so no figure is shown.</p>
          </div></div>
          <div className="card"><div className="pad" data-testid="authorization">
            <div className="sectionlbl">AUTHORIZATION</div>
            <b>{me ? me.display_name : "You"}</b><div className="hint">{me ? String(me.role).replace("_", " ") + " · " + me.staff_code : ""}</div>
            <div className="notebox"><IconLock width="15" height="15" /><span>Money movement is disabled platform-wide. When it is enabled, one person proposes and a different person approves; neither can do it alone.</span></div>
            <button className="btn primary" style={{ width: "100%", marginTop: 16, height: 44 }} disabled aria-disabled="true">Submit for approval</button>
            <a className="btn" href={href("disputes/evidence", { id: cur.id })} style={{ display: "grid", placeItems: "center", marginTop: 10 }}>Back to evidence</a>
          </div></div>
        </div></>
    );
    if (step === "confirmation" || step === "outcome") return (
      <>{head(code + " · " + (step === "confirmation" ? "CONFIRMATION" : "OUTCOME"), step === "confirmation" ? "Confirmation" : "Outcome")}
        <div className="card stategrid" data-testid={"aj-" + step}><div>
          <span className="chip neutral">Nothing to show</span>
          <div className="statetitle">No decision has been submitted</div>
          <div className="statebody">{step === "confirmation" ? "Confirmation appears after a second person approves a decision." : "The outcome appears once a decision is confirmed."} Decisions that move money are disabled, so nothing is pending for this case.</div>
        </div></div></>
    );
    if (step === "audit") return (
      <>{head(code + " · AUDIT", "Audit trail")}
        <div className="card"><div className="pad">
          <ol className="tl" aria-label="Case timeline">
            <li><b>Dispute opened</b><span>{new Date(cur.created_at).toLocaleString()}</span></li>
            {String(cur.updated_at) !== String(cur.created_at) && <li><b>Case updated · {String(cur.status).toLowerCase()}</b><span>{new Date(cur.updated_at).toLocaleString()}</span></li>}
            <li className="live"><b>You viewed this case</b><span>{me ? me.display_name + " · " + me.staff_code : ""}</span></li>
          </ol>
          <p className="hint">No admin decisions have been recorded for this case. Your name, role, reason and time are written for every future decision.</p>
        </div></div></>
    );
    return <EmptyState what="screen" />;
  };
  return (
    <>
      <div className="stepwrap"><Stepper step={step} id={cur ? cur.id : null} /></div>
      {body()}
    </>
  );
}
