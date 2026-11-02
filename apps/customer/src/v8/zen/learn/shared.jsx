// Shared helpers for the Learn + Campus Zen screens.
import { useEffect, useRef, useState } from "react";
import { ZPage, ZCard, ZBtn, ZNote, ZI } from "../ZenKit.jsx";
import "./zen-learn.css";
import { TIMING, messageFor, showRetry, getConnection, subscribeConnection } from "../../lifecycle/index.js";
import { keyForError, writeMessage } from "../../lifecycle/errors.js";

// Screen frame: ZPage + data-testid wrapper + module scope class.
export const S = ({ id, wide, className = "", ...p }) => <div data-testid={id}><ZPage {...p} className={`zl${wide ? " zl-wide" : ""} ${className}`} /></div>;

// keyForError / writeMessage live in lifecycle/errors.js (pure, unit-tested); re-exported for the Learn screens.
export { keyForError, writeMessage };

export function useLoad(fn, deps) {
  const [st, setSt] = useState({ loading: true, data: null, err: "", status: 0, key: null }); const [n, setN] = useState(0);
  const stRef = useRef(st); stRef.current = st;
  useEffect(() => { let live = true; let timer = null; setSt((s) => ({ ...s, loading: true, err: "", key: null }));
    // 8 s read timeout: say so (and offer a safe retry). A late answer is still accepted if it arrives.
    timer = setTimeout(() => { if (!live) return; live = false; /* deadline passed: a late answer is ignored, the person decides to retry */ setSt((s) => ({ loading: false, data: s.data, err: messageFor("timeout").text, status: 0, key: "timeout" })); }, TIMING.readTimeoutMs);
    Promise.resolve().then(fn).then((d) => { clearTimeout(timer); live && setSt({ loading: false, data: d, err: "", status: 0, key: null }); })
      .catch((e) => { clearTimeout(timer); live && setSt({ loading: false, data: null, err: e?.message || "Something went wrong", status: e?.status || 0, key: keyForError(e) || "serverError" }); });
    return () => { live = false; clearTimeout(timer); }; }, [...deps, n]); // eslint-disable-line
  // Back online after a failed READ: try once more, quietly. (useLoad is for GETs only; writes are never replayed.)
  useEffect(() => {
    let was = getConnection().online;
    return subscribeConnection((c) => { const back = !was && c.online; was = c.online; if (back && stRef.current.err) setN((x) => x + 1); });
  }, []);
  return { ...st, reload: () => setN((x) => x + 1) };
}
// Nothing for the first 300 ms (fast screens never flicker), then a calm skeleton, then one "taking longer" line at 2 s.
export function Loading({ rows = 2 }) {
  const [stage, setStage] = useState("idle");
  useEffect(() => { const a = setTimeout(() => setStage("loading"), TIMING.showAfterMs); const b = setTimeout(() => setStage("slow"), TIMING.slowAfterMs); return () => { clearTimeout(a); clearTimeout(b); }; }, []);
  if (stage === "idle") return <div aria-busy="true" data-lc-state="idle" />;
  return <>{Array.from({ length: rows }, (_, i) => <div key={i} className="zl-skel" aria-busy="true" />)}{stage === "slow" ? <p className="zl-slow" role="status" data-lc-state="slow">{messageFor("slow").text}</p> : null}</>;
}
export const Empty = ({ icon, title, text, action, onAction }) => <ZCard className="zl-empty">{icon}<b>{title}</b>{text && <p>{text}</p>}{action && <ZBtn kind="sec" full={false} onClick={onAction}>{action}</ZBtn>}</ZCard>;
export const ErrBox = ({ r, msg, onRetry }) => {
  const key = (r && r.key) || "serverError"; const m = messageFor(key);
  // Honest, human line from the shared catalog; the server's own wording is kept only for "you can fix this" cases (invalid).
  const text = key === "invalid" && (r?.err || msg) ? (r?.err || msg) : m.text;
  return <div data-lc-state={key}><ZNote kind="err" icon={ZI.alert}>{text}</ZNote>{onRetry && showRetry(m.retry, "GET") && <ZBtn kind="sec" icon={ZI.refresh} onClick={onRetry}>Try again</ZBtn>}</div>;
};
export const SignIn = ({ ctx }) => <Empty icon={ZI.lock} title="Sign in to continue" text="Your courses, progress and certificates are saved to your HOWDI account." action="Sign in" onAction={() => ctx.requireLogin?.()} />;
export const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }) : "");
export const who = (c) => (c?.by_howdi ? "HOWDI Learn" : c?.teacher?.public_username ? `@${c.teacher.public_username}` : "a HOWDI teacher");
export const NOT_LIVE = "Preview — not connected yet";
// Params guard: screens that need a param show a calm empty state if opened without one.
export const Missing = ({ id, back, what }) => <S id={id} title={what} onBack={back}><Empty icon={ZI.info} title="Nothing selected" text="Open this from the list to see it here." action="Go back" onAction={back} /></S>;

// Root-styled screens reached from the hub get a quiet way back.
export const BackLink = ({ back, depth }) => (depth > 1 ? <button type="button" className="zk-link" style={{ alignSelf: "flex-start" }} onClick={back}>‹ Back to Campus & school</button> : null);
