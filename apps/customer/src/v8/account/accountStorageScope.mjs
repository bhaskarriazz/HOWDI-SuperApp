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
 */
export function useAccountStorageScope(ctx) {
  const [scope, setScope] = useState(null);
  const [loading, setLoading] = useState(true);
  const activeBoundary = ctx?.sessionBoundary;
  const activeEpoch = ctx?.authEpoch ?? ctx?.sessionEpoch;
  const liveRef = useRef(null);

  useEffect(() => {
    let live = true;
    const mount = { boundary: activeBoundary, epoch: activeEpoch };
    liveRef.current = mount;

    const isCurrent = () => {
      if (!live || liveRef.current !== mount) return false;
      if (!ctx?.user) return false;
      if (typeof ctx?.isCurrentBoundary === "function" && activeBoundary) {
        return Boolean(ctx.isCurrentBoundary(activeBoundary));
      }
      return typeof localStorage !== "undefined" && Boolean(localStorage.getItem("howdiSessionToken"));
    };

    if (!ctx?.user || !isCurrent()) {
      setScope(null);
      setLoading(false);
      return () => {
        live = false;
        liveRef.current = null;
      };
    }

    setScope(null);
    setLoading(true);

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;

    fetchAccountStorageScope(ctx?.api, {
      signal: controller?.signal,
      isCurrentSession: isCurrent,
    })
      .then((resolved) => {
        if (live && liveRef.current === mount && isCurrent()) {
          setScope(resolved);
          setLoading(false);
        }
      })
      .catch(() => {
        if (live && liveRef.current === mount) {
          setScope(null);
          setLoading(false);
        }
      });

    return () => {
      live = false;
      liveRef.current = null;
      controller?.abort();
    };
  }, [activeBoundary, activeEpoch, ctx?.user]);

  const isCurrentSession = () => Boolean(
    scope &&
    ctx?.user &&
    (typeof ctx?.isCurrentBoundary === "function" && activeBoundary
      ? ctx.isCurrentBoundary(activeBoundary)
      : typeof localStorage !== "undefined" && Boolean(localStorage.getItem("howdiSessionToken")))
  );

  return {
    scope,
    loading,
    sessionEpoch: activeEpoch != null ? String(activeEpoch) : (scope ? `s-${scope}` : "s-0"),
    isCurrentSession,
  };
}
