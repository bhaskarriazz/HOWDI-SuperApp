"use strict";

// Shared dispatcher adapter: an Admin route must not fall through to its
// handler when the route-gate wiring is absent or authorization evaluation fails.
async function requireAdminRouteGate({ adminStaff, req, res, pathname, session, sendJSON }) {
  const unavailable = () => sendJSON(res, 503, {
    status: "error",
    code: "ADMIN_AUTHZ_UNAVAILABLE",
    message: "Admin authorization is temporarily unavailable.",
  });
  if (!adminStaff || typeof adminStaff.routeGate !== "function") {
    unavailable();
    return false;
  }
  try {
    return (await adminStaff.routeGate(req, res, pathname, session)) === true;
  } catch {
    unavailable();
    return false;
  }
}

module.exports = { requireAdminRouteGate };
