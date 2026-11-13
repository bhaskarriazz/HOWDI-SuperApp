// HOWDI Theme Studio — Main Integration Modal (Screens S01 to S11)
// Connects Catalogue, 22-Tool Customizer Workspace, and Responsive Multi-Width Preview.

import React, { useState } from "react";
import ThemeStudioCatalogView from "./ThemeStudioCatalogView.jsx";
import ThemeStudioWorkspace from "./ThemeStudioWorkspace.jsx";
import ThemePreviewContainer from "./ThemePreviewContainer.jsx";
import { useThemeStudio } from "./CrossPillarThemeProvider.jsx";
import "./theme-studio.css";

export default function ThemeStudioModal({
  open = true,
  onClose,
  initialView = "catalog", // "catalog" | "workspace" | "preview"
}) {
  const { activeTheme, applyTheme, resetTheme, accountRef } = useThemeStudio();

  const [currentView, setCurrentView] = useState(initialView);
  const [targetThemeForPreview, setTargetThemeForPreview] = useState(activeTheme);
  const [customizerBaseTheme, setCustomizerBaseTheme] = useState(null);

  if (!open) return null;

  return (
    <div className="zk zk-theme-studio-root" role="dialog" aria-modal="true" aria-label="Theme Studio">
      {/* S02 / S01: Catalogue View */}
      {currentView === "catalog" && (
        <ThemeStudioCatalogView
          activeThemeId={activeTheme?.id}
          onSelectTheme={(theme) => {
            applyTheme(theme);
          }}
          onOpenPreview={(theme) => {
            setTargetThemeForPreview(theme);
            setCurrentView("preview");
          }}
          onOpenCustomizer={() => {
            setCustomizerBaseTheme(activeTheme);
            setCurrentView("workspace");
          }}
          onClose={onClose}
        />
      )}

      {/* S06 / S07: 22-Tool Customization Workspace */}
      {currentView === "workspace" && (
        <ThemeStudioWorkspace
          initialTheme={customizerBaseTheme || activeTheme}
          accountRef={accountRef}
          onApplyTheme={(customTheme) => {
            applyTheme(customTheme);
            setCurrentView("catalog");
          }}
          onClose={() => setCurrentView("catalog")}
        />
      )}

      {/* S04: Responsive Multi-Width Preview */}
      {currentView === "preview" && (
        <ThemePreviewContainer
          themeConfig={targetThemeForPreview}
          activeMode={activeTheme?.modePreference || "system"}
          onClose={() => setCurrentView("catalog")}
        />
      )}
    </div>
  );
}
