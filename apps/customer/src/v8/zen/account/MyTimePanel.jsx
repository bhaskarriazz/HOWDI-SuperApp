import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ZBar, ZBtn, ZCard, ZField, ZInput, ZNote, ZPill } from "../ZenKit.jsx";
import {
  emptyMyTimeRecord, formatMyTime, localDateKey, myTimeStorageKey,
  readMyTimeRecord, secondsForDay, weekDateKeys, weeklyMyTime, withActiveSecond,
  writeMyTimeRecord, MY_TIME_IDLE_MS, MY_TIME_RETENTION_DAYS,
} from "../myTime.mjs";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const displayDate = (dateKey) => new Date(`${dateKey}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/**
 * Isolated My HOWDI child panel. The host supplies a stable, private account key,
 * session epoch and current-session fence. Data stays on this browser only.
 */
export default function MyTimePanel({ accountKey, sessionEpoch, isCurrentSession, idleMs = MY_TIME_IDLE_MS }) {
  const storageKey = useMemo(() => myTimeStorageKey(accountKey), [accountKey]);
  const currentSessionRef = useRef(isCurrentSession);
  const scopeRef = useRef({ key: storageKey, epoch: sessionEpoch });
  const recordRef = useRef(emptyMyTimeRecord());
  const latestPersistRef = useRef(null);
  const releaseLockRef = useRef(null);
  const storageBlockedRef = useRef(false);
  const lastActivityRef = useRef(Date.now());
  currentSessionRef.current = isCurrentSession;
  scopeRef.current = { key: storageKey, epoch: sessionEpoch };

  const [store, setStore] = useState({ key: null, epoch: null, ready: false, record: emptyMyTimeRecord(), error: "" });
  const [storageError, setStorageError] = useState("");
  const [storageBlocked, setStorageBlocked] = useState(false);
  const [saveNotice, setSaveNotice] = useState("");
  const [goalDraft, setGoalDraft] = useState("");
  const [trackingState, setTrackingState] = useState("off");
  const [today, setToday] = useState(() => localDateKey());
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine !== false);

  let sessionCurrent = false;
  try { sessionCurrent = typeof isCurrentSession === "function" && Boolean(isCurrentSession()); } catch { sessionCurrent = false; }
  const hasSession = Boolean(storageKey && sessionEpoch != null && sessionCurrent);
  const currentStore = store.key === storageKey && store.epoch === sessionEpoch;
  const ready = hasSession && currentStore && store.ready;
  const record = currentStore ? store.record : emptyMyTimeRecord();
  const enabled = ready && record.enabled;
  recordRef.current = record;

  const stillCurrent = useCallback((key = storageKey, epoch = sessionEpoch) => {
    const active = scopeRef.current;
    if (!key || active.key !== key || active.epoch !== epoch) return false;
    try { return Boolean(currentSessionRef.current?.()); } catch { return false; }
  }, [storageKey, sessionEpoch]);

  const persistRecord = useCallback((nextValue, notice = "") => {
    if (!storageKey || !stillCurrent(storageKey, sessionEpoch)) {
      storageBlockedRef.current = true;
      setStorageBlocked(true);
      setStorageError("Your account session changed. Nothing was saved.");
      return false;
    }
    try {
      const saved = writeMyTimeRecord(window.localStorage, storageKey, nextValue);
      recordRef.current = saved;
      setStore({ key: storageKey, epoch: sessionEpoch, ready: true, record: saved, error: "" });
      storageBlockedRef.current = false;
      setStorageBlocked(false);
      setStorageError("");
      if (notice) setSaveNotice(notice);
      return true;
    } catch {
      storageBlockedRef.current = true;
      setStorageBlocked(true);
      setStorageError("This browser couldn't save My Time data. Tracking is paused; nothing was reported as saved.");
      return false;
    }
  }, [sessionEpoch, stillCurrent, storageKey]);
  latestPersistRef.current = persistRecord;

  useEffect(() => {
    if (!hasSession) {
      recordRef.current = emptyMyTimeRecord();
      setStore({ key: null, epoch: null, ready: false, record: emptyMyTimeRecord(), error: "" });
      setGoalDraft("");
      setTrackingState("off");
      return undefined;
    }
    let live = true;
    setStore({ key: storageKey, epoch: sessionEpoch, ready: false, record: emptyMyTimeRecord(), error: "" });
    setStorageError(""); setStorageBlocked(false); storageBlockedRef.current = false; setSaveNotice(""); setTrackingState("off");
    try {
      if (!stillCurrent(storageKey, sessionEpoch)) throw new Error("The account session is no longer active.");
      const loaded = readMyTimeRecord(window.localStorage, storageKey);
      if (live && stillCurrent(storageKey, sessionEpoch)) {
        recordRef.current = loaded;
        setStore({ key: storageKey, epoch: sessionEpoch, ready: true, record: loaded, error: "" });
        setGoalDraft(loaded.goalMinutes == null ? "" : String(loaded.goalMinutes));
      }
    } catch {
      if (live) setStore({ key: storageKey, epoch: sessionEpoch, ready: false, record: emptyMyTimeRecord(), error: "My Time couldn't read this browser's saved data. It has not been replaced." });
    }
    return () => { live = false; };
  }, [hasSession, sessionEpoch, stillCurrent, storageKey]);

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine !== false);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => { window.removeEventListener("online", updateOnline); window.removeEventListener("offline", updateOnline); };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextToday = localDateKey(new Date());
      setToday((old) => old === nextToday ? old : nextToday);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!enabled || !ready || !storageKey || !stillCurrent(storageKey, sessionEpoch)) {
      releaseLockRef.current?.();
      return undefined;
    }
    if (!navigator.locks?.request) {
      setTrackingState("unsupported");
      return undefined;
    }

    let live = true;
    let pending = false;
    let held = false;
    let release = null;
    let retryTimer = null;
    let loopTimer = null;
    const lockName = `howdi-my-time:${storageKey}`;
    const activeNow = () => live && !storageBlockedRef.current && stillCurrent(storageKey, sessionEpoch)
      && document.visibilityState === "visible"
      && Date.now() - lastActivityRef.current < idleMs;

    const releaseCurrent = () => {
      if (release) { const done = release; release = null; done(); }
    };
    releaseLockRef.current = releaseCurrent;

    const requestLock = () => {
      if (!live || pending || held || !activeNow()) return;
      pending = true;
      navigator.locks.request(lockName, { mode: "exclusive", ifAvailable: true }, async (lock) => {
        if (!lock || !activeNow()) {
          if (live && activeNow()) setTrackingState("other-tab");
          return;
        }
        held = true;
        setTrackingState("tracking");
        await new Promise((resolve) => { release = resolve; });
        held = false;
      }).catch(() => {
        if (live) { setTrackingState("unsupported"); setStorageError("This browser couldn't safely coordinate tracking across tabs. My Time is paused."); }
      }).finally(() => { pending = false; });
    };

    const recordSecond = () => {
      if (!live || !held || !activeNow()) return;
      const key = localDateKey(new Date());
      const next = withActiveSecond(recordRef.current, key);
      if (latestPersistRef.current?.(next)) setToday(key);
      else releaseCurrent();
    };
    const pulse = () => {
      if (storageBlockedRef.current) {
        setTrackingState("storage-blocked"); releaseCurrent(); return;
      }
      if (!activeNow()) {
        if (held) setTrackingState(document.visibilityState === "visible" ? "idle" : "background");
        releaseCurrent();
        return;
      }
      if (held) recordSecond();
      else requestLock();
    };
    const noteActivity = () => {
      lastActivityRef.current = Date.now();
      if (document.visibilityState === "visible") requestLock();
    };
    const onVisibility = () => {
      if (document.visibilityState !== "visible") {
        releaseCurrent(); setTrackingState("background");
      } else {
        lastActivityRef.current = Date.now(); requestLock();
      }
    };
    const activityEvents = ["pointerdown", "keydown", "touchstart", "wheel"];
    activityEvents.forEach((name) => window.addEventListener(name, noteActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", releaseCurrent);
    window.addEventListener("focus", noteActivity);
    lastActivityRef.current = Date.now();
    pulse();
    loopTimer = window.setInterval(pulse, 1000);
    retryTimer = window.setInterval(() => { if (activeNow() && !held && !pending) requestLock(); }, 1200);

    return () => {
      live = false;
      releaseCurrent();
      if (releaseLockRef.current === releaseCurrent) releaseLockRef.current = null;
      window.clearInterval(loopTimer); window.clearInterval(retryTimer);
      activityEvents.forEach((name) => window.removeEventListener(name, noteActivity));
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", releaseCurrent);
      window.removeEventListener("focus", noteActivity);
    };
  }, [enabled, idleMs, ready, sessionEpoch, stillCurrent, storageKey]);

  const saveGoal = (event) => {
    event.preventDefault();
    const minutes = Number(goalDraft);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      setSaveNotice(""); setStorageBlocked(false); storageBlockedRef.current = false; setStorageError("Enter a daily goal from 1 to 1,440 minutes."); return;
    }
    if (persistRecord({ ...recordRef.current, goalMinutes: minutes }, "Daily goal saved on this device.")) {
      setStorageError("");
    }
  };

  const retryStorage = () => {
    setStorageError("");
    if (persistRecord(recordRef.current)) setTrackingState(recordRef.current.enabled ? "waiting" : "off");
  };

  const toggleTracking = () => {
    setSaveNotice("");
    const nextEnabled = !recordRef.current.enabled;
    if (persistRecord({ ...recordRef.current, enabled: nextEnabled }, nextEnabled ? "Tracking is on for this HOWDI account on this device." : "Tracking is off.")) {
      if (!nextEnabled) { releaseLockRef.current?.(); setTrackingState("off"); }
      else lastActivityRef.current = Date.now();
    }
  };

  const deleteData = () => {
    if (!window.confirm("Delete My Time data saved in this browser for this HOWDI account?")) return;
    if (!storageKey || !stillCurrent(storageKey, sessionEpoch)) return;
    releaseLockRef.current?.();
    try {
      window.localStorage.removeItem(storageKey);
      const clean = emptyMyTimeRecord();
      recordRef.current = clean;
      setStore({ key: storageKey, epoch: sessionEpoch, ready: true, record: clean, error: "" });
      setGoalDraft(""); setStorageError(""); setStorageBlocked(false); storageBlockedRef.current = false; setTrackingState("off"); setSaveNotice("My Time data was deleted from this browser.");
    } catch {
      storageBlockedRef.current = true;
      setStorageBlocked(true);
      setStorageError("This browser couldn't delete the saved data. Nothing was reported as deleted.");
    }
  };

  if (!hasSession) return <ZCard><ZNote kind="lock">Sign in to open My Time. No usage data is read or stored without an account session.</ZNote></ZCard>;
  if (store.error) return <ZCard><ZNote kind="err">{store.error}</ZNote></ZCard>;
  if (!ready) return <ZCard><p role="status" aria-live="polite">Loading My Time on this device…</p></ZCard>;

  const seconds = secondsForDay(record, today);
  const weekly = weeklyMyTime(record, today);
  const weekLabels = weekDateKeys(today).map((date, index) => `${DAY_NAMES[index]} ${displayDate(date)}`);
  const weekMaximum = Math.max(60, ...weekly);
  const trackingCopy = trackingState === "tracking" ? "Tracking foreground HOWDI time"
    : trackingState === "other-tab" ? "Another active HOWDI tab is tracking; this tab isn't adding time."
      : trackingState === "idle" ? "Paused while this tab is idle. Interact to resume."
        : trackingState === "background" ? "Paused while HOWDI is in the background."
          : trackingState === "unsupported" ? "This browser can't safely coordinate time tracking across tabs. Tracking is paused."
            : trackingState === "storage-blocked" ? "Browser storage failed. Tracking is paused until you retry."
            : enabled ? "Tracking is on; waiting for active use."
              : "Tracking is off.";

  return <div style={{ display: "grid", gap: 12 }} data-testid="my-time-panel">
    <ZCard>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div><small style={{ color: "var(--z-muted)" }}>My HOWDI · Privacy</small><h2 style={{ margin: "4px 0", color: "var(--z-ink)", fontSize: 20 }}>My Time</h2></div>
        <ZPill>Device only</ZPill>
      </div>
      <p style={{ margin: "8px 0" }}>An estimate of time in the active HOWDI tab. It doesn't track other apps, websites or device usage.</p>
      <ZNote kind="info">Optional. Saved in this browser for this account only; it doesn't sync to other devices. No notifications are sent.</ZNote>
      {storageError && <ZNote kind="err">{storageError}</ZNote>}
      {storageBlocked && <ZBtn kind="sec" onClick={retryStorage}>Retry device storage</ZBtn>}
      {saveNotice && <ZNote kind="info">{saveNotice}</ZNote>}
      {!online && <ZNote kind="info">Offline — local tracking and settings stay on this device.</ZNote>}
    </ZCard>

    <ZCard>
      <small style={{ color: "var(--z-muted)" }}>TODAY · {displayDate(today)}</small>
      <h3 style={{ margin: "6px 0", fontSize: 20, color: "var(--z-ink)" }}>{seconds ? formatMyTime(seconds) : "No tracked time yet"}</h3>
      <p data-testid="mytime-tracking-status" role="status" aria-live="polite" style={{ margin: "0 0 12px", color: "var(--z-muted)" }}>{trackingCopy}</p>
      <ZBtn kind={enabled ? "sec" : "pri"} onClick={toggleTracking} data-testid="mytime-tracking-toggle">{enabled ? "Turn tracking off" : "Turn tracking on"}</ZBtn>
    </ZCard>

    <ZCard>
      <h3 style={{ margin: "0 0 10px", fontSize: 17, color: "var(--z-ink)" }}>Daily goal</h3>
      <form onSubmit={saveGoal} style={{ display: "grid", gap: 10 }}>
        <ZField label="Minutes of active HOWDI time"><ZInput type="number" min="1" max="1440" step="1" inputMode="numeric" value={goalDraft} disabled={!ready} onChange={(event) => { setGoalDraft(event.target.value); setStorageError(""); }} placeholder="For example, 30" /></ZField>
        <ZBtn type="submit" kind="sec" disabled={!ready || !goalDraft.trim()}>Save goal on this device</ZBtn>
      </form>
      {record.goalMinutes != null && <p style={{ margin: "10px 0 0", color: "var(--z-muted)" }}>Your device-only goal is {record.goalMinutes} minutes per day.</p>}
    </ZCard>

    <ZCard>
      <h3 style={{ margin: "0 0 6px", fontSize: 17, color: "var(--z-ink)" }}>This week</h3>
      <p style={{ margin: "0 0 10px", color: "var(--z-muted)" }}>Foreground time in HOWDI on this device. Older entries are removed after {MY_TIME_RETENTION_DAYS} days.</p>
      {weekly.every((value) => value === 0)
        ? <p>No tracked time this week yet.</p>
        : <div role="img" aria-label={weekLabels.map((label, index) => `${label}: ${formatMyTime(weekly[index])}`).join("; ")}><ZBar values={weekly.map((value) => Math.ceil(value / 60))} labels={DAY_NAMES} max={Math.max(1, Math.ceil(weekMaximum / 60))} /></div>}
    </ZCard>

    <div><ZBtn kind="danger" onClick={deleteData} disabled={!record.enabled && record.goalMinutes == null && Object.keys(record.days).length === 0}>Delete My Time data</ZBtn></div>
  </div>;
}
