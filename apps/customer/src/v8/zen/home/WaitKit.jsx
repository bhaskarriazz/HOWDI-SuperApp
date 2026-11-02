// Shared waiting-state kit (Zen V2): thinking, creating (progress ring), uploading rows, checking (indeterminate), button busy,
// inline save status. Every state carries words, never colour or motion alone, and stops animating when Reduce motion is on.
import { ZI } from "../ZenKit.jsx";
import "./home-more.css";

export const Spin = ({ w, lg }) => <span className={`zm-spin${w ? " w" : ""}${lg ? " lg" : ""}`} aria-hidden="true" />;
export const Dots = () => <span className="zm-dots" aria-hidden="true"><i /><i /><i /></span>;
export const Bar = ({ pct, ind, tone }) => (
  <div className={`zm-bar${ind ? " ind" : ""}${tone ? ` ${tone}` : ""}`} role="progressbar" aria-valuemin={ind ? undefined : 0} aria-valuemax={ind ? undefined : 100} aria-valuenow={ind ? undefined : pct} aria-label={ind ? "Working" : `${pct}%`}>
    <i style={ind ? undefined : { width: `${Math.max(0, Math.min(100, pct || 0))}%` }} />
  </div>
);

export function Ring({ pct = 0, size = 120 }) {
  const r = 50; const c = 2 * Math.PI * r; const p = Math.max(0, Math.min(100, pct));
  return (
    <svg className="zm-ring" width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={`${Math.round(p)} percent`}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--z-tile)" strokeWidth="10" />
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--z-cobalt)" strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p / 100)} transform="rotate(-90 60 60)" />
      <text x="60" y="67" textAnchor="middle" fontSize="22">{Math.round(p)}%</text>
    </svg>
  );
}

// "Thinking" card for an assistant reply that hasn't arrived yet.
export function Thinking({ label = "Thinking" }) {
  return (
    <div className="zk-card" role="status" aria-live="polite" style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}><Dots /><b style={{ fontSize: 15 }}>{label}</b></div>
      <div aria-hidden="true" style={{ display: "grid", gap: 8 }}><i className="zh-skel" style={{ height: 11, width: "92%", borderRadius: 8 }} /><i className="zh-skel" style={{ height: 11, width: "78%", borderRadius: 8 }} /><i className="zh-skel" style={{ height: 11, width: "55%", borderRadius: 8 }} /></div>
    </div>
  );
}

// Button that shows a spinner and the word for what it is doing while busy (never silently disabled).
export function BusyButton({ busy, busyLabel, kind = "pri", children, onClick, disabled, full = true }) {
  return (
    <button type="button" className={`zk-btn ${kind}${full ? " full" : ""}`} onClick={onClick} disabled={busy || disabled} aria-busy={busy || undefined}>
      {busy ? <><Spin w={kind === "pri"} /> {busyLabel || "Working"}</> : children}
    </button>
  );
}

// Inline save status: saving / saved / couldn't save + retry.
export function SaveState({ state, onRetry }) {
  if (state === "saving") return <span role="status" style={{ display: "inline-flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 700 }}><Spin /> Saving…</span>;
  if (state === "saved") return <span role="status" style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13, fontWeight: 700, color: "var(--z-cobalt)" }}><span style={{ width: 18, height: 18, display: "grid" }}>{ZI.check}</span> Saved</span>;
  if (state === "error") return <span role="alert" style={{ display: "inline-flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 700, color: "var(--z-red)" }}>Couldn't save <button type="button" className="zk-link" onClick={onRetry}>Retry</button></span>;
  return null;
}

// One file row in an upload list.
export function UploadRow({ name, size, pct = 0, state = "run", onRetry, onPause }) {
  const label = { run: `${pct}%`, pause: "Paused", fail: "Failed", wait: "Waiting for Wi-Fi", done: "Done" }[state];
  return (
    <div className="zm-up">
      <span className="th" aria-hidden="true">File</span>
      <div style={{ minWidth: 0 }}>
        <b>{name}</b>
        <small className={state === "fail" ? "err" : undefined}>{state === "fail" ? "Couldn't upload. Check your connection." : size}</small>
        <div style={{ marginTop: 8 }}><Bar pct={state === "fail" ? 35 : pct} tone={state === "fail" ? "warn" : state === "pause" || state === "wait" ? "soft" : undefined} /></div>
      </div>
      {state === "fail" ? <button type="button" className="zk-btn sec" style={{ minHeight: 40, padding: "0 14px" }} onClick={onRetry}>Retry</button>
        : state === "run" && onPause ? <button type="button" className="zk-link" onClick={onPause}>{label}</button>
        : <span className="zm-chip">{label}</span>}
    </div>
  );
}
