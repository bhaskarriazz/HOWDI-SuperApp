// MOVE — shared state, data loading and small pieces for the Zen V2 Move screens (M01–M12).
// Real API (same endpoints as v8/works/Rides.jsx): GET /api/v8/rides/config, GET /api/v8/rides, POST /quote, POST /bookings,
// POST /:code/{consent,cancel,start,complete,cash,rating}, PUT /application, POST /applications/:code/{document,submit,availability}.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ZPage, ZI, ZMap, ZCard, ZBtn, ZNote, money } from "../ZenKit.jsx";
import { createSessionBoundary } from "../../move/movePlaces.mjs";
import "../zen-kit.css";
import "./zen-move.css";

export const BASE = "/api/v8/rides";
export const rup = (paise) => money((Number(paise) || 0) / 100);
export const shortPlace = (s = "", n = 26) => { const t = String(s).split(",")[0].trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
export const PREVIEW_MSG = "Preview — not connected yet";
export const SAFETY_MSG = "Preview — SOS isn't connected yet. In danger call 112.";

const MoveCtx = createContext(null);
export const useMove = () => useContext(MoveCtx);

const INITIAL_DRAFT = { pickup: "", destination: "", vehicle: "Auto", payment: "hpay_test" };
const EMPTY_SNAPSHOT = { sessionKey: null, config: null, data: null, status: "loading", error: "", stale: false };
function SessionScope({ children }) { return children; }

export function MoveProvider({ ctx, children }) {
  const cref = useRef(ctx); cref.current = ctx;
  const headersRef = useRef(ctx.headers); headersRef.current = ctx.headers;
  const sessionBoundary = useMemo(() => createSessionBoundary(() => (headersRef.current ? headersRef.current() : {})), []);
  const sessionKey = ctx.user ? sessionBoundary() : null;
  const sessionKeyRef = useRef(sessionKey); sessionKeyRef.current = sessionKey;
  const [storageVersion, setStorageVersion] = useState(0);
  const [snapshot, setSnapshot] = useState(EMPTY_SNAPSHOT);
  const [draftState, setDraftState] = useState({ sessionKey: null, value: INITIAL_DRAFT });
  const requestId = useRef(0);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    const onStorage = (event) => {
      if (event.key && event.key !== "howdiSessionToken" && event.key !== "howdiUser") return;
      if (sessionBoundary() !== sessionKeyRef.current) setStorageVersion((n) => n + 1);
    };
    if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
    return () => { if (typeof window !== "undefined") window.removeEventListener("storage", onStorage); };
  }, [sessionBoundary]);

  const refresh = useCallback(async (quiet = false) => {
    const owner = sessionKey;
    if (owner !== sessionKeyRef.current) return;
    if (!cref.current.user) {
      if (alive.current) setSnapshot({ ...EMPTY_SNAPSHOT, status: "guest" });
      return;
    }
    if (!owner) {
      if (alive.current) setSnapshot({ ...EMPTY_SNAPSHOT, status: "error", error: "Sign in again to use Move." });
      return;
    }
    const id = ++requestId.current;
    if (!quiet) setSnapshot((s) => {
      const current = s.sessionKey === owner ? s : EMPTY_SNAPSHOT;
      return { ...current, sessionKey: owner, status: current.status === "ok" ? "ok" : "loading" };
    });
    try {
      const [c, d] = await Promise.all([cref.current.api(`${BASE}/config`), cref.current.api(BASE)]);
      if (!alive.current || id !== requestId.current || owner !== sessionKeyRef.current) return;
      setSnapshot({ sessionKey: owner, config: c, data: d, status: "ok", error: "", stale: false });
    } catch (e) {
      if (!alive.current || id !== requestId.current || owner !== sessionKeyRef.current) return;
      setSnapshot((s) => {
        const current = s.sessionKey === owner ? s : EMPTY_SNAPSHOT;
        return { ...current, sessionKey: owner, error: e?.message || "Could not load Move.", stale: true, status: current.status === "ok" ? "ok" : "error" };
      });
    }
  }, [sessionKey]);
  useEffect(() => { refresh(); }, [refresh, sessionKey, Boolean(ctx.user)]);

  // act(): one server action, never throws. Resolves {ok,json} or {ok:false,error}.
  const act = useCallback(async (path, body, method = "POST") => {
    const owner = sessionKey;
    if (!owner || owner !== sessionKeyRef.current || !cref.current.user) return { ok: false, error: "Sign in again to use Move." };
    try {
      const json = await cref.current.api(`${BASE}${path}`, { method, body: body ?? {} });
      if (owner !== sessionKeyRef.current) return { ok: false, error: "Session changed. Please retry." };
      return { ok: true, json };
    }
    catch (e) {
      if (owner !== sessionKeyRef.current) return { ok: false, error: "Session changed. Please retry." };
      return { ok: false, error: e?.message || "Request failed. Please retry.", status: e?.status };
    }
  }, [sessionKey]);

  const current = snapshot.sessionKey === sessionKey ? snapshot : { ...EMPTY_SNAPSHOT, sessionKey, status: ctx.user ? "loading" : "guest" };
  const draft = draftState.sessionKey === sessionKey ? draftState.value : INITIAL_DRAFT;
  const setDraft = useCallback((patch) => {
    const owner = sessionKey;
    if (!owner || owner !== sessionKeyRef.current) return;
    setDraftState((s) => {
      const value = s.sessionKey === owner ? s.value : INITIAL_DRAFT;
      return { sessionKey: owner, value: { ...value, ...patch } };
    });
  }, [sessionKey]);
  const value = useMemo(() => ({ ctx, config: current.config, data: current.data, status: current.status, error: current.error, stale: current.stale, refresh, act, draft, setDraft }), [ctx, current, refresh, act, draft, setDraft, storageVersion]);
  const scopeKey = sessionKey || (ctx.user ? "signed-in-without-session" : "guest");
  return <MoveCtx.Provider value={value}><SessionScope key={scopeKey}>{children}</SessionScope></MoveCtx.Provider>;
}

export function usePoll(ms = 8000) {
  const { refresh } = useMove();
  useEffect(() => { const t = setInterval(() => { if (typeof navigator === "undefined" || navigator.onLine) refresh(true); }, ms); return () => clearInterval(t); }, [refresh, ms]);
}
export function useTick(ms = 1000) { const [n, setN] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]); return n; }

const ROUTE = { requested: "M03", accepted: "M03", in_trip: "M04", completed: "M05", cancelled: "M06", expired: "M06" };
// Pick the ride a screen is about: params.code, else the newest ride matching `pred` (customer or driver side).
export function useRide(params, side, pred, allowed, here, replace) {
  const { data } = useMove();
  const rides = (data?.rides || []).filter((r) => r.side === side);
  const ride = (params?.code && rides.find((r) => r.code === params.code)) || (!params?.code ? rides.find(pred) : null) || null;
  const state = ride?.state;
  useEffect(() => {
    if (!ride || allowed.includes(state)) return;
    const target = side === "customer" ? ROUTE[state] : null;
    if (target && target !== here) replace(target, { code: ride.code });
  }, [ride?.code, state]); // eslint-disable-line react-hooks/exhaustive-deps
  return ride;
}

// Screen frame: ZPage + testid body + guest / loading / error handling. `children` is a render function (runs only once data exists).
export function Screen({ id, title, kicker, sub, onBack, rootBack, right, bare, dark, needsData = true, children }) {
  const mv = useMove(); const { ctx, data, status, error, stale, refresh } = mv;
  let body;
  if (!ctx.user) body = <ZCard className="zmv-empty"><span className="zk-ric tile">{ZI.lock}</span><h2>Sign in to use Move</h2><p>Rides, deliveries and the driver desk use your HOWDI account.</p><ZBtn full={false} onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></ZCard>;
  else if (needsData && !data) body = status === "error"
    ? <><ZNote kind="err">{error || "Could not load Move."}</ZNote><ZBtn kind="sec" onClick={() => refresh()}>Retry</ZBtn></>
    : <ZCard aria-busy="true"><div className="zmv-skel" /></ZCard>;
  else body = <>{stale && data && <ZNote kind="err">Ride status could not be refreshed — showing the last confirmed state. <button type="button" className="zk-link" onClick={() => refresh()}>Retry</button></ZNote>}{children()}</>;
  return <ZPage title={title} kicker={kicker} sub={sub} onBack={onBack} rootBack={rootBack} right={right} bare={bare} dark={dark} className="zmv"><div data-testid={id} className="zmv-body">{body}</div></ZPage>;
}

// Stylised route map. from/to are the real place texts; no tiles, no geocoding, no live position.
// A11Y (axe nested-interactive): ZMap puts role="img" on the container, so a button inside it is a focusable child of an image. MoveMap
// keeps the picture (role="img") separate from the controls drawn over it. Same look: the SVG sits in .zmv-mapimg, children are siblings.
export const MoveMap = ({ children, className, label = "Map preview" }) => <div className={`zk-map${className ? " " + className : ""}`}><div className="zmv-mapimg" role="img" aria-label={label}><svg viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60h400M0 130h400M80 0v220M200 0v220M310 0v220" /></svg></div>{children}</div>;
// A11Y (axe aria-progressbar-name): ZProgress has no name and cannot take one; this keeps its markup and adds label + range.
export const MoveProgress = ({ pct = 0, label }) => <div className="zk-prog" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
export function RouteMap({ from, to, dotted, tall, pill, pillPos = "tr", children }) {
  return <ZMap className={`zmv-route${tall ? " tall" : ""}`} label={`Route from ${from || "pickup"} to ${to || "drop"}`}>
    <svg className="zmv-line" viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true"><polyline className={dotted ? "dot" : ""} points="80,150 80,108 312,108 312,66" /></svg>
    <i className="zmv-dot" style={{ left: "20%", top: "68%" }} />
    <i className="zmv-sq" style={{ left: "78%", top: "30%" }} />
    {to && <span className="zmv-lbl" style={{ right: "20%", top: "12%", textAlign: "right" }}>{shortPlace(to)}</span>}
    {from && !tall && <span className="zmv-lbl" style={{ left: "24%", top: "80%" }}>{shortPlace(from, 14)}</span>}
    {pill && <span className="zmv-mappill" style={pillPos === "tr" ? { top: 12, right: 12 } : { bottom: 12, left: 12 }}>{pill}</span>}
    {children}
  </ZMap>;
}

export function PinBoxes({ value = "" }) { const d = String(value).padEnd(4, " ").slice(0, 4).split(""); return <div className="zmv-pin" aria-label={`Pickup PIN ${String(value).trim()}`}>{d.map((c, i) => <i key={i}>{c.trim()}</i>)}</div>; }

export const VEH_ICON = { Bike: ZI.bike, Auto: ZI.car, Cab: ZI.car, "Women Special": ZI.shield };
export const VEH_SUB = { Bike: "1 rider", Auto: "up to 3 riders", Cab: "up to 4 riders", "Women Special": "woman driver" };
export const initialOf = (s = "") => String(s).replace(/^@/, "").trim().slice(0, 1).toUpperCase() || "H";
export const payLabel = (p) => (p === "cash" ? "Cash" : "HPay Test");
