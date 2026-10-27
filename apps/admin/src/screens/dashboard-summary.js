const DISPLAY_LIMIT = 100;

export function serviceState(state) {
  if (state?.kind === "ok") return "Connected";
  if (state?.kind === "denied") return "No access";
  if (state?.kind === "loading") return "Checking";
  if (state?.kind === "unavailable" || state?.kind === "error") return "Unavailable";
  return "Not verified";
}

export function countMetric(state, select) {
  if (state?.kind !== "ok") return { value: serviceState(state), detail: state?.message || "" };
  const value = select(state.data);
  if (value == null || !Number.isSafeInteger(Number(value)) || Number(value) < 0) return { value: "Unavailable", detail: "The API did not return a valid count." };
  return { value: Number(value).toLocaleString(), detail: "Live total" };
}

export function listMetric(state, select, include = null, label = "items") {
  if (state?.kind !== "ok") return { value: serviceState(state), detail: state?.message || "" };
  const rows = select(state.data);
  if (!Array.isArray(rows)) return { value: "Unavailable", detail: "The API did not return a valid list." };
  const count = include ? rows.filter(include).length : rows.length;
  const capped = rows.length >= DISPLAY_LIMIT;
  return { value: capped ? `${count}+` : String(count), detail: capped ? `At least ${count} ${label}; source is capped at ${DISPLAY_LIMIT} rows.` : `${count} ${label} returned` };
}
