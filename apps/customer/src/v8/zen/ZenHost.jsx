// Lazy host for Zen V2 modules. Each module file default-exports a component taking { ctx } and rendering <ZenModule .../>.
// ctx = { apiBase, headers(), user, openArea(area, sub), openAccount(tab), requireLogin(), signOut(), api(path, opts) }
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { zenApi } from "./zenApi.js";
import { zenGuardLeave, zenForgetStacks } from "./ZenKit.jsx";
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
export default function ZenHost({ name, apiBase, getAuthHeaders, user, openArea, openAccount, requireLogin, signOut, openZen, openRoute, entry, entryParams, resume, exit }) {
  const M = MODS[name];
  const accountKey = user?.id ? String(user.id) : "";
  // R1 account boundary: a different account, or sign-out, gets a fresh module (no forms, data or stack from the previous account).
  const seenAccount = useRef(accountKey);
  if (seenAccount.current !== accountKey) { seenAccount.current = accountKey; zenForgetStacks(); }
  // ctx identity must be STABLE across App re-renders: screens key their data effects on `ctx`, and App.jsx re-creates its
  // navigation callbacks every render. Callbacks are delegated through a ref; ctx only changes when the account or API base changes.
  const live = useRef({}); live.current = { getAuthHeaders, openArea, openAccount, requireLogin, signOut, openZen, openRoute, exit, accountKey };
  const ctx = useMemo(() => ({
    apiBase, user, entry, entryParams: entryParams || {}, resume: Boolean(resume), area: name,
    hasExit: Boolean(exit),
    openZen: (...a) => (live.current.openZen ? live.current.openZen(...a) : live.current.openArea?.(a[0])),
    // R3-B R8: leaving the module from a dirty screen asks "Discard changes?" first (App-level navigation re-checks and passes once clean).
    openArea: (...a) => zenGuardLeave(() => live.current.openArea?.(...a)),
    openRoute: (route, item) => zenGuardLeave(() => (live.current.openRoute ? live.current.openRoute(route, item) : undefined)), openAccount: (...a) => zenGuardLeave(() => live.current.openAccount?.(...a)), requireLogin: (...a) => live.current.requireLogin?.(...a), exit: () => live.current.exit?.(),
    // Q-012B: sign-out from a Zen screen opens the existing App confirmation (Log out of HOWDI?), which ends the session and reloads.
    signOut: () => zenGuardLeave(() => live.current.signOut?.()),
    headers: () => (live.current.getAuthHeaders ? live.current.getAuthHeaders() : {}),
    // R1: a context created for one account never sends a request once the signed-in account has changed (nothing leaves the device).
    api: (path, opts = {}) => {
      if ((live.current.accountKey || "") !== accountKey) return Promise.reject(Object.assign(new Error("Your account changed, so nothing was sent. Reopen this screen."), { accountChanged: true, requestAttempted: false, sent: false }));
      return zenApi({ apiBase, getAuthHeaders: live.current.getAuthHeaders }, path, opts);
    },
  }), [apiBase, user, entry, resume, name, Boolean(exit), accountKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!M) return null;
  return <Suspense fallback={null}><M key={accountKey || "guest"} ctx={ctx} /></Suspense>;
}

// Deep-link host: `#zenmod=shop&zen=SH03` renders that module over the current page (used for review + tests).
export function ZenHashHost(props) {
  const read = () => (/zenmod=([a-z]+)/.exec(window.location.hash || "") || [])[1] || "";
  const [name, setName] = useState(read);
  useEffect(() => { const h = () => setName(read()); window.addEventListener("hashchange", h); return () => window.removeEventListener("hashchange", h); }, []);
  return name && ZEN_MODULES.includes(name) ? <ZenHost key={name} name={name} {...props} /> : null;
}
