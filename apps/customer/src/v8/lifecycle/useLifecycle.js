import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { TIMING, timeoutFor } from "./messages.js";
import { canAutoRetry, classifyResult } from "./machine.js";
import { getConnection, reportRequest, subscribeConnection } from "./connection.js";

export function useConnection() {
  return useSyncExternalStore(subscribeConnection, getConnection, getConnection);
}

const IDLE = { phase: "idle", stage: "idle", key: null, background: false, result: null };

// run(fn, opts): fn(signal, touch) -> api-style result {ok,status,aborted,json}
// stage: idle (first 300 ms, nothing shown) -> loading -> slow (shown once) ; phase: idle|loading|done|failed
// Never auto-replays anything except a safe read, once, after the browser comes back online.
export function useLifecycle({ kind = "read", method = "GET", signedIn = false } = {}) {
  const [s, setS] = useState(IDLE);
  const ref = useRef({ seq: 0, ctl: null, timers: [], last: null, retriedOnline: false, timedOut: false });

  ref.current.state = s;
  const clearTimers = () => { ref.current.timers.forEach(clearTimeout); ref.current.timers = []; };

  useEffect(() => () => { clearTimers(); ref.current.seq++; ref.current.ctl?.abort(); }, []);

  const run = useCallback(async (fn, { background = false } = {}) => {
    const r = ref.current;
    clearTimers();
    r.ctl?.abort();
    const seq = ++r.seq;
    const ctl = new AbortController();
    r.ctl = ctl; r.last = { fn, background }; r.timedOut = false;
    setS({ phase: "loading", stage: "idle", key: null, background, result: null });

    const limit = timeoutFor(kind);
    const arm = () => {
      const timeout = setTimeout(() => {
        if (seq !== r.seq) return;
        r.timedOut = true;
        ctl.abort();
      }, limit);
      r.timers.push(timeout);
      return timeout;
    };
    let timeoutTimer = arm();
    // Uploads: progress resets the stall timer, so a long upload is never cut off while bytes move.
    const touch = () => {
      if (kind !== "upload" || seq !== r.seq) return;
      clearTimeout(timeoutTimer);
      r.timers = r.timers.filter((t) => t !== timeoutTimer);
      timeoutTimer = arm();
    };
    r.timers.push(setTimeout(() => { if (seq === r.seq) setS((x) => (x.phase === "loading" ? { ...x, stage: "loading" } : x)); }, TIMING.showAfterMs));
    r.timers.push(setTimeout(() => { if (seq === r.seq) setS((x) => (x.phase === "loading" ? { ...x, stage: "slow" } : x)); }, TIMING.slowAfterMs));

    const offlineBeforeSend = getConnection().online === false;
    let res;
    try { res = await fn(ctl.signal, touch); } catch { res = { ok: false, status: 0, json: {} }; }
    if (seq !== r.seq) return res;
    clearTimers();
    if (res && res.aborted && r.timedOut) res = { ...res, aborted: false, timedOut: true, status: 0 };
    if (res && res.aborted) { setS(IDLE); return res; }
    if (res && res.timedOut === undefined && r.timedOut) res = { ...res, timedOut: true, ok: false, status: 0 };
    if (offlineBeforeSend && res) res = { ...res, offlineBeforeSend: true };
    reportRequest(Boolean(res && (res.ok || res.status > 0)));
    const key = classifyResult(res, { online: getConnection().online, signedIn });
    r.retriedOnline = false;
    setS({ phase: key ? "failed" : "done", stage: "idle", key, background, result: res });
    return res;
  }, [kind, signedIn]);

  const retry = useCallback(() => {
    const last = ref.current.last;
    return last ? run(last.fn, { background: last.background }) : undefined;
  }, [run]);

  // Back online: repeat a failed SAFE read once. Writes, uploads and purchases are never replayed.
  useEffect(() => subscribeConnection((c) => {
    const r = ref.current;
    if (!c.online || r.retriedOnline || !r.last) return;
    if (!canAutoRetry(method, kind)) return;
    const cur = r.state;
    if (cur && cur.phase === "failed" && (cur.key === "offline" || cur.key === "networkError")) {
      r.retriedOnline = true;
      const seqNow = r.seq;
      const jitter = 300 + Math.floor(Math.random() * 700);
      setTimeout(() => { if (r.last && r.seq === seqNow) retry(); }, jitter);
    }
  }), [method, kind, retry]);

  const reset = useCallback(() => { clearTimers(); ref.current.seq++; ref.current.ctl?.abort(); setS(IDLE); }, []);
  return { ...s, run, retry, reset, method };
}
