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
 * @param {object} sessionScope - Main-owned live authentication boundary and immutable account ID
 * @param {boolean} open - Whether Theme Studio modal is open
 * @param {Function} onClose - Handler to close Theme Studio modal
 * @param {string} initialView - "catalog" | "workspace" | "preview"
 * @param {React.ReactNode} children - Child application nodes wrapped by the theme provider
 */
export default function ThemeStudioMountAdapter({
  currentUser = null,
  sessionScope = null,
  activeRole = "CUSTOMER",
  open = false,
  onClose,
  initialView = "catalog",
  children,
}) {
  return (
    <CrossPillarThemeProvider sessionScope={sessionScope} currentUser={currentUser} activeRole={activeRole}>
      {children}
      {open && sessionScope?.isCurrent?.() === true && (
        <ThemeStudioModal
          key={`${sessionScope.accountId}:${sessionScope.boundary}`}
          open={open}
          onClose={onClose}
          initialView={initialView}
        />
      )}
    </CrossPillarThemeProvider>
  );
}

export { CrossPillarThemeProvider, ThemeStudioModal };
