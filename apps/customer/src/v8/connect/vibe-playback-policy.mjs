/** Background autoplay yields to explicit accessibility and data-saving preferences. */
export function canAutoplayVibe({ reducedMotion = false, saveData = false, hidden = false } = {}) {
  return !reducedMotion && !saveData && !hidden;
}

/** Explicit user playback for the active item remains available when autoplay is disabled. */
export function shouldPlayVibe({ active = false, paused = true, autoplayAllowed = false, manuallyStarted = false } = {}) {
  return Boolean(active && !paused && (autoplayAllowed || manuallyStarted));
}
