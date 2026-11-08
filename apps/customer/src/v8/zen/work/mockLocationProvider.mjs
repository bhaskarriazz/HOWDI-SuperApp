// MAPPLS-FE-01 MOCK PROVIDER. Sample data only.
// No GPS, no navigator.geolocation, no fetch, no Mappls SDK, no credentials, no third-party transmission.
// Every value here is fictional and is labelled as mock in the UI.
export const MOCK_LABEL = "MOCK DATA — sample areas, not a real location";
export const MOCK_AREAS = Object.freeze([
  Object.freeze({ id: "mock-a", label: "Sample area A (mock)", area: "Sample Nagar, Sample City" }),
  Object.freeze({ id: "mock-b", label: "Sample area B (mock)", area: "Sample Colony, Sample City" }),
  Object.freeze({ id: "mock-c", label: "Sample area C (mock)", area: "Sample Road, Sample Town" }),
]);
export const SCENARIOS = Object.freeze(["granted", "denied", "unavailable", "timeout"]);

// Simulates a permission outcome. Resolves in the same tick (no timers, no I/O).
// `granted` returns a sample area id and a mock accuracy. It returns no address and no real coordinates.
export function simulateLocation(scenario, { accuracyM = 40 } = {}) {
  if (scenario === "granted") return Promise.resolve({ status: "granted", accuracyM, areaId: MOCK_AREAS[0].id, mock: true });
  if (scenario === "denied") return Promise.resolve({ status: "denied", mock: true });
  if (scenario === "timeout") return Promise.resolve({ status: "timeout", mock: true });
  return Promise.resolve({ status: "unavailable", mock: true });
}

export function areaById(id) {
  return MOCK_AREAS.find((a) => a.id === id) || null;
}
