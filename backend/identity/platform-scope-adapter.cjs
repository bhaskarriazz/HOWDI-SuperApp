'use strict';

// Platform/system authority adapter. It wraps the existing persistent Admin
// session authority and deliberately does not consult users, organizations,
// memberships, roles, or client selectors.
function createPlatformScopeAdapter({ getAdminSessionFromRequest }) {
  if (typeof getAdminSessionFromRequest !== 'function') throw new TypeError('ADMIN_SESSION_RESOLVER_REQUIRED');
  return {
    async authorize(req) {
      const session = await getAdminSessionFromRequest(req);
      return session ? { ok: true, scope: 'PLATFORM/SYSTEM', session } : { ok: false, status: 401 };
    },
  };
}

module.exports = { createPlatformScopeAdapter };
