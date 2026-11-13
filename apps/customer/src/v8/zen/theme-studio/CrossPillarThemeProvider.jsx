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

const ThemeStudioContext = createContext(null);

export function CrossPillarThemeProvider({
  children,
  currentUser = null,
  accountRef: providedAccountRef = null,
  activeRole = "CUSTOMER",
  initialThemeId = null,
}) {
  const accountRef = currentUser?.public_username || currentUser?.username || providedAccountRef || currentUser?.id || "guest";

  // Account-scoped active theme
  const [activeTheme, setActiveTheme] = useState(() => {
    if (initialThemeId) return getThemeById(initialThemeId);
    return loadAccountTheme(accountRef);
  });

  // Device-scoped preferences
  const [devicePrefs, setDevicePrefs] = useState(() => loadDeviceThemePrefs());

  // Handle account change
  useEffect(() => {
    const loaded = loadAccountTheme(accountRef);
    setActiveTheme(loaded);
  }, [accountRef]);

  // Apply theme to document element
  useEffect(() => {
    if (typeof document === "undefined") return;
    const roleAdapted = adaptThemeForRole(activeTheme, activeRole);
    applyThemeToDom(document.documentElement, roleAdapted, {
      mode: activeTheme.modePreference || "system",
      forceReducedMotion: devicePrefs.reducedMotion,
    });
  }, [activeTheme, activeRole, devicePrefs.reducedMotion]);

  // Apply theme change
  const applyTheme = useCallback(
    (newThemeConfig) => {
      const saved = saveAccountTheme(accountRef, newThemeConfig);
      if (saved) {
        setActiveTheme(saved);
      } else {
        setActiveTheme(newThemeConfig);
      }
    },
    [accountRef]
  );

  // Reset to default Zen V2 Classic
  const resetTheme = useCallback(() => {
    const classic = getThemeById("zen-classic");
    const saved = saveAccountTheme(accountRef, classic);
    setActiveTheme(saved || classic);
    if (typeof document !== "undefined") {
      resetDomTheme(document.documentElement);
    }
  }, [accountRef]);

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
      devicePrefs: { textScale: 100, reducedMotion: false, lowPower: false },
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
