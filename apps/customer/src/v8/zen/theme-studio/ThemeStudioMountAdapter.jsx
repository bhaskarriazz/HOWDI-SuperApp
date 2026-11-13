// HOWDI Theme Studio — Protected Shell Mount Adapter (for Codex Main Integration)
// Connects Theme Studio into the customer shell (App.jsx) without modifying protected navigation invariants.

import React from "react";
import { CrossPillarThemeProvider } from "./CrossPillarThemeProvider.jsx";
import ThemeStudioModal from "./ThemeStudioModal.jsx";

/**
 * ThemeStudioMountAdapter
 *
 * Plug-and-play adapter designed for Codex Main to mount Theme Studio inside App.jsx
 * without altering protected navigation or pillar structures.
 *
 * @param {string} accountRef - The authenticated user's public handle (e.g. "@username") or "me"
 * @param {boolean} open - Whether Theme Studio modal is open
 * @param {Function} onClose - Handler to close Theme Studio modal
 * @param {string} initialView - "catalog" | "workspace" | "preview"
 * @param {React.ReactNode} children - Child application nodes wrapped by the theme provider
 */
export default function ThemeStudioMountAdapter({
  accountRef = "me",
  currentUser = null,
  activeRole = "CUSTOMER",
  open = false,
  onClose,
  initialView = "catalog",
  children,
}) {
  return (
    <CrossPillarThemeProvider accountRef={accountRef} currentUser={currentUser} activeRole={activeRole}>
      {children}
      {open && (
        <ThemeStudioModal
          open={open}
          onClose={onClose}
          initialView={initialView}
        />
      )}
    </CrossPillarThemeProvider>
  );
}

export { CrossPillarThemeProvider, ThemeStudioModal };
