// MOVE-409 correction: classifies the GET /api/v8/rides/config response into exactly one of four states, so the
// caller can distinguish "preview is on" (ok), "sign in first" (signin, the dock still opens Move for a guest),
// "preview is on but this account has no public @username yet" (need_handle, new — shows an actionable notice
// instead of doing nothing), or "unavailable" (off — covers preview disabled, errors, and any unexpected payload,
// unchanged from before). Pure function, no network or DOM access, so it can be unit-tested without a server.
export function classifyMoveGate(res, body) {
  const ok = !!res?.ok && body?.preview === true && body?.production_gate === "CLOSED";
  if (ok) return "ok";
  const signin = res?.status === 401 && body?.code === "SIGN_IN_REQUIRED";
  if (signin) return "signin";
  const needHandle = res?.status === 409 && body?.code === "NEED_HANDLE";
  if (needHandle) return "need_handle";
  return "off";
}
