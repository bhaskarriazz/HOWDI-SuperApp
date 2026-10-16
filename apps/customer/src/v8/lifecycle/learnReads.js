// Learn: one honest status layer over the existing `learningFetch` calls (no per-call rewrites).
//  - Reads (GET): 8 s timeout, outcome classified into the shared catalog, tracked per screen area.
//  - Writes (anything else): never timed out by us, never replayed. A lost network mid-write is "unconfirmed", never "failed".
//  - Background polling (classroom signals / messages / sync) is ignored here: the classroom has its own states.
import { classifyResult, writeFailureKey } from "./machine.js";
import { TIMING } from "./messages.js";
import { getConnection, reportRequest } from "./connection.js";

const listeners = new Set();
let snap = { areas: {}, write: null };
const emit = (next) => { snap = next; listeners.forEach((fn) => { try { fn(snap); } catch { /* never break the store */ } }); };

export function getLearnReads() { return snap; }
export function subscribeLearnReads(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function __resetLearnReadsForTest() { snap = { areas: {}, write: null }; }

// URL -> screen area. null = background/ignored.
const AREAS = [
  [/\/live\/bookings\/[^/]+\/(signals|messages|classroom|readiness|report-issue|join|leave)/, null],
  [/\/batch-sessions\/[^/]+\/classroom/, null],
  [/\/access-health/, null],
  [/\/hpay\//, null],
  [/\/catalog(\/|$|\?)/, "catalog"],
  [/\/me\/home/, "home"],
  [/\/me\/courses|\/me\/progress|\/course\/[^/]+\/(player|detail)/, "courses"],
  [/\/live\/availability|\/me\/live-bookings|\/governance\/policy/, "live"],
  [/\/batches|\/me\/batches|\/me\/batch-sessions/, "batches"],
  [/\/skill-passport|\/assessments|\/certificates/, "passport"],
  [/\/course\/[^/]+\/journey|\/practice-proof/, "journey"],
  [/\/access-plans/, "access"],
  [/\/market-intelligence/, "market"],
  [/\/community-programs/, "community"],
  [/\/opportunit/, "opportunities"],
  [/\/content(\?|$)/, "content"],
];
export function areaForUrl(url) {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  if (!/\/api\/learning\//.test(path)) return null;
  for (const [re, area] of AREAS) if (re.test(path)) return area;
  return null;
}

const upd = (area, patch) => emit({ ...snap, areas: { ...snap.areas, [area]: { pending: 0, since: 0, key: null, ...(snap.areas[area] || {}), ...patch } } });

function begin(area) { const a = snap.areas[area] || {}; upd(area, { pending: (a.pending || 0) + 1, since: a.pending ? a.since : Date.now(), key: null }); }
function end(area, key) { const a = snap.areas[area] || {}; const pending = Math.max(0, (a.pending || 1) - 1); upd(area, { pending, since: pending ? a.since : 0, key: key || (pending ? a.key : null) }); }

async function readKey(res, signedIn) {
  let json = {};
  try { json = await res.clone().json(); } catch { /* not json */ }
  return classifyResult({ ok: res.ok, status: res.status, json }, { online: getConnection().online, signedIn });
}

const NO_BODY = new Set([101, 204, 205, 304]);

// Wrap a fetch-like fn. `opts.signedIn` is read lazily.
export function wrapLearningFetch(rawFetch, opts = {}) {
  return function learnFetch(url, options = {}) {
    const method = String(options.method || "GET").toUpperCase();
    const area = areaForUrl(url);
    const isRead = method === "GET";
    const signedIn = () => (typeof opts.signedIn === "function" ? !!opts.signedIn() : !!opts.signedIn);
    if (!isRead) {
      // WRITE: no timeout of our own, never replayed. Once the request has been handed to the network, a lost connection means
      // the server may or may not have executed it -> "unconfirmed". The ONLY definitive not-saved is "offline, and we did not even
      // attempt the request": in that case rawFetch is never called, so nothing can have reached the server.
      if (getConnection().online === false && /\/api\/learning\//.test(String(url))) {
        const refused = Object.assign(new TypeError("Offline: the request was not sent"), { requestAttempted: false, sent: false, offlineBeforeSend: true });
        emit({ ...snap, write: { key: writeFailureKey("offline", { sent: false }), at: Date.now() } });
        return Promise.reject(refused);
      }
      return rawFetch(url, options).then(async (res) => {
        reportRequest(true);
        if (!/\/api\/learning\//.test(String(url))) return res;
        if (res.ok) { if (snap.write) emit({ ...snap, write: null }); return res; }
        const k = writeFailureKey(await readKey(res, signedIn()));
        if (k && k !== "unavailable") emit({ ...snap, write: { key: k, at: Date.now() } });
        return res;
      }, (err) => {
        reportRequest(false);
        emit({ ...snap, write: { key: writeFailureKey("networkError"), at: Date.now() } }); // a request WAS attempted: unconfirmed
        throw err;
      });
    }
    if (!area) return rawFetch(url, options);
    // READ: one 8 s deadline covers the response headers AND the complete body. The body is read inside the deadline and handed back
    // fully buffered, so a late/never-finishing body can no longer hang a screen after the headers arrived.
    const ctl = new AbortController();
    const caller = options.signal;
    let timedOut = false, callerAborted = false;
    if (caller) { if (caller.aborted) { callerAborted = true; ctl.abort(); } else caller.addEventListener("abort", () => { callerAborted = true; ctl.abort(); }, { once: true }); }
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, TIMING.readTimeoutMs);
    begin(area);
    const fail = (err) => {
      clearTimeout(timer);
      if (callerAborted && !timedOut) { end(area, null); throw err; }
      reportRequest(false);
      end(area, classifyResult({ ok: false, status: 0, timedOut }, { online: getConnection().online, signedIn: signedIn() }));
      throw err;
    };
    return rawFetch(url, { ...options, signal: ctl.signal }).then(async (res) => {
      let out = res;
      if (typeof res.arrayBuffer === "function" && typeof Response !== "undefined" && res instanceof Response) {
        const buf = await res.arrayBuffer(); // rejects with AbortError if the deadline fires mid-body
        out = new Response(NO_BODY.has(res.status) ? null : buf, { status: res.status, statusText: res.statusText, headers: res.headers });
      }
      clearTimeout(timer);
      reportRequest(true);
      end(area, await readKey(out, signedIn()));
      return out;
    }).catch(fail);
  };
}

export function dismissLearnWrite() { if (snap.write) emit({ ...snap, write: null }); }
export function clearLearnArea(area) { if (snap.areas[area]) upd(area, { key: null }); }
