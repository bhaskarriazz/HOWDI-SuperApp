// Connected AI / BYOK frontend boundary. Current C29 backend has no verified
// capability or routes, so this adapter deliberately performs no network work.

export const CONNECTED_AI_PHASE = Object.freeze({
  BUILT_IN: "howdi_builtin",
  NOT_CONNECTED: "not_connected",
  VERIFYING: "verifying",
  CONNECTED: "connected",
  ACTIVE_PROVIDER: "active_provider",
  SWITCHING_PROVIDER: "switching_provider",
  DISCONNECTING: "disconnecting",
  VERIFICATION_FAILED: "verification_failed",
  USAGE_UNAVAILABLE: "usage_unavailable",
  BACKEND_UNAVAILABLE: "backend_capability_unavailable",
});

const phaseLabels = Object.freeze({
  [CONNECTED_AI_PHASE.BUILT_IN]: "HOWDI Built-In",
  [CONNECTED_AI_PHASE.NOT_CONNECTED]: "Not connected",
  [CONNECTED_AI_PHASE.VERIFYING]: "Verifying",
  [CONNECTED_AI_PHASE.CONNECTED]: "Connected",
  [CONNECTED_AI_PHASE.ACTIVE_PROVIDER]: "Active provider",
  [CONNECTED_AI_PHASE.SWITCHING_PROVIDER]: "Switching provider",
  [CONNECTED_AI_PHASE.DISCONNECTING]: "Disconnecting",
  [CONNECTED_AI_PHASE.VERIFICATION_FAILED]: "Verification failed",
  [CONNECTED_AI_PHASE.USAGE_UNAVAILABLE]: "Usage unavailable",
  [CONNECTED_AI_PHASE.BACKEND_UNAVAILABLE]: "Backend capability unavailable",
});

export const connectedAiPhaseLabel = (phase) => phaseLabels[phase] || phaseLabels[CONNECTED_AI_PHASE.BACKEND_UNAVAILABLE];

export function initialConnectedAiState() {
  return { phase: CONNECTED_AI_PHASE.BUILT_IN, provider: null, maskedHint: null, previousPhase: null };
}

const maskHint = (value) => typeof value === "string" && /•{2,}.{0,8}$/.test(value) ? value.slice(0, 16) : null;

export function connectedAiReducer(state = initialConnectedAiState(), event = {}) {
  switch (event.type) {
    case "CAPABILITY_UNAVAILABLE":
      return { phase: CONNECTED_AI_PHASE.BACKEND_UNAVAILABLE, provider: null, maskedHint: null, previousPhase: null };
    case "CAPABILITY_CONFIRMED_DISCONNECTED":
      return event.serverConfirmed === true
        ? { phase: CONNECTED_AI_PHASE.NOT_CONNECTED, provider: null, maskedHint: null, previousPhase: null }
        : { ...state, phase: CONNECTED_AI_PHASE.BACKEND_UNAVAILABLE };
    case "VERIFY_START":
      return event.capabilityAvailable === true && event.serverEligible === true && event.billingConsent === true
        ? { ...state, phase: CONNECTED_AI_PHASE.VERIFYING, previousPhase: state.phase }
        : { ...state, phase: CONNECTED_AI_PHASE.BACKEND_UNAVAILABLE };
    case "VERIFY_SUCCEEDED":
      if (state.phase !== CONNECTED_AI_PHASE.VERIFYING || event.serverConfirmed !== true || typeof event.provider !== "string") return state;
      return {
        phase: event.active === true ? CONNECTED_AI_PHASE.ACTIVE_PROVIDER : CONNECTED_AI_PHASE.CONNECTED,
        provider: event.provider.slice(0, 40),
        maskedHint: maskHint(event.maskedHint),
        previousPhase: null,
      };
    case "VERIFY_FAILED":
      return { ...state, phase: CONNECTED_AI_PHASE.VERIFICATION_FAILED, previousPhase: null };
    case "SWITCH_START":
      return [CONNECTED_AI_PHASE.CONNECTED, CONNECTED_AI_PHASE.ACTIVE_PROVIDER].includes(state.phase) && event.serverEligible === true && event.billingConsent === true
        ? { ...state, phase: CONNECTED_AI_PHASE.SWITCHING_PROVIDER, previousPhase: state.phase }
        : state;
    case "SWITCH_SUCCEEDED":
      if (state.phase !== CONNECTED_AI_PHASE.SWITCHING_PROVIDER || event.serverConfirmed !== true || typeof event.provider !== "string") return state;
      return { ...state, phase: CONNECTED_AI_PHASE.ACTIVE_PROVIDER, provider: event.provider.slice(0, 40), maskedHint: maskHint(event.maskedHint), previousPhase: null };
    case "DISCONNECT_START":
      return [CONNECTED_AI_PHASE.CONNECTED, CONNECTED_AI_PHASE.ACTIVE_PROVIDER].includes(state.phase) && event.serverEligible === true
        ? { ...state, phase: CONNECTED_AI_PHASE.DISCONNECTING, previousPhase: state.phase }
        : state;
    case "DISCONNECT_SUCCEEDED":
      return state.phase === CONNECTED_AI_PHASE.DISCONNECTING && event.serverConfirmed === true
        ? { phase: CONNECTED_AI_PHASE.NOT_CONNECTED, provider: null, maskedHint: null, previousPhase: null }
        : state;
    case "USAGE_UNAVAILABLE":
      return { ...state, phase: CONNECTED_AI_PHASE.USAGE_UNAVAILABLE, previousPhase: state.phase };
    case "USAGE_AVAILABLE":
      return state.phase === CONNECTED_AI_PHASE.USAGE_UNAVAILABLE
        ? { ...state, phase: state.previousPhase || CONNECTED_AI_PHASE.BUILT_IN, previousPhase: null }
        : state;
    default:
      return state;
  }
}

/** @typedef {{phase: string, provider: string|null, maskedHint: string|null}} ConnectedAiState */
/** @typedef {{getConnectionState: () => Promise<ConnectedAiState>, getUsage: () => Promise<null>, verify: () => Promise<never>, activate: () => Promise<never>, disconnect: () => Promise<never>}} SparkConnectedAiClient */

function unavailableError() {
  return Object.assign(new Error("Connected AI is unavailable until HOWDI publishes and verifies the secure backend capability."), {
    code: "BACKEND_CAPABILITY_UNAVAILABLE",
  });
}

/**
 * Typed-shape adapter for the current runtime. It intentionally has no fetch
 * dependency and accepts no API key argument: no BYOK route is verified.
 * @returns {SparkConnectedAiClient}
 */
export function createSparkConnectedAiClient() {
  return Object.freeze({
    async getConnectionState() {
      return { phase: CONNECTED_AI_PHASE.BACKEND_UNAVAILABLE, provider: null, maskedHint: null };
    },
    async getUsage() { return null; },
    async verify() { throw unavailableError(); },
    async activate() { throw unavailableError(); },
    async disconnect() { throw unavailableError(); },
  });
}

export function isByokEligible({ ageVerified, adult, schoolStudent, serverEligible, billingConsent } = {}) {
  return ageVerified === true && adult === true && schoolStudent !== true && serverEligible === true && billingConsent === true;
}
