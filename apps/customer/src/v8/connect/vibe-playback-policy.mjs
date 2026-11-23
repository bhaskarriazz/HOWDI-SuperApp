/** Background autoplay yields to reduced-motion, data-saving and hidden-page preferences. */
export function canAutoplayVibe({ reducedMotion = false, saveData = false, hidden = false } = {}) {
  return !reducedMotion && !saveData && !hidden;
}

/** An explicit play action may override autoplay policy for the active item only. */
export function shouldPlayVibe({ active = false, paused = true, autoplayAllowed = false, manuallyStarted = false } = {}) {
  return Boolean(active && !paused && (autoplayAllowed || manuallyStarted));
}
