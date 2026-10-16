// One app-level connection store: browser online/offline + recent request failures ("shaky").
// Framework-free so it can be unit-tested; React reads it through useConnection().
import { TIMING } from "./messages.js";
import { isShaky } from "./machine.js";

const listeners = new Set();
let failures = [];
let backTimer = null;
let wired = false;
let state = { online: true, shaky: false, backOnline: false };

const hasNav = () => typeof navigator !== "undefined";
const nowMs = () => Date.now();

function emit(next) {
  state = next;
  listeners.forEach((fn) => { try { fn(state); } catch { /* a listener must never break the store */ } });
}

function wire() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  state = { ...state, online: hasNav() ? navigator.onLine !== false : true };
  window.addEventListener("offline", () => {
    if (backTimer) { clearTimeout(backTimer); backTimer = null; }
    emit({ online: false, shaky: false, backOnline: false });
  });
  window.addEventListener("online", () => {
    failures = [];
    emit({ online: true, shaky: false, backOnline: true });
    if (backTimer) clearTimeout(backTimer);
    backTimer = setTimeout(() => { backTimer = null; emit({ ...state, backOnline: false }); }, TIMING.onlineToastMs);
  });
}

export function getConnection() { wire(); return state; }

export function subscribeConnection(fn) {
  wire();
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Called by the API client after every request. ok = we got ANY HTTP response; false = network-level failure.
export function reportRequest(ok) {
  wire();
  if (ok) {
    if (failures.length) failures = [];
    if (state.shaky) emit({ ...state, shaky: false });
    return;
  }
  if (!state.online) return;
  const t = nowMs();
  failures = failures.filter((x) => t - x <= TIMING.shakyWindowMs).concat(t);
  const shaky = isShaky(failures, t);
  if (shaky !== state.shaky) emit({ ...state, shaky });
}

export function dismissConnectionNotice() {
  if (backTimer) { clearTimeout(backTimer); backTimer = null; }
  emit({ ...state, backOnline: false, shaky: false });
}

// Test helper only.
export function __resetConnectionForTest(online = true) {
  failures = [];
  if (backTimer) { clearTimeout(backTimer); backTimer = null; }
  state = { online, shaky: false, backOnline: false };
}
