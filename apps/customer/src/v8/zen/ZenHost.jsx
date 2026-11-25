// Lazy host for Zen V2 modules. Each module file default-exports a component taking { ctx } and rendering <ZenModule .../>.
// ctx = { apiBase, headers(), user, openArea(area, sub), openAccount(tab), requireLogin(), api(path, opts) }
import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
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
// Preload the home module eagerly so the first My HOWDI click is instant (no blank Suspense window).
// import() is idempotent — Vite/webpack caches the chunk after the first call.
import("./home/ZenHome.jsx").catch(() => {});

class MoveModuleBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return <main role="alert" aria-live="assertive" className="zen-host" data-zen-area="move">
      <section className="zen-host-error">
        <h1>Move couldn’t load</h1>
        <p>Your session is unchanged. Reload the page to try loading Move again.</p>
        <button type="button" onClick={() => window.location.reload()}>Reload Move</button>
      </section>
    </main>;
  }
}

function MoveModuleLoading() {
  return <main role="status" aria-live="polite" className="zen-host" data-zen-area="move">Loading Move…</main>;
}
function HomeModuleLoading() {
  return <main role="status" aria-live="polite" className="zen-host" data-zen-area="home" />;
}
export const ZEN_MODULES = Object.keys(MODS);
export default function ZenHost({ name, apiBase, getAuthHeaders, user, openArea, openAccount, requireLogin, openZen, openThemeStudio, openRoute, signOut, entry, entryParams, resume, exit, authPhase, sessionBoundary, authEpoch, authReason, isCurrentBoundary, isGuestRevoked, openProfileEditor }) {
  const M = MODS[name];
  // ctx identity must be STABLE across App re-renders: screens key their data effects on `ctx`, and App.jsx re-creates its
  // navigation callbacks every render. Callbacks are delegated through a ref; ctx only changes when the account or API base changes.
  const live = useRef({
    pendingLogoutEpoch: null,
    revokedBoundaries: new Set(),
  });

  // 4. Guest after logout: when host transitions to a new epoch (logout completed), clear pendingLogoutEpoch
  if (live.current.pendingLogoutEpoch !== null && authEpoch !== live.current.pendingLogoutEpoch) {
    live.current.pendingLogoutEpoch = null;
  }

  // Pending logout fence: if a signOut() occurred for this authEpoch, do not revive isLive:true on parent rerender
  const isRevoked = live.current.pendingLogoutEpoch !== null && live.current.pendingLogoutEpoch === authEpoch;
  const isLive = !isRevoked;

  live.current = {
    ...live.current,
    getAuthHeaders, openArea, openAccount, requireLogin, openZen, openThemeStudio, openRoute, signOut, exit, openProfileEditor,
    authPhase: isRevoked ? "signed_out" : authPhase,
    sessionBoundary: isRevoked ? null : sessionBoundary,
    authEpoch,
    authReason,
    isCurrentBoundary,
    isGuestRevoked,
    isLive,
  };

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
      openThemeStudio: (...a) => live.current.openThemeStudio?.(...a),
      // R3-B R8: leaving the module from a dirty screen asks "Discard changes?" first (App-level navigation re-checks and passes once clean).
      openArea: (...a) => zenGuardLeave(() => live.current.openArea?.(...a)),
      openRoute: (route, item) => zenGuardLeave(() => (live.current.openRoute ? live.current.openRoute(route, item) : undefined)), openAccount: (...a) => zenGuardLeave(() => live.current.openAccount?.(...a)), openProfileEditor: (...a) => live.current.openProfileEditor?.(...a), requireLogin: (...a) => live.current.requireLogin?.(...a), exit: () => live.current.exit?.(),
      headers: () => (live.current.getAuthHeaders ? live.current.getAuthHeaders() : {}),
      api: (path, opts = {}) => zenApi({ apiBase, getAuthHeaders: live.current.getAuthHeaders }, path, opts),
      // Synchronous pre-dispatch fence on signOut: immediately invalidates live instance before async revocation
      signOut: async () => {
        live.current.pendingLogoutEpoch = originEpoch;
        if (originBoundary) live.current.revokedBoundaries.add(originBoundary);
        live.current.isLive = false;
        live.current.sessionBoundary = null;
        live.current.authPhase = "signed_out";
        live.current.isCurrentBoundary = () => false;
        return live.current.signOut ? live.current.signOut() : Promise.resolve(false);
      },
      // Immutable caller-origin snapshot properties with live getters:
      get authPhase() { return live.current.authPhase || originPhase; },
      get sessionBoundary() { return live.current.sessionBoundary || originBoundary; },
      get authEpoch() { return live.current.authEpoch ?? originEpoch; },
      authReason: originReason,
      callerOrigin: Object.freeze({ phase: originPhase, boundary: originBoundary, epoch: originEpoch, reason: originReason }),
      // Live host-backed validation: verifies that THIS ctx's origin boundary is STILL the live host boundary
      isCurrentBoundary: (b) => {
        if (!live.current.isLive) return false;
        const curEpoch = live.current.authEpoch ?? originEpoch;
        if (live.current.pendingLogoutEpoch !== null && live.current.pendingLogoutEpoch === curEpoch) return false;
        const curBoundary = live.current.sessionBoundary || originBoundary;
        if (!curBoundary || b !== curBoundary) return false;
        if (live.current.revokedBoundaries.has(b)) return false;
        try {
          return typeof live.current.isCurrentBoundary === "function"
            ? Boolean(live.current.isCurrentBoundary(b))
            : Boolean(b && curBoundary && b === curBoundary);
        } catch {
          return false;
        }
      },
      isConfirmedGuest: () => Boolean(
        live.current.isLive &&
        (live.current.pendingLogoutEpoch === null || live.current.pendingLogoutEpoch !== originEpoch) &&
        originPhase === "signed_out" &&
        (originReason === "initial" || originReason === "logout") &&
        originPhase !== "invalid" &&
        live.current.authPhase !== "invalid"
      ),
      isLiveGuest: () => Boolean(
        live.current.isLive &&
        (live.current.pendingLogoutEpoch === null || live.current.pendingLogoutEpoch !== originEpoch) &&
        !(live.current.isGuestRevoked && live.current.isGuestRevoked()) &&
        originPhase === "signed_out" &&
        live.current.authPhase === "signed_out" &&
        live.current.authEpoch === originEpoch &&
        (live.current.authReason === "initial" || live.current.authReason === "logout") &&
        originPhase !== "invalid" &&
        live.current.authPhase !== "invalid"
      ),
      get authConfirmedGuest() {
        return Boolean(
          live.current.isLive &&
          (live.current.pendingLogoutEpoch === null || live.current.pendingLogoutEpoch !== originEpoch) &&
          originPhase === "signed_out" &&
          (originReason === "initial" || originReason === "logout") &&
          originPhase !== "invalid" &&
          live.current.authPhase !== "invalid"
        );
      },
      get authLiveGuest() {
        return Boolean(
          live.current.isLive &&
          (live.current.pendingLogoutEpoch === null || live.current.pendingLogoutEpoch !== originEpoch) &&
          !(live.current.isGuestRevoked && live.current.isGuestRevoked()) &&
          originPhase === "signed_out" &&
          live.current.authPhase === "signed_out" &&
          live.current.authEpoch === originEpoch &&
          (live.current.authReason === "initial" || live.current.authReason === "logout") &&
          originPhase !== "invalid" &&
          live.current.authPhase !== "invalid"
        );
      },
      isLiveInstance: () => Boolean(
        live.current.isLive &&
        (live.current.pendingLogoutEpoch === null || live.current.pendingLogoutEpoch !== originEpoch) &&
        originBoundary &&
        !live.current.revokedBoundaries.has(originBoundary) &&
        live.current.sessionBoundary === originBoundary &&
        live.current.authPhase === "signed_in"
      ),
    };
  }, [apiBase, user, entry, resume, name, Boolean(exit), sessionBoundary, authEpoch]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!M) return null;
  const fallback = name === "move" ? <MoveModuleLoading /> : name === "home" ? <HomeModuleLoading /> : null;
  const module = <Suspense fallback={fallback}><M ctx={ctx} /></Suspense>;
  return name === "move" ? <MoveModuleBoundary>{module}</MoveModuleBoundary> : module;
}

// Deep-link host: `#zenmod=shop&zen=SH03` renders that module over the current page (used for review + tests).
export function ZenHashHost(props) {
  const read = () => (/zenmod=([a-z]+)/.exec(window.location.hash || "") || [])[1] || "";
  const [name, setName] = useState(read);
  useEffect(() => { const h = () => setName(read()); window.addEventListener("hashchange", h); return () => window.removeEventListener("hashchange", h); }, []);
  return name && ZEN_MODULES.includes(name) ? <ZenHost key={name} name={name} {...props} /> : null;
}
