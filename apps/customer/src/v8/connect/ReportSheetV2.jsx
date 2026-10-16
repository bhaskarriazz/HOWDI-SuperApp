// HOWDI Connect — Zen v2 C18 Report sheet (project/C18-Connect-Report.png, founder-approved), shared by every report entry point.
// Radios Spam · Harassment · Hate · Nudity · Scam · Child safety (Urgent review chip) · Something else; "Also block @x";
// "Hide their posts"; Send report; "Reports are private. HOWDI reviews within 24 hours."
// Real: onSend({reason}) files the report on the caller's route; "Also block" calls onBlock() (POST …/profile/username/:h/block) after a
// successful report. "Hide their posts" is shown disabled — no hide route exists (CODEX-API-CONTRACT §G11 C18-HD1).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import "./report-v2.css";

export const REPORT_REASONS = [["spam", "Spam"], ["harassment", "Harassment"], ["hate", "Hate"], ["sexual", "Nudity"], ["scam", "Scam"], ["child_safety", "Child safety"], ["other", "Something else"]];

export default function ReportSheetV2({ noun = "post", handle = "", who = "", verifyHandle, onSend, onBlock, onClose, onDone }) {
  const [reason, setReason] = useState(""); const [block, setBlock] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [handleOk, setHandleOk] = useState(!verifyHandle);
  useEffect(() => { if (!handle || !verifyHandle) return undefined; let live = true; Promise.resolve(verifyHandle(handle)).then((ok) => live && setHandleOk(Boolean(ok))).catch(() => live && setHandleOk(false)); return () => { live = false; }; }, [handle, verifyHandle]);
  const canBlock = Boolean(handle && onBlock && handleOk);
  const send = async () => {
    if (!reason) return setErr("Choose what's wrong first."); setBusy(true); setErr("");
    try { await onSend({ reason }); let blockedOk = false; if (block && canBlock) { try { await onBlock(); blockedOk = true; } catch { /* report is filed; blocking is reported below */ } } onDone?.({ reason, blocked: blockedOk, blockRequested: block }); }
    catch (e) { setErr(e.message || "Couldn't send the report. Try again."); } finally { setBusy(false); }
  };
  return createPortal(
    <div className="rp2-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <section className="rp2" role="dialog" aria-modal="true" aria-label={`Report ${noun}`}>
        <i className="rp2-grab" />
        <div className="rp2-h"><div><h2>Report {noun}</h2><p>What's wrong with this {noun}?</p></div>
          <button className="rp2-x" aria-label="Close" onClick={onClose}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>
        <div className="rp2-list" role="radiogroup" aria-label="Reason">
          {REPORT_REASONS.map(([k, l]) => <label key={k} className={reason === k ? "on" : ""}><input type="radio" name="rp2" checked={reason === k} onChange={() => { setReason(k); setErr(""); }} /><span className="rp2-dot" /><b>{l}</b>{k === "child_safety" && <em>Urgent review</em>}</label>)}
        </div>
        <div className="rp2-opts">
          {canBlock && <label><input type="checkbox" checked={block} onChange={(e) => setBlock(e.target.checked)} /><span className="rp2-cb" />Also block {who || `@${handle}`}</label>}
          <label className="off" title="Not available yet"><input type="checkbox" disabled /><span className="rp2-cb" />Hide their posts<small>Not available yet</small></label>
        </div>
        {err && <p className="rp2-err" role="alert">{err}</p>}
        <button className="rp2-cta" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send report"}</button>
        <p className="rp2-foot">Reports are private. HOWDI reviews within 24 hours.</p>
      </section>
    </div>, document.body);
}
