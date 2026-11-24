import React from "react";

// Retired launch intro (superseded per founder P0 correction 2026-11-24).
// Directly mounts children without video splash, animated logo overlays, or background loading.
export const INTRO_KEY = "howdiIntroSeen";

export function introAlreadySeen() {
  return true;
}

export const GLOW_MS = 0;

export default function HowdiLaunchIntro({ children }) {
  return children || null;
}
