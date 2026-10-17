'use strict';

// Personal/relationship authority adapter. It derives the actor from the
// existing bearer-session resolver and never accepts a client identity value.
function createPersonalScopeAdapter({ getSessionUserFromRequest }) {
  if (typeof getSessionUserFromRequest !== 'function') throw new TypeError('SESSION_RESOLVER_REQUIRED');
  return {
    async viewer(req) {
      const user = await getSessionUserFromRequest(req);
      return user ? { ok: true, actorId: Number(user.id) } : { ok: false, status: 401 };
    },
    async requireOwner(req, ownerId) {
      const view = await this.viewer(req);
      if (!view.ok) return view;
      return Number(ownerId) === view.actorId ? view : { ok: false, status: 403 };
    },
  };
}

module.exports = { createPersonalScopeAdapter };
