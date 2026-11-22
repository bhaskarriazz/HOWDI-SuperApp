const INCIDENT_REF = /^RI-[a-f0-9]{32}$/;
const EVENT_TYPE = /^[A-Z][A-Z0-9_]{0,59}$/;

export function incidentCasePrefill(params = {}) {
  const incidentRef = String(params.incident_ref ?? "");
  const eventType = String(params.event_type ?? "");
  if (!INCIDENT_REF.test(incidentRef) || !EVENT_TYPE.test(eventType)) return null;
  return {
    module: "PLATFORM",
    subject: `Runtime event ${eventType}`,
    referenceType: "RUNTIME_INCIDENT",
    referenceId: incidentRef,
  };
}
