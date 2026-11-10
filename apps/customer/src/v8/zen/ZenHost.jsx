// Lazy host for Zen V2 modules. Each module file default-exports a component taking { ctx } and rendering <ZenModule .../>.
// ctx = { apiBase, headers(), user, openArea(area, sub), openAccount(tab), requireLogin(), api(path, opts) }
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { zenApi } from "./zenApi.js";
import { zenGuardLeave } from "./ZenKit.jsx";
const MODS = {
  home: lazy(() => import("./home/ZenHome.jsx")),
  shop: lazy(() => import("./shop/ZenShop.jsx")),
  move: lazy(() => import("./move/ZenMove.jsx")),
  work: lazy(() => import("./work/ZenWork.jsx")),
  learn: lazy(() => import("./learn/ZenLearn.jsx")),
  spark: lazy(() => import("./spark/ZenSpark.jsx")),
  roles: lazy(() => import("./roles/ZenRoles.jsx")),
};
export const ZEN_MODULES = Object.keys(MODS);
export default function ZenHost({ name, apiBase, getAuthHeaders, user, openArea, openAccount, requireLogin, openZen, openRoute, signOut, entry, entryParams, resume, exit, authPhase, sessionBoundary, authEpoch, authReason, isCurrentBoundary }) {
  const M = MODS[name];
  // ctx identity must be STABLE across App re-renders: screens key their data effects on `ctx`, and App.jsx re-creates its
  // navigation callbacks every render. Callbacks are delegated through a ref; ctx only changes when the account or API base changes.
  const live = useRef({}); live.current = { getAuthHeaders, openArea, openAccount, requireLogin, openZen, openRoute, signOut, exit, authPhase, sessionBoundary, authEpoch, authReason, isCurrentBoundary, isLive: true };
  useEffect(() => {
    return () => {
      live.current.isLive = false;
      live.current.sessionBoundary = null;
      live.current.authPhase = "unmounted";
      live.current.isCurrentBoundary = () => false;
    };
  }, []);
  const ctx = useMemo(() => {
    const originPhase = authPhase;
    const originBoundary = sessionBoundary;
    const originEpoch = authEpoch;
    const originReason = authReason;
    return {
      apiBase, user, entry, entryParams: entryParams || {}, resume: Boolean(resume), area: name,
      hasExit: Boolean(exit),
      openZen: (...a) => (live.current.openZen ? live.current.openZen(...a) : live.current.openArea?.(a[0])),
      // R3-B R8: leaving the module from a dirty screen asks "Discard changes?" first (App-level navigation re-checks and passes once clean).
      openArea: (...a) => zenGuardLeave(() => live.current.openArea?.(...a)),
      openRoute: (route, item) => zenGuardLeave(() => (live.current.openRoute ? live.current.openRoute(route, item) : undefined)), openAccount: (...a) => zenGuardLeave(() => live.current.openAccount?.(...a)), requireLogin: (...a) => live.current.requireLogin?.(...a), exit: () => live.current.exit?.(),
      headers: () => (live.current.getAuthHeaders ? live.current.getAuthHeaders() : {}),
      api: (path, opts = {}) => zenApi({ apiBase, getAuthHeaders: live.current.getAuthHeaders }, path, opts),
      // Synchronous pre-dispatch fence on signOut: immediately invalidates live instance before async revocation
      signOut: async () => {
        live.current.isLive = false;
        live.current.sessionBoundary = null;
        live.current.authPhase = "signed_out";
        live.current.isCurrentBoundary = () => false;
        return live.current.signOut ? live.current.signOut() : Promise.resolve(false);
      },
      // Immutable caller-origin snapshot properties:
      authPhase: originPhase,
      sessionBoundary: originBoundary,
      authEpoch: originEpoch,
      authReason: originReason,
      callerOrigin: Object.freeze({ phase: originPhase, boundary: originBoundary, epoch: originEpoch, reason: originReason }),
      // Live host-backed validation: verifies that THIS ctx's origin boundary is STILL the live host boundary
      isCurrentBoundary: (b) => {
        if (!live.current.isLive) return false;
        if (!originBoundary || b !== originBoundary) return false;
        return live.current.isCurrentBoundary
          ? live.current.isCurrentBoundary(b)
          : Boolean(b && live.current.sessionBoundary && b === live.current.sessionBoundary);
      },
      isConfirmedGuest: () => Boolean(live.current.isLive && originPhase === "signed_out" && (originReason === "initial" || originReason === "logout")),
      isLiveInstance: () => Boolean(live.current.isLive && originBoundary && live.current.sessionBoundary === originBoundary),
    };
  }, [apiBase, user, entry, resume, name, Boolean(exit), sessionBoundary, authEpoch]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!M) return null;
  return <Suspense fallback={null}><M ctx={ctx} /></Suspense>;
}

// Deep-link host: `#zenmod=shop&zen=SH03` renders that module over the current page (used for review + tests).
export function ZenHashHost(props) {
  const read = () => (/zenmod=([a-z]+)/.exec(window.location.hash || "") || [])[1] || "";
  const [name, setName] = useState(read);
  useEffect(() => { const h = () => setName(read()); window.addEventListener("hashchange", h); return () => window.removeEventListener("hashchange", h); }, []);
  return name && ZEN_MODULES.includes(name) ? <ZenHost key={name} name={name} {...props} /> : null;
}
