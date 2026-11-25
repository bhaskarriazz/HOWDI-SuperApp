// Customer storage scope consumer (Codex handoff docs/HOWDI-CUSTOMER-STORAGE-SCOPE-HANDOFF.md)
// Consumes GET /api/me/identity/storage-scope.
// Uses opaque namespace: hs1.<43 base64url characters>.
// Derives NO storage keys from handles, usernames, raw IDs, or tokens.
// Fails closed on missing/invalid scope, logout, switch, or boundary rotation.

import { useEffect, useRef, useState } from "react";

export const STORAGE_SCOPE_ROUTE = "/api/me/identity/storage-scope";
export const STORAGE_SCOPE_FORMAT = /^hs1\.[A-Za-z0-9_-]{43}$/;

/**
 * Validates whether a value is a valid server-minted storage scope.
 */
export function isValidStorageScope(value) {
  return typeof value === "string" && STORAGE_SCOPE_FORMAT.test(value);
}

/**
 * Direct async fetch for the authenticated storage scope.
 * Aborts cleanly on signal, checks isCurrentSession before and after fetch.
 */
export async function fetchAccountStorageScope(api, { signal, isCurrentSession } = {}) {
  if (typeof api !== "function") return null;
  if (typeof isCurrentSession === "function" && !isCurrentSession()) return null;

  try {
    const res = await api(STORAGE_SCOPE_ROUTE, {
      method: "GET",
      cache: "no-store",
      signal,
    });
    if (typeof isCurrentSession === "function" && !isCurrentSession()) return null;
    if (res?.status === "success" && isValidStorageScope(res?.storage_scope)) {
      return res.storage_scope;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * React hook managing the authenticated storage scope lifecycle for My Time and Walking.
 * Synchronously resets to null on session boundary / epoch change or logout.
 * Guarantees that on an Account A -> B -> A transition:
 * - First render cannot expose or operate on a previous account's cached scope.
 * - Stale async settlements from earlier generations are rejected.
 */
export function useAccountStorageScope(ctx) {
  const activeBoundary = ctx?.sessionBoundary;
  const activeEpoch = ctx?.authEpoch ?? ctx?.sessionEpoch;
  const userKey = ctx?.user ? String(ctx.user.public_username || ctx.user.id || "") : "";
  const sessionToken = (typeof localStorage !== "undefined" ? localStorage.getItem("howdiSessionToken") : null) || "";
  const currentKey = (ctx?.user && sessionToken) ? `${activeBoundary || ""}:${activeEpoch || ""}:${userKey}:${sessionToken}` : null;

  // Stored state tracks the exact sessionKey for which scope was resolved
  const [state, setState] = useState({ sessionKey: null, scope: null, loading: Boolean(currentKey) });
  const liveRef = useRef(null);
  const generationRef = useRef(0);

  // Synchronous render-time boundary check:
  // If currentKey does not match the sessionKey in state (such as during the very first render frame
  // of an Account A -> B transition), effectiveScope is strictly null. No cached scope leaks.
  const isMatch = Boolean(currentKey && state.sessionKey === currentKey);
  const effectiveScope = isMatch ? state.scope : null;
  const effectiveLoading = currentKey ? (!isMatch || state.loading) : false;

  useEffect(() => {
    generationRef.current += 1;
    const thisGen = generationRef.current;
    let live = true;
    const mount = { boundary: activeBoundary, epoch: activeEpoch, key: currentKey, gen: thisGen };
    liveRef.current = mount;

    const isCurrent = () => {
      if (!live || liveRef.current !== mount || generationRef.current !== thisGen) return false;
      if (!ctx?.user) return false;
      if (typeof ctx?.isCurrentBoundary === "function" && activeBoundary) {
        return Boolean(ctx.isCurrentBoundary(activeBoundary));
      }
      return typeof localStorage !== "undefined" && Boolean(localStorage.getItem("howdiSessionToken"));
    };

    if (!currentKey || !isCurrent()) {
      setState({ sessionKey: null, scope: null, loading: false });
      return () => {
        live = false;
        liveRef.current = null;
      };
    }

    setState({ sessionKey: currentKey, scope: null, loading: true });

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;

    fetchAccountStorageScope(ctx?.api, {
      signal: controller?.signal,
      isCurrentSession: isCurrent,
    })
      .then((resolved) => {
        if (live && liveRef.current === mount && generationRef.current === thisGen && isCurrent()) {
          setState({ sessionKey: currentKey, scope: resolved, loading: false });
        }
      })
      .catch(() => {
        if (live && liveRef.current === mount && generationRef.current === thisGen) {
          setState({ sessionKey: currentKey, scope: null, loading: false });
        }
      });

    return () => {
      live = false;
      liveRef.current = null;
      controller?.abort();
    };
  }, [currentKey, ctx?.user]);

  const isCurrentSession = () => Boolean(
    effectiveScope &&
    ctx?.user &&
    currentKey &&
    (typeof ctx?.isCurrentBoundary === "function" && activeBoundary
      ? ctx.isCurrentBoundary(activeBoundary)
      : typeof localStorage !== "undefined" && Boolean(localStorage.getItem("howdiSessionToken")))
  );

  return {
    scope: effectiveScope,
    loading: effectiveLoading,
    sessionEpoch: activeEpoch != null ? String(activeEpoch) : (effectiveScope ? `s-${effectiveScope}` : "s-0"),
    isCurrentSession,
  };
}
