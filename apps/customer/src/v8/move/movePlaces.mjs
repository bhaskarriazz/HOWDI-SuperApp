// MOVE-ADDR-01 — read-only adapter from the HOWDI address book to Move's "saved places" (founder + Codex ruling 2026-10-13).
//
// Move used to read GET /api/v8/shop/addresses, which no longer exists (every /api/v8/shop path is refused). The saved
// places now come from the existing, session-authenticated GET /api/addresses/me. Only the approved fields cross over:
//   addresses → items · id → key (an opaque digest of the id, never the id itself) · label → name ·
//   address_line1 → line1 · address_line2 → line2 · landmark · city · state
// Phone numbers, recipient names, pincode, country, flags, timestamps and every other field are dropped here, so the
// screen's DTO never holds them. Pure mapping plus one GET; no writes, no caching, no new endpoint.
export const MOVE_PLACES_PATH = '/api/addresses/me';
export const PLACES_ERROR = 'Saved addresses could not be loaded.';

const text = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// Deterministic, non-reversible list key (two FNV-1a rounds over the id); the raw address id never reaches the DTO.
function fnv1a(str, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
export function placeKey(id, index) {
  const s = text(id, 128);
  return s ? `ADR-${fnv1a(s, 0x811c9dc5)}${fnv1a(s, 0x1b873593)}`.toUpperCase() : `ADR-INDEX-${index}`;
}

export function mapAddressesToPlaces(json) {
  const rows = Array.isArray(json?.addresses) ? json.addresses : [];
  return rows.filter((a) => a && typeof a === 'object').map((a, index) => ({
    key: placeKey(a.id, index),
    name: text(a.label, 50) || 'Saved address',
    line1: text(a.address_line1, 300),
    line2: text(a.address_line2, 300),
    landmark: text(a.landmark, 150),
    city: text(a.city, 100),
    state: text(a.state, 100),
  }));
}

// api(method, path) is the Move screen's existing helper: { ok, status, json }. Error and expired-session (401) states keep
// the server's message when there is one, exactly as the screen did before.
export async function loadMovePlaces(api) {
  const r = await api('GET', MOVE_PLACES_PATH);
  if (r && r.ok) return { ok: true, items: mapAddressesToPlaces(r.json), error: '' };
  const message = r && r.json && typeof r.json.message === 'string' && r.json.message.trim() ? r.json.message : PLACES_ERROR;
  return { ok: false, items: [], error: message };
}

// ---- Saved-places state (Codex corrections 2 and 3, 2026-10-13/14). Pure reducer so the rules are testable without React:
//   * a failed refresh — 401/expired session, network, anything — CLEARS the list (no stale shortcuts) and keeps the message;
//   * every refresh carries a sequence number; a result whose sequence is not the latest is ignored (out-of-order responses
//     cannot restore an older list);
//   * every refresh carries the session boundary it was issued under (see createSessionBoundary); a result for another
//     boundary is ignored, and starting a refresh under a different boundary clears the previous list immediately;
//   * no boundary (no authenticated session) fails closed: nothing is loaded and nothing previous is retained.
// Loading / empty / error / expired-session rendering is unchanged: the screen reads items, loading and error as before.
export const INITIAL_PLACES = Object.freeze({ items: [], loading: true, error: '', seq: 0, account: null });
export const PLACES_NO_SESSION = 'Sign in again to see your saved addresses.';

export function placesReducer(state, action) {
  switch (action && action.type) {
    case 'start': {
      const sameAccount = state.account === null || action.account === state.account;
      return { items: sameAccount ? state.items : [], loading: true, error: sameAccount ? state.error : '', seq: action.seq, account: action.account };
    }
    case 'result': {
      if (action.seq !== state.seq || action.account !== state.account) return state; // stale or another session's answer
      if (action.ok) return { ...state, items: Array.isArray(action.items) ? action.items : [], loading: false, error: '' };
      return { ...state, items: [], loading: false, error: action.error || PLACES_ERROR };
    }
    case 'account':
      return action.account === state.account ? state : { ...INITIAL_PLACES, account: action.account };
    default:
      return state;
  }
}

// ---- Session boundary (Codex correction 3). What identifies the authenticated account on the client?
// By design (Stage 2B security fix) no auth response carries an account identifier: login, OTP and /api/profile/me return
// name, email, phone, a nullable public_username, role and status — nothing stable, nothing server-issued. Usernames may be
// absent or collide, so they can never be the boundary. The one server-verified identity the client holds is the
// authenticated session itself: the Bearer token the app stores on login and removes on logout/expiry, which the server
// binds to exactly one account and replaces on every sign-in. The boundary is therefore derived from that session:
//   * digest  — a non-reversible 64-bit digest of the token (two FNV-1a rounds). The token itself never enters state, props,
//               the DTO or any output; a digest of a high-entropy random token cannot be turned back into a credential.
//   * generation — an in-memory counter that advances every time the observed session changes (login, logout, replacement),
//               so even a repeated token value yields a new boundary and a late answer from the previous session is foreign.
//   * no session (no header, no Bearer token, malformed header) → null → the screen fails closed.
// Two accounts can never share a session token, so distinct accounts always have distinct boundaries — with or without
// usernames, colliding or not. Replacing the session of the same account also changes the boundary (the conservative side).
const BEARER = /^Bearer\s+(\S+)\s*$/i;
export function sessionDigestOf(getAuthHeaders) {
  let headers = null;
  try { headers = typeof getAuthHeaders === 'function' ? getAuthHeaders() : getAuthHeaders; } catch { return null; }
  const auth = headers && typeof headers === 'object' ? (headers.Authorization ?? headers.authorization) : null;
  const m = typeof auth === 'string' ? auth.match(BEARER) : null;
  if (!m || m[1].length < 16) return null; // no authenticated session, or not a credential this app issues
  return `${fnv1a(m[1], 0x811c9dc5)}${fnv1a(m[1], 0x1b873593)}`;
}
// createSessionBoundary(getAuthHeaders) → current(): string | null. Owned by the screen's parent; pure apart from its counter.
export function createSessionBoundary(getAuthHeaders) {
  let lastDigest; let generation = 0; let key = null;
  return function current() {
    const digest = sessionDigestOf(getAuthHeaders);
    if (digest !== lastDigest) { generation += 1; lastDigest = digest; key = digest ? `SES-${generation}-${digest}` : null; }
    return key;
  };
}
export const NO_SESSION_BOUNDARY = () => null; // default when a parent passes nothing: fail closed

// One refresh under the current boundary: take the next sequence number, announce it, load, and report with the same
// sequence and boundary so the reducer can tell a late or foreign answer from the current one. If there is no boundary
// nothing is fetched (fail closed). If the boundary changed while the request was in flight, the answer is discarded
// (it belongs to the previous session) and one fresh refresh is issued for the new boundary.
export async function refreshPlaces({ api, dispatch, seqRef, boundary, _retry = false }) {
  const getBoundary = typeof boundary === 'function' ? boundary : NO_SESSION_BOUNDARY;
  const account = getBoundary();
  const seq = (seqRef.current = (Number(seqRef.current) || 0) + 1);
  dispatch({ type: 'start', seq, account });
  if (!account) { dispatch({ type: 'result', seq, account, ok: false, items: [], error: PLACES_NO_SESSION }); return seq; }
  const r = await loadMovePlaces(api);
  const now = getBoundary();
  if (now !== account) {
    dispatch({ type: 'account', account: now }); // the answer belongs to the session that issued it; drop it
    if (!_retry && seq === seqRef.current) return refreshPlaces({ api, dispatch, seqRef, boundary, _retry: true });
    return seq;
  }
  dispatch({ type: 'result', seq, account, ok: r.ok, items: r.items, error: r.error });
  return seq;
}

// ---- Render-facing projection (Codex correction 4, 2026-10-14). React commits a render BEFORE passive effects run, so a
// screen that read its list straight from the reducer state could show the previous session's addresses for one committed
// render after the boundary changed: the effect that reloads (and whose `start` clears) runs only after that commit. The
// screen must therefore never read items from state alone. It reads them through visiblePlaces(state, boundary),
// synchronously, in render, before the shortcut chips or any address text are derived:
//   * no boundary (signed out / cannot be established) → nothing visible, fail closed, with the sign-in message;
//   * state recorded under a different boundary, or under none yet → nothing visible, loading — only a refresh issued for
//     the current boundary can fill it (the reducer ignores results for any other boundary);
//   * state recorded under exactly the current boundary → that state, as loaded for it.
// Pure: same inputs, same output; nothing asynchronous and no effect is involved.
export function visiblePlaces(state, boundary) {
  if (!boundary) return { items: [], loading: false, error: PLACES_NO_SESSION, current: false };
  if (!state || state.account !== boundary) return { items: [], loading: true, error: '', current: false };
  return { items: Array.isArray(state.items) ? state.items : [], loading: !!state.loading, error: state.error || '', current: true };
}
