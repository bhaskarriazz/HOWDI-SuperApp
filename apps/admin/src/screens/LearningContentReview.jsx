import React, { useCallback, useEffect, useRef, useState } from "react";
import { call, adminSessionBoundary, holds } from "../live.js";
import { EmptyState, PageHead, stateView } from "../core.jsx";

const decisions = ["APPROVED", "CHANGES_REQUIRED", "REJECTED"];
const display = (value) => String(value || "Unknown").replace(/_/g, " ");

export default function LearningContentReview({ grants }) {
  const canReview = holds(grants, "learn.manage");
  const [state, setState] = useState({ kind: "loading", items: [] });
  const [selected, setSelected] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const boundary = adminSessionBoundary();
    if (boundary == null) return;
    const id = ++request.current;
    setState({ kind: "loading", items: [] });
    const result = await call("/api/admin/learn-earn/ai-studio/review-queue");
    if (id !== request.current || boundary !== adminSessionBoundary()) return;
    if (!result.ok || !Array.isArray(result.data?.items)) {
      setState({ kind: result.ok ? "error" : result.kind, message: result.ok ? "The review queue response was invalid." : result.message, items: [] });
      return;
    }
    setState({ kind: "ok", items: result.data.items });
    setSelected((current) => result.data.items.some((item) => item.asset_ref === current) ? current : result.data.items[0]?.asset_ref || "");
  }, []);

  useEffect(() => { load(); return () => { request.current++; }; }, [load]);

  const submit = async (decision) => {
    const item = state.items.find((row) => row.asset_ref === selected);
    if (!item || !canReview || busy || !adminSessionBoundary()) return;
    if (["CHANGES_REQUIRED", "REJECTED"].includes(decision) && !feedback.trim()) {
      setMessage({ bad: true, text: "Add review feedback before returning or rejecting content." });
      return;
    }
    const boundary = adminSessionBoundary();
    setBusy(true); setMessage(null);
    const result = await call(`/api/admin/learn-earn/ai-studio/assets/${encodeURIComponent(item.asset_ref)}/review`, {
      method: "POST", body: { decision, feedback: feedback.trim() },
    });
    if (boundary !== adminSessionBoundary()) return;
    setBusy(false);
    if (result.ok) {
      setFeedback(""); setMessage({ text: "Review decision recorded. Course Studio activation remains a separate step." });
      await load();
    } else setMessage({ bad: true, text: result.message || "The review decision was not confirmed." });
  };

  const blocked = stateView(state, { what: "pending Learn content", need: "learn.read" });
  const selectedItem = state.items.find((row) => row.asset_ref === selected);
  return <>
    <PageHead kicker="ADMIN · LEARN" title="Learning content review">
      <button className="btn" type="button" onClick={load} disabled={busy}>Refresh</button>
    </PageHead>
    <div className="card" data-testid="learning-content-review-read-only-until-authorized" style={{ marginBottom: 14 }}><div className="pad">
      <b>Human review · no automatic publishing</b>
      <p className="hint" style={{ marginBottom: 0 }}>Approval records a review decision only. Content is not activated in Course Studio or published to learners by this screen.</p>
    </div></div>
    {message && <p className={message.bad ? "chip danger" : "chip ok"} role={message.bad ? "alert" : "status"}>{message.text}</p>}
    {blocked || (!state.items.length && state.kind === "ok" ? <EmptyState what="content awaiting human review" /> : state.kind === "ok" ? <div className="split roles">
      <div className="card caselist" role="listbox" aria-label="Pending Learn content">
        {state.items.map((item) => <button key={item.asset_ref} className={"casecard" + (item.asset_ref === selected ? " sel" : "")} aria-selected={item.asset_ref === selected} onClick={() => { setSelected(item.asset_ref); setFeedback(""); setMessage(null); }}>
          <span className="ct" style={{ display: "block" }}>{item.title}</span>
          <span className="cp" style={{ display: "block" }}>{display(item.asset_type)} · v{item.current_version}</span>
        </button>)}
      </div>
      {selectedItem ? <article className="card"><div className="pad">
        <h2>{selectedItem.title}</h2>
        <p className="hint">{display(selectedItem.asset_type)} · {selectedItem.language} · {selectedItem.course_title || "No course linked"} · Submitted by {selectedItem.teacher_display_name}</p>
        <div className="card" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 420, overflow: "auto", padding: 16 }} aria-label="Submitted lesson content">{selectedItem.content_text || "No content supplied."}</div>
        <p className="hint">{display(selectedItem.generation_mode)} · submitted {selectedItem.updated_at ? new Date(selectedItem.updated_at).toLocaleString() : "date unavailable"}</p>
        {canReview ? <>
          <label className="fieldlbl" htmlFor="learn-review-feedback">Review feedback</label>
          <textarea id="learn-review-feedback" className="input" rows={3} maxLength={5000} value={feedback} disabled={busy} onChange={(event) => setFeedback(event.target.value)} />
          <div className="row" style={{ flexWrap: "wrap", marginTop: 14 }}>
            {decisions.map((decision) => <button key={decision} className={decision === "APPROVED" ? "btn primary" : decision === "REJECTED" ? "btn danger" : "btn"} disabled={busy} onClick={() => submit(decision)}>{display(decision)}</button>)}
          </div>
          <p className="auditline">Reviewer identity and decision are recorded by the server. Approval does not activate learner visibility.</p>
        </> : <p className="hint">Your staff account can read this queue but does not hold <code>learn.manage</code>.</p>}
      </div></article> : null}
    </div> : null)}
  </>;
}
