// Q-012A: reading a caller capability that the server states. Prepared for the contract requested from Codex Main
// (docs/handoffs/Q012A-P1-SCOPE-AND-STR001-CORRECTIONS.md, Q012A-CAPABILITY-CONTRACT-REQUEST.md):
//   GET /api/v8/org/spaces → each space carries `capabilities: { "<capability code>": true | false }` for the signed-in caller.
//   GET /api/v8/org/branches → `can_manage: true | false` for the caller (structure.manage).
// Rules: only an explicit `true` from the server grants. Missing, malformed or inherited values are false. A role or role label is
// never read here, so there is no frontend role mapping. The server still refuses every action; this only decides what is shown.
const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

/** True only when the server's `capabilities` map on this space says `code: true`. */
export function capabilityFor(space, code) {
  if (!plain(space) || typeof code !== "string" || !code) return false;
  const caps = space.capabilities;
  return plain(caps) && Object.hasOwn(caps, code) && caps[code] === true;
}

/** STR-001: true only when the branches response says `can_manage: true`. */
export function canManageBranches(response) {
  return plain(response) && Object.hasOwn(response, "can_manage") && response.can_manage === true;
}
