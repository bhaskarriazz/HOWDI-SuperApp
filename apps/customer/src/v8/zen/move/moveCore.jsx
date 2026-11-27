// MOVE — shared state, data loading and small pieces for the Zen V2 Move screens (M01–M12).
// Real API (same endpoints as v8/works/Rides.jsx): GET /api/v8/rides/config, GET /api/v8/rides, POST /quote, POST /bookings,
// POST /:code/{consent,cancel,start,complete,cash,rating}, PUT /application, POST /applications/:code/{document,submit,availability}.
import { Children, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ZPage, ZI, ZMap, ZCard, ZBtn, ZNote, money } from "../ZenKit.jsx";
import { RI } from "../roles/rolesShared.jsx";
import { fetchMoveActivity, fetchMoveActivityDetail, moveActivityDetailPath } from "./moveActivity.mjs";
import "../zen-kit.css";
import "./zen-move.css";
import MoveMapUpgrade from './MoveMapUpgrade.jsx';

export const BASE = "/api/v8/rides";
export const rup = (paise) => money((Number(paise) || 0) / 100);
export const shortPlace = (s = "", n = 26) => { const t = String(s).split(",")[0].trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
export const PREVIEW_MSG = "Preview — not connected yet";
export const SAFETY_MSG = "Preview — SOS isn't connected yet. In danger call 112.";

export const FALLBACK_CONFIG = Object.freeze({
  zone: "Bengaluru preview",
  classes: ["Auto", "Cab", "Mini Truck", "Pickup Van", "Crop Transport", "Machinery Carrier", "Patient Transfer"],
  preview: true,
  production_gate: "CLOSED",
  modes: [
    { name: "Auto", enabled: false, reason: "Preview pilot — live booking disabled on this host" },
    { name: "Cab", enabled: false, reason: "Preview pilot — live booking disabled on this host" },
    { name: "Bike", enabled: false, reason: "Bike operating and safety gates closed." },
    { name: "Women Special", enabled: false, reason: "Eligibility, privacy and operating gates closed. No fallback." },
    { name: "Mini Truck", enabled: false, reason: "Goods freight pilot — preview only." },
    { name: "Pickup Van", enabled: false, reason: "Goods freight pilot — preview only." },
    { name: "Crop Transport", enabled: false, reason: "Farm produce transit pilot — preview only." },
    { name: "Machinery Carrier", enabled: false, reason: "Machinery transport carrier pilot — preview only." },
    { name: "Patient Transfer", enabled: false, reason: "Medical transit pilot — call 108 for acute emergencies." },
  ],
});
export const FALLBACK_DATA = Object.freeze({ rides: [], applications: [], offers: [] });

const PREVIEW_DISABLED_CODES = new Set(["PREVIEW_DISABLED", "MOVE_PREVIEW_DISABLED", "MOVE_PREVIEW_UNCONFIGURED"]);

// Strictly identifies explicitly recognized backend machine-readable preview-disabled conditions.
// A response with a contradictory code (e.g. 404 NOT_FOUND) must NEVER enter demo mode even if
// free-text message mentions preview.
export function isMovePreviewDisabled(e) {
  if (!e || Number(e.status) !== 404) return false;
  const rawCode = e.code ?? e.body?.code ?? e.json?.code;
  const code = typeof rawCode === "string" ? rawCode.trim() : "";
  if (code) {
    return PREVIEW_DISABLED_CODES.has(code);
  }
  const msg = String(e.message || "").trim();
  return msg === "PREVIEW_DISABLED" || msg === "MOVE_PREVIEW_DISABLED";
}

// Pure classifier for Move refresh errors. Distinguishes:
//   - "preview_disabled": explicitly recognized 404 PREVIEW_DISABLED (activates safe demo fallback)
//   - "auth_error": 401/403 authorization failure (prompts re-login)
//   - "error": 400, 429, unexpected 404, network errors, and 5xx (truthful error state with retry)
export function classifyMoveRefreshError(e) {
  if (!e) return { kind: "error", status: 0, message: "Unknown error occurred" };
  const status = Number(e.status) || 0;
  if (status === 401 || status === 403) {
    return {
      kind: "auth_error",
      status,
      message: e.message && (status === 403 || e.code === "NEED_HANDLE")
        ? e.message
        : "Sign in again to use Move. Your session could not be authorized."
    };
  }
  if (isMovePreviewDisabled(e)) {
    return {
      kind: "preview_disabled",
      status: 404,
      reason: e.message || "Preview pilot — live booking disabled on this host"
    };
  }
  if (status === 404) {
    return {
      kind: "error",
      status: 404,
      message: e.code ? `Move service endpoint not found (404 ${e.code}).` : (e.message || "Move service endpoint not found (404).")
    };
  }
  if (status === 400) {
    return {
      kind: "error",
      status: 400,
      message: e.message || "Move request was invalid (400). Please retry."
    };
  }
  if (status === 429) {
    return {
      kind: "error",
      status: 429,
      message: e.message || "Too many requests. Please wait a moment and retry."
    };
  }
  if (status >= 500) {
    return {
      kind: "error",
      status,
      message: e.message || "Move service is temporarily unavailable (server error). Please retry later."
    };
  }
  // Network / fetch / timeout error (status 0 / undefined)
  const isNetwork = !status || e instanceof TypeError || e?.name === "TypeError" || /fetch/i.test(e?.message || "");
  return {
    kind: "error",
    status: 0,
    message: e.timedOut
      ? "Move request timed out. Please check your connection and retry."
      : (isNetwork ? `Network error: ${e.message || "Could not reach Move service. Please retry."}` : (e.message || "Network error: Could not reach Move service. Please retry."))
  };
}

export function getMoveSessionKey(ctx) {
  if (!ctx?.user) return "";
  if (ctx.sessionBoundary) return `boundary:${ctx.sessionBoundary}`;
  const user = ctx.user;
  const parts = [];
  if (user.phone) parts.push(`phone:${String(user.phone).trim()}`);
  if (user.email) parts.push(`email:${String(user.email).trim().toLowerCase()}`);
  if (user.public_username) parts.push(`handle:${String(user.public_username).trim().toLowerCase()}`);
  if (user.id) parts.push(`id:${user.id}`);
  if (ctx.authEpoch !== undefined) parts.push(`epoch:${ctx.authEpoch}`);
  return parts.length ? parts.join(";") : "";
}

const MoveCtx = createContext(null);
export const useMove = () => useContext(MoveCtx);

export function MoveProvider({ ctx, children }) {
  const cref = useRef(ctx); cref.current = ctx;
  const [config, setConfig] = useState(null);
  const [data, setData] = useState(null);
  const [activityState, setActivityState] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [draft, setDraftState] = useState({ pickup: "", destination: "", vehicle: "Auto", payment: "hpay_test", scheduled_at: null });
  const setDraft = useCallback((p) => setDraftState((d) => ({ ...d, ...p })), []);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const reqGenRef = useRef(0);
  const inFlightRef = useRef(null);
  const sessionKey = getMoveSessionKey(ctx);
  // `data` contains private ride/application records. Tag it in memory with the
  // session that fetched it so a new account never renders the prior account's
  // records for the render before the session-reset effect runs.
  const dataScopeRef = useRef(sessionKey);
  const prevSessionKey = useRef(sessionKey);

  const refresh = useCallback(async (quiet = false) => {
    const curCtx = cref.current;
    if (!curCtx?.user) {
      dataScopeRef.current = null;
      setData(null);
      setActivityState(null);
      setConfig(null);
      setStatus("guest");
      return;
    }

    const requestSessionKey = getMoveSessionKey(curCtx);
    // Polls and same-session context refreshes must not supersede the GET pair
    // already responsible for leaving the loading state. A different session
    // still starts immediately and fences the prior generation below.
    if (quiet && requestSessionKey && inFlightRef.current?.sessionKey === requestSessionKey) return;

    const reqGen = ++reqGenRef.current;
    const requestRef = { sessionKey: requestSessionKey, generation: reqGen };
    inFlightRef.current = requestRef;
    const originBoundary = curCtx.sessionBoundary;
    const originEpoch = curCtx.authEpoch;

    if (!quiet) setStatus((s) => (s === "ok" ? s : "loading"));

    const isRequestCurrent = () => {
      if (!alive.current) return false;
      if (reqGen !== reqGenRef.current) return false;
      if (!cref.current.user) return false;
      if (originBoundary) {
        if (typeof cref.current.isCurrentBoundary === "function") {
          try {
            if (!cref.current.isCurrentBoundary(originBoundary)) return false;
          } catch {
            return false;
          }
        } else if (cref.current.sessionBoundary !== originBoundary) {
          return false;
        }
      }
      if (originEpoch !== undefined && cref.current.authEpoch !== undefined) {
        if (cref.current.authEpoch !== originEpoch) return false;
      }
      if (typeof cref.current.isLiveInstance === "function") {
        try {
          if (!cref.current.isLiveInstance()) return false;
        } catch {
          return false;
        }
      }
      return true;
    };

    if (!quiet) {
      setActivityState({
        sessionKey: requestSessionKey,
        activity: {
          status: "loading",
          rides: { status: "loading", count: null, items: [], truncated: false },
          syntheticRequests: { status: "loading", count: null, items: [], truncated: false },
        },
      });
    }
    fetchMoveActivity(curCtx, isRequestCurrent).then((activity) => {
      if (isRequestCurrent()) setActivityState({ sessionKey: requestSessionKey, activity });
    });

    try {
      const [c, d] = await Promise.all([curCtx.api(`${BASE}/config`), curCtx.api(BASE)]);
      if (!isRequestCurrent()) return;

      dataScopeRef.current = requestSessionKey;
      setConfig(c);
      setData(d);
      setStatus("ok");
      setError("");
      setStale(false);
    } catch (e) {
      if (!isRequestCurrent()) return;

      const classified = classifyMoveRefreshError(e);
      if (classified.kind === "preview_disabled") {
        dataScopeRef.current = requestSessionKey;
        setConfig({ ...FALLBACK_CONFIG, isDemo: true, previewReason: classified.reason });
        setData(FALLBACK_DATA);
        setError("");
        setStale(false);
        setStatus("ok");
        return;
      }
      dataScopeRef.current = requestSessionKey;
      setConfig(null);
      setData(null);
      setError(classified.message);
      setStale(false);
      setStatus("error");
    } finally {
      if (inFlightRef.current === requestRef) inFlightRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (prevSessionKey.current !== sessionKey) {
      prevSessionKey.current = sessionKey;
      dataScopeRef.current = null;
      setConfig(null);
      setData(null);
      setActivityState(null);
      setError("");
      setStale(false);
      setDraftState({ pickup: "", destination: "", vehicle: "Auto", payment: "hpay_test", scheduled_at: null });
    }
    if (!sessionKey || !ctx.user) {
      dataScopeRef.current = null;
      setData(null);
      setConfig(null);
      setStatus("guest");
    } else {
      refresh();
    }
  }, [sessionKey, refresh]); // sessionKey tracks the authenticated identity; user-object replacement alone is not a new session.

  const originCtx = ctx;
  const originBoundary = ctx?.sessionBoundary;
  const originEpoch = ctx?.authEpoch;
  const originSessionKey = sessionKey;

  const isActionCurrent = useCallback(() => {
    if (!alive.current) return false;
    if (!originCtx?.user) return false;
    if (!originBoundary) return false;
    if (typeof originCtx.isLiveInstance === "function") {
      try {
        if (!originCtx.isLiveInstance()) return false;
      } catch {
        return false;
      }
    }
    if (typeof originCtx.isCurrentBoundary === "function") {
      try {
        if (!originCtx.isCurrentBoundary(originBoundary)) return false;
      } catch {
        return false;
      }
    }
    const liveCtx = cref.current;
    if (!liveCtx?.user) return false;
    if (liveCtx.sessionBoundary !== originBoundary) return false;
    if (originEpoch !== undefined && liveCtx.authEpoch !== undefined && liveCtx.authEpoch !== originEpoch) {
      return false;
    }
    if (typeof liveCtx.isCurrentBoundary === "function") {
      try {
        if (!liveCtx.isCurrentBoundary(originBoundary)) return false;
      } catch {
        return false;
      }
    }
    if (typeof liveCtx.isLiveInstance === "function") {
      try {
        if (!liveCtx.isLiveInstance()) return false;
      } catch {
        return false;
      }
    }
    if (originSessionKey && getMoveSessionKey(liveCtx) !== originSessionKey) {
      return false;
    }
    return true;
  }, [originCtx, originBoundary, originEpoch, originSessionKey]);

  const act = useCallback(async (path, body, method = "POST") => {
    if (!alive.current) return { ok: false, error: "Component unmounted." };
    if (!originCtx?.user) return { ok: false, error: "Sign in required." };
    if (!originBoundary) return { ok: false, error: "Session expired or changed." };
    if (typeof originCtx?.api !== "function") return { ok: false, error: "API unavailable." };

    // Synchronous pre-dispatch fence: reject stale, unmounted, or revoked origins before any network write
    if (!isActionCurrent()) {
      return { ok: false, error: "Session expired or changed." };
    }

    try {
      const json = await originCtx.api(path.startsWith("/api/v8/move/") ? path : `${BASE}${path}`, { method, body: method === "GET" ? undefined : body ?? {} });
      // Post-response fence: verify session has not rotated during asynchronous fetch
      if (!isActionCurrent()) {
        return { ok: false, error: "Session expired or changed." };
      }
      return { ok: true, json };
    } catch (e) {
      if (!isActionCurrent()) {
        return { ok: false, error: "Session expired or changed." };
      }
      return { ok: false, error: e?.message || "Request failed. Please retry.", status: e?.status };
    }
  }, [originCtx, originBoundary, isActionCurrent]);

  const activity = activityState?.sessionKey === sessionKey ? activityState.activity : null;
  const dataIsCurrent = dataScopeRef.current === sessionKey;
  const visibleData = dataIsCurrent ? data : null;
  const visibleConfig = dataIsCurrent ? config : null;
  const visibleStatus = dataIsCurrent ? status : ctx.user ? "loading" : "guest";
  const visibleError = dataIsCurrent ? error : "";
  const visibleStale = dataIsCurrent ? stale : false;
  const value = useMemo(() => ({ ctx, config: visibleConfig, data: visibleData, activity, status: visibleStatus, error: visibleError, stale: visibleStale, refresh, act, draft, setDraft }), [ctx, visibleConfig, visibleData, activity, visibleStatus, visibleError, visibleStale, refresh, act, draft, setDraft]);
  return <MoveCtx.Provider value={value}>{children}</MoveCtx.Provider>;
}

export function usePoll(ms = 8000) {
  const { refresh } = useMove();
  useEffect(() => { const t = setInterval(() => { if (typeof navigator === "undefined" || navigator.onLine) refresh(true); }, ms); return () => clearInterval(t); }, [refresh, ms]);
}
export function useTick(ms = 1000) { const [n, setN] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]); return n; }

const ROUTE = { requested: "M03", accepted: "M03", in_trip: "M04", completed: "M05", cancelled: "M06", expired: "M06" };
// Pick the ride a screen is about: params.code, else the newest ride matching `pred` (customer or driver side).
export function useRide(params, side, pred, allowed, here, replace) {
  const { ctx, data } = useMove();
  const sessionKey = getMoveSessionKey(ctx);
  const activityItem = params?.activityItem?.kind === "ride" &&
    params.activityItem.side === side && params.activityItem.code === params.code
    ? params.activityItem
    : null;
  const detailPath = activityItem ? moveActivityDetailPath(activityItem, "ride") : null;
  const [activityDetailState, setActivityDetailState] = useState(null);
  useEffect(() => {
    let active = true;
    if (!detailPath) {
      setActivityDetailState(null);
      return () => { active = false; };
    }
    fetchMoveActivityDetail(ctx, activityItem, "ride").then((result) => {
      if (!active) return;
      setActivityDetailState(result.status === "ready"
        ? { sessionKey, code: activityItem.code, ride: result.detail }
        : null);
    });
    return () => { active = false; };
  }, [ctx.api, detailPath, sessionKey, activityItem?.code]);
  const rides = (data?.rides || []).filter((r) => r.side === side);
  const resumedRide = activityDetailState?.sessionKey === sessionKey && activityDetailState.code === params?.code
    ? activityDetailState.ride
    : null;
  const ride = resumedRide || (params?.code && rides.find((r) => r.code === params.code)) || (!params?.code ? rides.find(pred) : null) || null;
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
  const mv = useMove(); const { ctx, data, config, status, error, stale, refresh } = mv;
  let body;
  if (!ctx.user) body = <ZCard className="zmv-empty"><span className="zk-ric tile">{ZI.lock}</span><h2>Sign in to use Move</h2><p>Rides, deliveries and the driver desk use your HOWDI account.</p><ZBtn full={false} onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn></ZCard>;
  else if (needsData && !data) body = status === "error"
    ? <><ZNote kind="err">{error || "Could not load Move."}</ZNote><ZBtn kind="sec" onClick={() => refresh()}>Retry</ZBtn></>
    : <ZCard aria-busy="true"><div className="zmv-skel" /></ZCard>;
  else body = <>{status === "error" && <ZNote kind="err">{error || "Could not refresh Move state."}</ZNote>}{config?.isDemo && <ZNote kind="warn">Preview Demo Mode — Live ride matching and bookings are unavailable on this host.</ZNote>}{stale && data && <ZNote kind="err">Ride status could not be refreshed — showing the last confirmed state. <button type="button" className="zk-link" onClick={() => refresh()}>Retry</button></ZNote>}{children()}</>;
  return <ZPage title={title} kicker={kicker} sub={sub} onBack={onBack} rootBack={rootBack} right={right} bare={bare} dark={dark} className="zmv"><div data-testid={id} className="zmv-body">{body}</div></ZPage>;
}

// Stylised route map. from/to are the real place texts; no tiles, no geocoding, no live position.
// A11Y (axe nested-interactive): ZMap puts role="img" on the container, so a button inside it is a focusable child of an image. MoveMap
// keeps the picture (role="img") separate from the controls drawn over it. Same look: the SVG sits in .zmv-mapimg, children are siblings.
export const MoveMap = ({ children, className, label = "Map preview" }) => {
  const move = useMove();
  const legacy = (
  <div className={`zk-map${className ? " " + className : ""}`}>
    <div className="zmv-mapimg" role="img" aria-label={label}>
      <svg viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 60h400M0 130h400M80 0v220M200 0v220M310 0v220" />
      </svg>
    </div>
    {children}
  </div>
  );
  // Legacy decorative dots are not a GPS fix and must not appear over geographic tiles.
  const controls = Children.toArray(children).filter(child => child?.type !== 'i');
  return <MoveMapUpgrade ctx={move?.ctx} from={move?.draft.pickup} to={move?.draft.destination} label={label} className={className} legacy={legacy}>{controls}</MoveMapUpgrade>;
};

// A11Y (axe aria-progressbar-name): ZProgress has no name and cannot take one; this keeps its markup and adds label + range.
export const MoveProgress = ({ pct = 0, label = "Progress" }) => (
  <div className="zk-prog" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
    <i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
  </div>
);

export function RouteMap({ from, to, dotted, tall, pill, pillPos = "tr", children }) {
  const move = useMove();
  const legacy = <ZMap className={`zmv-route${tall ? " tall" : ""}`} label={`Route from ${from || "pickup"} to ${to || "drop"}`}>
    <svg className="zmv-line" viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true"><polyline className={dotted ? "dot" : ""} points="80,150 80,108 312,108 312,66" /></svg>
    <i className="zmv-dot" style={{ left: "20%", top: "68%" }} />
    <i className="zmv-sq" style={{ left: "78%", top: "30%" }} />
    {to && <span className="zmv-lbl" style={{ right: "20%", top: "12%", textAlign: "right" }}>{shortPlace(to)}</span>}
    {from && !tall && <span className="zmv-lbl" style={{ left: "24%", top: "80%" }}>{shortPlace(from, 14)}</span>}
    {pill && <span className="zmv-mappill" style={pillPos === "tr" ? { top: 12, right: 12 } : { bottom: 12, left: 12 }}>{pill}</span>}
    {children}
  </ZMap>;
  return <MoveMapUpgrade ctx={move?.ctx} from={from} to={to} label="Planned road route" className={tall ? 'tall' : ''} legacy={legacy}>{children}</MoveMapUpgrade>;
}

export function PinBoxes({ value = "" }) { const d = String(value).padEnd(4, " ").slice(0, 4).split(""); return <div className="zmv-pin" aria-label={`Pickup PIN ${String(value).trim()}`}>{d.map((c, i) => <i key={i}>{c.trim()}</i>)}</div>; }

export const VEH_ICON = {
  Bike: ZI.bike,
  Auto: ZI.car,
  Cab: ZI.car,
  "Women Special": ZI.shield,
  "Mini Truck": RI.truck,
  "Pickup Van": RI.truck,
  Canter: RI.truck,
  "Crop Transport": RI.tractor,
  "Machinery Carrier": RI.tractor,
  "Patient Transfer": ZI.alert,
};
export const VEH_SUB = {
  Bike: "1 rider",
  Auto: "up to 3 riders",
  Cab: "up to 4 riders",
  "Women Special": "woman driver",
  "Mini Truck": "up to 750 kg",
  "Pickup Van": "up to 1.5 tonne",
  Canter: "up to 3.5 tonne",
  "Crop Transport": "produce to Mandi",
  "Machinery Carrier": "flatbed heavy carrier",
  "Patient Transfer": "non-emergency BLS",
};
export function isValidScheduleWindow(dateInput) {
  const t = Date.parse(dateInput);
  if (isNaN(t)) return false;
  const now = Date.now();
  const minTime = now + 30 * 60 * 1000;
  const maxTime = now + 7 * 24 * 60 * 60 * 1000;
  return t >= minTime && t <= maxTime;
}
export const initialOf = (s = "") => String(s).replace(/^@/, "").trim().slice(0, 1).toUpperCase() || "H";
export const payLabel = (p) => (p === "cash" ? "Cash" : "HPay Test");
