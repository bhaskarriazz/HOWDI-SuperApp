import { moduleSessionKey } from "../../sessionRequest.mjs";

// Boost form data is transient, memory-only, and bound to the exact HOWDI account session.
export function boostDraftScope(ctx) {
  const owner = ctx?.user?.id ?? ctx?.user?.public_username ?? "guest";
  return `${owner}:${moduleSessionKey(ctx)}`;
}

export function createBoostDraftStore() {
  const drafts = new Map();
  let activeScope = null;
  const activate = (scope) => {
    if (activeScope !== scope) {
      drafts.clear();
      activeScope = scope;
    }
  };
  return {
    read(scope, createFresh) {
      activate(scope);
      if (!drafts.has(scope)) drafts.set(scope, createFresh());
      return drafts.get(scope);
    },
    update(scope, patch, createFresh) {
      activate(scope);
      const current = drafts.has(scope) ? drafts.get(scope) : createFresh();
      const next = { ...current, ...patch };
      drafts.set(scope, next);
      return next;
    },
    reset(scope, createFresh) {
      activate(scope);
      const next = createFresh();
      drafts.set(scope, next);
      return next;
    },
    clear(scope) {
      if (scope === activeScope) { drafts.clear(); activeScope = null; }
      else drafts.delete(scope);
    },
  };
}
