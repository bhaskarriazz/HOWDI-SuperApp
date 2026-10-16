import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LifecycleStatus } from "./LifecycleStatus.jsx";
import { useConnection } from "./useLifecycle.js";
import { TIMING } from "./messages.js";
import { getLearnReads, subscribeLearnReads, dismissLearnWrite, clearLearnArea } from "./learnReads.js";
import "./lifecycle.css";

// One status strip for a Learn screen. `areas` = which reads this screen depends on. `hasData` = something real is already on screen
// (then a failed refresh is shown quietly and the old content stays). `onRetry` re-runs the screen's own loaders (reads only).
export default function LearnStatus({ areas = [], hasData = false, onRetry, signedIn = true }) {
  const snap = useSyncExternalStore(subscribeLearnReads, getLearnReads, getLearnReads);
  const conn = useConnection();
  const [, tick] = useState(0);
  const was = useRef(conn.online);
  const retryRef = useRef(onRetry); retryRef.current = onRetry;
  const list = areas.map((a) => snap.areas[a]).filter(Boolean);
  const failed = list.find((a) => a.key);
  const pending = list.filter((a) => a.pending > 0);
  const since = pending.length ? Math.min(...pending.map((a) => a.since)) : 0;

  // re-render at the 300 ms and 2 s thresholds while loading
  useEffect(() => {
    if (!since) return undefined;
    const t1 = setTimeout(() => tick((n) => n + 1), TIMING.showAfterMs + 5);
    const t2 = setTimeout(() => tick((n) => n + 1), TIMING.slowAfterMs + 5);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [since]);

  // Back online: re-run this screen's reads once (safe reads only — onRetry must never contain writes).
  useEffect(() => {
    const cameBack = !was.current && conn.online;
    was.current = conn.online;
    if (cameBack && failed && typeof retryRef.current === "function") retryRef.current();
  }, [conn.online]); // eslint-disable-line react-hooks/exhaustive-deps

  const elapsed = since ? Date.now() - since : 0;
  let state = null;
  if (failed && !hasData) state = failed.key;
  else if (failed && hasData) state = failed.key === "unavailable" ? "unavailable" : failed.key; // stale data stays visible below
  else if (pending.length && !hasData) state = elapsed >= TIMING.slowAfterMs ? "slow" : elapsed >= TIMING.showAfterMs ? "loading" : null;
  if (state === "offline" && !conn.online) state = null; // the banner already says it

  const write = snap.write;
  return (
    <>
      {state ? <div className="lc-learn" data-lc-area={areas.join(",")}>
        <LifecycleStatus state={state} pillar="learn" variant="inline" method="GET" motif={state === "loading"}
          onRetry={() => { areas.forEach(clearLearnArea); if (typeof onRetry === "function") onRetry(); }} />
      </div> : null}
      {write ? <div className="lc-learn" data-lc-area="write">
        <LifecycleStatus state={write.key} pillar="learn" variant="inline" method="POST" onSecondary={dismissLearnWrite} secondaryLabel="OK" />
      </div> : null}
    </>
  );
}
