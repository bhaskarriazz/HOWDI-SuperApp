const CONSENT_SCOPES = new Set(["attendance", "homework", "marks", "fees", "messaging"]);
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const isIsoTimestamp = (value) => ISO_TIMESTAMP.test(value)
  && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString() === value;

/** Accept only the exact server receipt for this guardian link and requested consent change. */
export function parseSchoolConsentReceipt(value, expected) {
  const invalid = () => Object.assign(
    new Error("The School service did not confirm this consent change. Check the current permission before trying again."),
    { code: "INVALID_RESPONSE" },
  );
  if (!expected || typeof expected.link !== "string" || !expected.link || !CONSENT_SCOPES.has(expected.scope)
    || typeof expected.granted !== "boolean" || !value || typeof value !== "object"
    || Array.isArray(value) || value.link !== expected.link || value.scope !== expected.scope
    || value.granted !== expected.granted || typeof value.recorded_at !== "string"
    || !isIsoTimestamp(value.recorded_at)) {
    throw invalid();
  }
  return { link: expected.link, scope: expected.scope, granted: expected.granted, recorded_at: value.recorded_at };
}
