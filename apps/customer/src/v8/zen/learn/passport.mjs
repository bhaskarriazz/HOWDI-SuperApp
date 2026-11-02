// Skill Passport view model. Pure (no React, no network): built only from what the signed-in learner's own account returns.
//   me    = GET /api/v8/learn/me            -> { active:[course cards], completed:[...] }
//   certs = GET /api/v8/learn/certificates  -> { certificates:[{ number, course, issued_at, status:'valid'|'revoked' }] }
// Skills earned = valid certificates only; a revoked certificate is listed as revoked and never counted as a skill.
export function passportView(me, certs) {
  const list = Array.isArray(certs?.certificates) ? certs.certificates.filter((c) => c && c.number && c.course) : [];
  const valid = list.filter((c) => c.status === "valid"), revoked = list.filter((c) => c.status !== "valid");
  const earned = new Set(valid.map((c) => c.course));
  const inProgress = (Array.isArray(me?.active) ? me.active : []).filter((c) => c && c.title && !earned.has(c.title));
  return { skills: valid, inProgress, certificates: [...valid, ...revoked], revokedCount: revoked.length, empty: !list.length && !inProgress.length };
}
