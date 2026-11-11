// Move API failures must fail closed. Only explicit preview-disabled/unconfigured
// responses (never an arbitrary 404 or a transport failure) may render the safe demo.
const DEMO_CODES = new Set(["PREVIEW_DISABLED", "MOVE_PREVIEW_UNCONFIGURED"]);

export function classifyMoveFailure(error) {
  const status = Number(error?.status ?? error?.response?.status);
  const code = String(error?.code ?? error?.json?.code ?? error?.response?.data?.code ?? "").trim();
  if (status === 404 && DEMO_CODES.has(code)) {
    return { kind: "demo", message: "Preview mode — live matching and booking disabled" };
  }
  if (status === 401 || status === 403) {
    return { kind: "error", message: "Sign in again to use Move. Your session could not be authorized." };
  }
  if (status === 429) {
    return { kind: "error", message: "Move requests are temporarily limited. Please retry later." };
  }
  if (Number.isInteger(status) && status >= 500) {
    return { kind: "error", message: "Move service is temporarily unavailable (server error). Please retry later." };
  }
  if (!Number.isInteger(status) || status <= 0) {
    return { kind: "error", message: "Could not connect to Move. Check your connection and retry." };
  }
  return { kind: "error", message: "Move is unavailable right now. Please retry." };
}
