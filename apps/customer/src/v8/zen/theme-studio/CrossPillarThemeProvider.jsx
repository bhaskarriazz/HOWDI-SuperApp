// HOWDI Theme Studio — Cross-Pillar Theme Provider & Hook
// Injects active theme tokens into Connect, Shop, Spark, Move, Work, and Learn while strictly locking Spark & Home invariants.

import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import {
  loadAccountTheme,
  saveAccountTheme,
  loadDeviceThemePrefs,
  saveDeviceThemePrefs,
  handleAccountSwitch,
} from "./themeStorageAdapter.js";
import { applyThemeToDom, resetDomTheme } from "./themeEngineCore.js";
import { getThemeById } from "./themeCatalogue.js";
import { adaptThemeForRole } from "./roleThemeAdapters.js";
import { resolveThemeAccountRef, themeSessionIsCurrent } from "./themeSessionBinding.mjs";

const ThemeStudioContext = createContext(null);
const ZEN_CLASSIC_THEME = getThemeById("zen-classic");

export function CrossPillarThemeProvider({
  children,
  currentUser = null,
  sessionScope = null,
  activeRole = "CUSTOMER",
  initialThemeId = null,
}) {
  const accountRef = resolveThemeAccountRef(currentUser?.id, sessionScope);
  const loadForAccount = (ref) => initialThemeId ? getThemeById(initialThemeId) : ref ? loadAccountTheme(ref) : ZEN_CLASSIC_THEME;

  // Account-scoped active theme
  const [themeState, setThemeState] = useState(() => ({ accountRef, theme: loadForAccount(accountRef) }));
  const activeTheme = themeState.accountRef === accountRef ? themeState.theme : ZEN_CLASSIC_THEME;

  // Device-scoped preferences
  const [devicePrefs, setDevicePrefs] = useState(() => loadDeviceThemePrefs());

  // Handle account change
  useEffect(() => {
    setThemeState({ accountRef, theme: loadForAccount(accountRef) });
  }, [accountRef, initialThemeId]);

  // Apply theme to document element
  useEffect(() => {
    if (typeof document === "undefined") return;
    const roleAdapted = adaptThemeForRole(activeTheme, activeRole);
    applyThemeToDom(document.documentElement, roleAdapted, {
      mode: activeTheme.modePreference || "system",
      forceReducedMotion: devicePrefs.reducedMotion,
      isHighContrast: Boolean(devicePrefs.highContrast),
    });
  }, [activeTheme, activeRole, devicePrefs.reducedMotion, devicePrefs.highContrast]);

  // Apply theme change
  const applyTheme = useCallback(
    (newThemeConfig) => {
      if (!themeSessionIsCurrent(accountRef, currentUser?.id, sessionScope)) return false;
      const saved = saveAccountTheme(accountRef, newThemeConfig);
      if (!themeSessionIsCurrent(accountRef, currentUser?.id, sessionScope)) return false;
      setThemeState({ accountRef, theme: saved || newThemeConfig });
      return true;
    },
    [accountRef, currentUser?.id, sessionScope]
  );

  // Reset to default Zen V2 Classic
  const resetTheme = useCallback(() => {
    if (!themeSessionIsCurrent(accountRef, currentUser?.id, sessionScope)) return false;
    const classic = getThemeById("zen-classic");
    const saved = saveAccountTheme(accountRef, classic);
    if (!themeSessionIsCurrent(accountRef, currentUser?.id, sessionScope)) return false;
    setThemeState({ accountRef, theme: saved || classic });
    if (typeof document !== "undefined") {
      resetDomTheme(document.documentElement);
    }
    return true;
  }, [accountRef, currentUser?.id, sessionScope]);

  // Update mode preference ("light" | "dark" | "system" | "highContrast")
  const setModePreference = useCallback(
    (mode) => {
      const updated = { ...activeTheme, modePreference: mode };
      applyTheme(updated);
    },
    [activeTheme, applyTheme]
  );

  // Update device preferences
  const updateDevicePrefs = useCallback((patch) => {
    setDevicePrefs((prev) => {
      const next = { ...prev, ...patch };
      saveDeviceThemePrefs(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      activeTheme,
      activeRole,
      accountRef,
      devicePrefs,
      applyTheme,
      resetTheme,
      setModePreference,
      updateDevicePrefs,
      // INVARIANT GUARDS: Permanent dock navigation anchors
      shellInvariants: {
        sparkCentered: true,
        homeViaLogo: true,
        pillars: ["Connect", "Shop", "Spark", "Move", "Work", "Learn"],
      },
    }),
    [activeTheme, activeRole, accountRef, devicePrefs, applyTheme, resetTheme, setModePreference, updateDevicePrefs]
  );

  return <ThemeStudioContext.Provider value={value}>{children}</ThemeStudioContext.Provider>;
}

// Hook for consuming Theme Studio context anywhere in the application
export function useThemeStudio() {
  const ctx = useContext(ThemeStudioContext);
  if (!ctx) {
    // Graceful fallback if used outside provider
    return {
      activeTheme: getThemeById("zen-classic"),
      activeRole: "CUSTOMER",
      accountRef: "guest",
      devicePrefs: { textScale: 100, reducedMotion: false, highContrast: false, lowPower: false },
      applyTheme: () => {},
      resetTheme: () => {},
      setModePreference: () => {},
      updateDevicePrefs: () => {},
      shellInvariants: {
        sparkCentered: true,
        homeViaLogo: true,
        pillars: ["Connect", "Shop", "Spark", "Move", "Work", "Learn"],
      },
    };
  }
  return ctx;
}
