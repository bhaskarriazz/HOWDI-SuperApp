// Account-private Connect state is stored together with the scope it was written under and read back only under the
// CURRENT scope. Visibility is decided during render from (stored scope, current scope), never by a later effect, so a
// previous session's rows cannot appear in the first committed frame of a new session.
import { useCallback, useRef, useState } from "react";

export const ANON_SCOPE = "anon";

// Scope of the current render: the host boundary for a signed-in user; the anonymous scope for a fully signed-out view;
// null (fail closed, nothing visible) for any mismatch such as a user without a boundary or a boundary without a user.
export function scopeOf(boundary, user) {
  if (boundary) return user ? boundary : null;
  return user ? null : ANON_SCOPE;
}

// A slot is { scope, v }. Its value is visible only when written under the same, non-null scope; otherwise the empty initial value.
export function visibleScoped(slot, scope, initial) {
  return scope !== null && slot && slot.scope === scope ? slot.v : initial;
}

// Writer: stamps the result with the scope it was produced under. Updater functions only ever see same-scope prior values.
export function nextScoped(slot, scope, update, initial) {
  const base = visibleScoped(slot, scope, initial);
  return { scope, v: typeof update === "function" ? update(base) : update };
}

// A transient per-scope flag, for "this form's submit is in flight". Stamped and read like account-private state, so a
// request pending in one scope never disables the next scope's form; and when the scope changes the flag is dropped
// during that first render, so a request the fence will never settle cannot leave the form stuck on "Saving…" when its
// own scope is opened again.
export function useScopedFlag(scope) {
  const [slot, setSlot] = useState({ scope, v: false });
  const prev = useRef(scope);
  if (prev.current !== scope) { prev.current = scope; setSlot({ scope, v: false }); }
  const set = useCallback((v) => { const s = scope; setSlot({ scope: s, v: v === true }); }, [scope]);
  return [visibleScoped(slot, scope, false) === true, set];
}

// Drop-in replacement for useState for account-private state. `initial` must be a stable (module-level) value.
export function useScopedState(scope, initial) {
  const [slot, setSlot] = useState({ scope, v: initial });
  const scopeRef = useRef(scope); scopeRef.current = scope;
  const set = useCallback((update) => { const s = scopeRef.current; setSlot((prev) => nextScoped(prev, s, update, initial)); }, [initial]);
  return [visibleScoped(slot, scope, initial), set];
}
