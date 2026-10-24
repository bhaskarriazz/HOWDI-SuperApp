import React, { useCallback, useEffect, useState } from "react";
import { call } from "./live.js";

/* ---------- hash routing: #/route?param=value ---------- */
export function parseHash() {
  const h = window.location.hash.replace(/^#\/?/, "");
  const [path, qs] = h.split("?");
  return { path: path || "", params: Object.fromEntries(new URLSearchParams(qs || "")) };
}
export function useRoute() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => { const on = () => setRoute(parseHash()); window.addEventListener("hashchange", on); return () => window.removeEventListener("hashchange", on); }, []);
  return route;
}
export function href(path, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return "#/" + path + (qs ? "?" + qs : "");
}

/* ---------- live data hook: real API only ---------- */
export function useLive(path) {
  const [st, setSt] = useState({ kind: "loading", data: null });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true; if (!path) return undefined;
    setSt({ kind: "loading", data: null });
    call(path).then((r) => live && setSt(r.ok ? { kind: "ok", data: r.data } : { kind: r.kind, code: r.code, message: r.message, status: r.status }));
    return () => { live = false; };
  }, [path, n]);
  return { ...st, reload: useCallback(() => setN((x) => x + 1), []) };
}

/* ---------- states ---------- */
export function Loading({ what }) {
  return (
    <div className="card stategrid" role="status" aria-live="polite">
      <div><div className="spinner" style={{ margin: "0 auto" }} aria-hidden="true" /><div className="statetitle">Loading {what}…</div></div>
    </div>
  );
}
export function Denied({ need, why }) {
  return (
    <div className="card stategrid" role="alert" data-testid="denied">
      <div>
        <span className="chip danger">Access denied</span>
        <div className="statetitle">You don't have access to this</div>
        <div className="statebody">
          {why || (Array.isArray(need) ? <>This needs one of these permissions at platform level: {need.map((n, i) => <React.Fragment key={n}>{i ? " or " : ""}<code>{n}</code></React.Fragment>)}.</> : <>This needs the <code>{need}</code> permission at platform level.</>)} Ask a HOWDI founder to review your access. Every denied attempt is logged.
        </div>
      </div>
    </div>
  );
}
export function MoneyDisabled({ what }) {
  return (
    <div className="card stategrid" role="alert" data-testid="money-disabled">
      <div>
        <span className="chip hold">Money operations disabled</span>
        <div className="statetitle">{what || "This action"} is switched off</div>
        <div className="statebody">Moving, refunding or releasing money is disabled platform-wide. Nothing was changed.</div>
      </div>
    </div>
  );
}
export function Unavailable({ what, detail }) {
  return (
    <div className="card stategrid" role="status" data-testid="unavailable">
      <div>
        <span className="chip neutral">Unavailable</span>
        <div className="statetitle">{what} isn't available right now</div>
        <div className="statebody">{detail || "The service behind this screen could not be reached. Nothing is shown rather than guessing."}</div>
      </div>
    </div>
  );
}
export function NotBuilt({ what }) {
  return (
    <div className="card stategrid" role="status" data-testid="not-connected">
      <div>
        <span className="chip neutral">Not connected</span>
        <div className="statetitle">No Admin service exists for {what} yet</div>
        <div className="statebody">This screen will show real data once its Admin API is built and permissioned. Until then it deliberately shows nothing instead of sample data.</div>
      </div>
    </div>
  );
}
export function ErrorState({ what, message }) {
  return (
    <div className="card stategrid" role="alert">
      <div><span className="chip danger">Error</span><div className="statetitle">Couldn't load {what}</div><div className="statebody">{message || "Something went wrong. Try again."}</div></div>
    </div>
  );
}
export function EmptyState({ what, hint }) {
  return (
    <div className="card stategrid">
      <div><span className="chip neutral">Empty</span><div className="statetitle">No {what} right now</div><div className="statebody">{hint || "The queue is clear. New items will appear here."}</div></div>
    </div>
  );
}
// Maps a non-ok live state to its screen. Returns null when data is ready (kind === "ok").
export function stateView(st, { what, need }) {
  switch (st.kind) {
    case "ok": return null;
    case "loading": return <Loading what={what} />;
    case "denied": return <Denied need={need} />;
    case "money": return <MoneyDisabled what={what} />;
    case "unavailable": return <Unavailable what={what} />;
    default: return <ErrorState what={what} message={st.message} />;
  }
}

export function PageHead({ kicker, title, children }) {
  return (
    <div className="pagehead">
      <div><div className="kicker">{kicker}</div><h1 className="page" style={{ marginTop: 2 }}>{title}</h1></div>
      {children}
    </div>
  );
}
const ic = (d) => (props) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{d}</svg>
);
export const IconSearch = ic(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>);
export const IconLock = ic(<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>);
export const IconChevron = ic(<path d="M9 6l6 6-6 6" />);
export const IconCheck = ic(<path d="M5 12l5 5 9-10" />);

/* ---------- write actions: real API, typed result, never simulated ---------- */
export function useAct(reload) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // {tone:'ok'|'bad', text}
  const run = useCallback(async (path, opts, okText) => {
    setBusy(true); setMsg(null);
    const r = await call(path, opts);
    setBusy(false);
    if (r.ok) { setMsg({ tone: "ok", text: okText || "Done." }); reload && reload(); return r; }
    const text = r.kind === "money" ? "Money operations are disabled. Nothing was changed." : r.kind === "denied" ? "You don't have permission for this. It has been logged." : r.message || "That didn't go through.";
    setMsg({ tone: "bad", text }); return r;
  }, [reload]);
  return { run, busy, msg, clear: () => setMsg(null) };
}
export function Msg({ m }) {
  if (!m) return null;
  return <p role={m.tone === "bad" ? "alert" : "status"} data-testid={m.tone === "bad" ? "act-error" : "act-ok"} style={{ color: m.tone === "bad" ? "var(--danger)" : "var(--ink-2)", fontSize: 12.5, margin: "8px 0 0" }}>{m.text}</p>;
}
export const when = (t) => (t ? new Date(t).toLocaleString() : "—");
