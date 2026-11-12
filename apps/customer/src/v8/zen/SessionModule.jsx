// Scoped to the Shop/Learn completion lane; preserves the existing Zen router and shell.
import { useEffect, useMemo, useRef } from "react";
import { ZenModule, ZPage, ZNote, ZBtn } from "./ZenKit.jsx";
import { moduleSessionKey, moduleSessionReady, sessionRequests } from "./sessionRequest.mjs";

const EMPTY = Object.freeze([]);
const stackScopes = new Map(); // routing metadata only; no credentials, request text or user data

export default function SessionModule({ ctx, area, title, initial, screens, readOnlyPosts = EMPTY }) {
  const scope = moduleSessionKey(ctx); const ready = moduleSessionReady(ctx);
  // A route can contain an inventory object or private form seed from the preceding account.
  // A new identity/session starts at this module's root; fresh shell navigation remounts the host.
  const entryScope = useRef(scope);
  const scoped = useMemo(() => ({ ...sessionRequests(ctx, { readOnlyPosts }), ...(scope !== entryScope.current ? { entry: undefined, entryParams: {}, resume: false } : {}), resume: Boolean(scope === entryScope.current && ctx.resume && stackScopes.get(area) === scope) }), [ctx, readOnlyPosts, area, scope]);
  useEffect(() => { if (ready) stackScopes.set(area, scope); }, [area, scope, ready]);
  if (!ready) return <ZPage title={title}>
    <ZNote kind="lock">{ctx.authPhase === "hydrating" ? "Restoring your session…" : "Your session is changing or unavailable. Sign in again before continuing."}</ZNote>
    {ctx.authPhase !== "hydrating" && <ZBtn full={false} onClick={() => ctx.requireLogin?.()}>Sign in</ZBtn>}
  </ZPage>;
  return <ZenModule key={scope} area={area} initial={initial} ctx={scoped} screens={screens} />;
}
