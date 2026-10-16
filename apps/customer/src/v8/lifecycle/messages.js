// HOWDI Living Status Language: ONE central catalog + timing constants.
// Pure data and pure functions (no React, no DOM) so they are unit-testable and ready for i18n keys.
// Rule: a "success" message may only be rendered from a confirmed state; nothing here promises more than the app can keep.

export const TIMING = Object.freeze({
  showAfterMs: 300,      // 0-300 ms: no indicator at all (no flicker on fast screens)
  slowAfterMs: 2000,     // 2 s: "taking a little longer" (shown once, never changes again)
  readTimeoutMs: 8000,
  writeTimeoutMs: 15000,
  aiTimeoutMs: 30000,
  uploadStallMs: 20000,  // uploads: only a stall (no progress) counts as a timeout, not total time
  onlineToastMs: 6000,   // "back online" stays long enough to read, and can be dismissed
  shakyWindowMs: 30000,
  shakyFailures: 2,
});

export const PILLARS = Object.freeze(["connect", "shop", "spark", "move", "work", "learn", "shared"]);

// key -> { text, tone, live: "polite"|"assertive"|"off", retry: "safe"|"user"|"none", icon }
// retry "safe"  : a read that is safe to repeat, so a Try again button may be shown.
// retry "user"  : only after the user's explicit choice; never replayed automatically.
export const MESSAGES = Object.freeze({
  startup:        { text: "Your HOWDI world is waking up…", tone: "info", live: "polite", retry: "none", icon: "spin" },
  firstSetup:     { text: "Getting things ready for you…", tone: "info", live: "polite", retry: "none", icon: "spin" },
  loading:        { text: "Loading…", tone: "info", live: "polite", retry: "none", icon: "spin" },
  slow:           { text: "Taking a little longer than usual…", tone: "warn", live: "polite", retry: "none", icon: "refresh" },
  unstable:       { text: "Your connection seems a little shaky.", tone: "warn", live: "polite", retry: "none", icon: "wifi" },
  offline:        { text: "You're offline. Some things may be unavailable.", tone: "warn", live: "polite", retry: "none", icon: "wifiOff" },
  reconnecting:   { text: "Trying to reconnect…", tone: "info", live: "polite", retry: "none", icon: "wifi" },
  online:         { text: "You're back online!", tone: "ok", live: "polite", retry: "none", icon: "wifi" },
  timeout:        { text: "That took too long. Want to try again?", tone: "bad", live: "assertive", retry: "safe", icon: "clock" },
  serverError:    { text: "Something went wrong on our side. Try again in a moment.", tone: "bad", live: "assertive", retry: "safe", icon: "alert" },
  networkError:   { text: "Couldn't reach HOWDI. Check your connection and try again.", tone: "bad", live: "assertive", retry: "safe", icon: "wifiOff" },
  invalid:        { text: "Something doesn't look right. Check it and try again.", tone: "warn", live: "assertive", retry: "user", icon: "alert" },
  rateLimited:    { text: "Too many tries. Please wait a moment and try again.", tone: "warn", live: "assertive", retry: "safe", icon: "clock" },
  notFound:       { text: "We couldn't find that. It may have been removed.", tone: "info", live: "polite", retry: "none", icon: "info" },
  notAllowed:     { text: "You don't have access to this.", tone: "warn", live: "polite", retry: "none", icon: "lock" },
  empty:          { text: "Nothing here yet.", tone: "info", live: "off", retry: "none", icon: "inbox" },
  noResults:      { text: "No matches. Try different words or clear a filter.", tone: "info", live: "polite", retry: "none", icon: "inbox" },
  sessionExpired: { text: "Your session ended. Sign in to continue.", tone: "warn", live: "assertive", retry: "none", icon: "lock" },
  signInRequired: { text: "Sign in to see this.", tone: "info", live: "polite", retry: "none", icon: "lock" },
  permission:     { text: "Allow this in your device settings to use it.", tone: "warn", live: "polite", retry: "none", icon: "lock" },
  unavailable:    { text: "Not available yet. We'll tell you when it is.", tone: "info", live: "off", retry: "none", icon: "info" },
  saving:         { text: "Saving…", tone: "info", live: "polite", retry: "none", icon: "spin" },
  uploading:      { text: "Uploading…", tone: "info", live: "polite", retry: "none", icon: "spin" },
  processing:     { text: "Checking your file…", tone: "info", live: "polite", retry: "none", icon: "spin" },
  saved:          { text: "All set! Your changes are saved.", tone: "ok", live: "polite", retry: "none", icon: "check" },
  saveFailed:     { text: "Couldn't save. Try again when you're ready.", tone: "bad", live: "assertive", retry: "user", icon: "alert" },
  unconfirmed:    { text: "We couldn't confirm this. Check before trying again.", tone: "warn", live: "assertive", retry: "user", icon: "alert" },
  // Learn live class (signals come from the classroom's own connection state, never guessed)
  classWaiting:   { text: "Waiting for your teacher to join…", tone: "info", live: "polite", retry: "none", icon: "page" },
  classWaitingSub:{ text: "You're in the room. This screen updates when they arrive.", tone: "info", live: "off", retry: "none", icon: "page" },
  classLongWait:  { text: "Still waiting for your teacher. We don't know the reason yet.", tone: "warn", live: "polite", retry: "none", icon: "clock" },
  classDropped:   { text: "The connection dropped. Trying to reconnect…", tone: "warn", live: "polite", retry: "none", icon: "wifi" },
  classTeacherLeft:{ text: "Your teacher has left the class. You can wait here in case they return.", tone: "warn", live: "polite", retry: "none", icon: "page" },
  classTeacherJoined:{ text: "Your teacher has joined. Connecting you now…", tone: "info", live: "polite", retry: "none", icon: "wifi" },
  classCallEnded: { text: "Your teacher ended the call. You can leave the class.", tone: "warn", live: "polite", retry: "none", icon: "page" },
  classShaky:     { text: "Your connection seems a little shaky. Video may pause.", tone: "warn", live: "polite", retry: "none", icon: "wifi" },
});

// Pillar line shown while loading, and the empty-state line (the first sentence is always the truthful state).
export const PILLAR_LINES = Object.freeze({
  connect: { loading: "Bringing fresh stories your way…", empty: "Nothing new yet. Follow someone to start your feed." },
  shop:    { loading: "Finding what's around you…", empty: "No items here yet." },
  spark:   { loading: "Spark is thinking…", empty: "Ask Spark anything to begin." },
  move:    { loading: "Finding your way…", empty: "No trips yet." },
  work:    { loading: "Matching skills to opportunities…", empty: "No openings match yet." },
  learn:   { loading: "Opening your lessons…", empty: "Nothing to learn here yet." },
  shared:  { loading: "Your HOWDI world is waking up…", empty: "Nothing here yet." },
});

export function messageFor(key) {
  return MESSAGES[key] || MESSAGES.serverError;
}

export function loadingLine(pillar) {
  return (PILLAR_LINES[pillar] || PILLAR_LINES.shared).loading;
}

export function emptyLine(pillar) {
  return (PILLAR_LINES[pillar] || PILLAR_LINES.shared).empty;
}

export function timeoutFor(kind) {
  if (kind === "write") return TIMING.writeTimeoutMs;
  if (kind === "ai") return TIMING.aiTimeoutMs;
  if (kind === "upload") return TIMING.uploadStallMs;
  return TIMING.readTimeoutMs;
}
