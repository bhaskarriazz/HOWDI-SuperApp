// HOWDI Theme Studio — Main Integration Modal (Screens S01 to S11)
// Connects Catalogue (S01/S02), Theme Detail (S03), Preview Ladder (S04),
// Apply/Cancel Confirmation (S05), 22-Tool Workspace (S06), My Themes (S07),
// Zen Classic Safety Reset (S08), Motion Preferences (S09), Snapshot Drawer (S10),
// and JSON Import/Export (S11).

import React, { useState, useEffect } from "react";
import ThemeStudioCatalogView from "./ThemeStudioCatalogView.jsx";
import ThemeStudioWorkspace from "./ThemeStudioWorkspace.jsx";
import ThemePreviewContainer from "./ThemePreviewContainer.jsx";
import { useThemeStudio } from "./CrossPillarThemeProvider.jsx";
import { getContrastRatio, evaluateWcagCompliance } from "./themeTokens.js";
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
  
  // S03: Detail Inspector state
  const [detailTheme, setDetailTheme] = useState(null);

  // S05: Apply / Cancel rollback state
  const [previousTheme, setPreviousTheme] = useState(null);
  const [confirmationBanner, setConfirmationBanner] = useState(null);

  // S08: Reset Toast notification state
  const [toastMessage, setToastMessage] = useState("");
  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 3500);
  };

  // S05: Apply theme with rollback capability
  const handleApplyTheme = (theme) => {
    setPreviousTheme(activeTheme);
    applyTheme(theme);
    setDetailTheme(null);
    setConfirmationBanner({
      themeName: theme.name,
      revertTheme: activeTheme,
    });
  };

  // S05: Rollback / Cancel applied theme
  const handleRollbackTheme = () => {
    if (confirmationBanner?.revertTheme) {
      applyTheme(confirmationBanner.revertTheme);
      showToast(`Restored previous theme: ${confirmationBanner.revertTheme.name || "Zen Classic"}`);
      setConfirmationBanner(null);
    }
  };

  // S08: Safety Reset to canonical Zen V2 Classic baseline
  const handleResetZenClassic = () => {
    resetTheme();
    showToast("Restored canonical Zen V2 Classic baseline across all pillars.");
    setConfirmationBanner(null);
    setDetailTheme(null);
  };

  // Auto-dismiss apply confirmation after 8 seconds
  useEffect(() => {
    if (!confirmationBanner) return;
    const timer = setTimeout(() => {
      setConfirmationBanner(null);
    }, 8000);
    return () => clearTimeout(timer);
  }, [confirmationBanner]);

  if (!open) return null;

  return (
    <div className="zk zk-theme-studio-root" role="dialog" aria-modal="true" aria-label="Theme Studio">
      {/* Toast Notification Container */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            top: "20px",
            left: "50%",
            transform: "translateX(-50%)",
            background: "var(--z-ink)",
            color: "var(--z-page)",
            padding: "10px 20px",
            borderRadius: "20px",
            fontSize: "13px",
            fontWeight: 700,
            zIndex: 10050,
            boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <span>✓</span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* S05: Floating Apply / Cancel Confirmation Action Bar */}
      {confirmationBanner && (
        <aside
          role="region"
          aria-label="Theme Confirmation"
          style={{
            position: "fixed",
            bottom: "24px",
            left: "50%",
            transform: "translateX(-50%)",
            width: "calc(100% - 32px)",
            maxWidth: "600px",
            background: "#0D1A3A",
            color: "#FFFFFF",
            padding: "12px 18px",
            borderRadius: "14px",
            zIndex: 10040,
            boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
            border: "1px solid #24345E",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px" }}>
            <span style={{ color: "#34D399", fontWeight: 800 }}>✓</span>
            <span>Applied <strong>{confirmationBanner.themeName}</strong></span>
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <button
              type="button"
              className="zk-btn"
              style={{
                background: "rgba(255,255,255,0.15)",
                color: "#FFFFFF",
                fontSize: "12px",
                padding: "6px 12px",
                borderRadius: "8px",
                border: "1px solid rgba(255,255,255,0.25)",
              }}
              onClick={handleRollbackTheme}
            >
              Undo / Cancel
            </button>
            <button
              type="button"
              className="zk-ib"
              style={{ color: "#94A3B8", fontSize: "16px", padding: "0 4px" }}
              onClick={() => setConfirmationBanner(null)}
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
        </aside>
      )}

      {/* S01 / S02: Catalogue View */}
      {currentView === "catalog" && (
        <ThemeStudioCatalogView
          activeThemeId={activeTheme?.id}
          accountRef={accountRef}
          onSelectTheme={handleApplyTheme}
          onOpenPreview={(theme) => {
            setTargetThemeForPreview(theme);
            setCurrentView("preview");
          }}
          onOpenCustomizer={() => {
            setCustomizerBaseTheme(activeTheme);
            setCurrentView("workspace");
          }}
          onOpenDetail={(theme) => setDetailTheme(theme)}
          onResetZenClassic={handleResetZenClassic}
          onClose={onClose}
        />
      )}

      {/* S03: Theme Detail Inspector Sheet / Dialog */}
      {detailTheme && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Theme Detail: ${detailTheme.name}`}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(13, 26, 58, 0.6)",
            backdropFilter: "blur(4px)",
            zIndex: 10000,
            display: "grid",
            placeItems: "center",
            padding: "20px",
          }}
          onClick={() => setDetailTheme(null)}
        >
          <div
            className="zk-card"
            style={{
              maxWidth: "520px",
              width: "100%",
              background: "var(--z-card)",
              borderRadius: "18px",
              padding: "24px",
              boxShadow: "0 20px 48px rgba(0,0,0,0.3)",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <span className="zk-pill" style={{ background: "var(--z-soft)", color: "var(--z-cobalt)", marginBottom: "6px" }}>
                  {detailTheme.category || "Style"}
                </span>
                <h2 style={{ fontSize: "20px", fontWeight: 800, margin: "4px 0 0" }}>{detailTheme.name}</h2>
              </div>
              <button
                type="button"
                className="zk-ib"
                onClick={() => setDetailTheme(null)}
                aria-label="Close Detail"
              >
                ×
              </button>
            </div>

            <p style={{ fontSize: "13px", color: "var(--z-muted)", margin: 0 }}>
              {detailTheme.description}
            </p>

            {/* Token Swatches Strip */}
            {(() => {
              const dt = detailTheme.lightTokens || detailTheme.tokens;
              const cr = getContrastRatio(dt.brand, dt.cardBg);
              const wcag = evaluateWcagCompliance(cr, true);

              return (
                <div style={{ background: "var(--z-soft)", padding: "14px", borderRadius: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div style={{ fontSize: "11px", fontWeight: 800, color: "var(--z-muted)", textTransform: "uppercase" }}>
                    Token Palette &amp; Contrast
                  </div>
                  <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                    <div style={{ width: "32px", height: "32px", borderRadius: "8px", background: dt.brand, border: "1px solid rgba(0,0,0,0.1)" }} title={`Brand: ${dt.brand}`} />
                    <div style={{ width: "32px", height: "32px", borderRadius: "8px", background: dt.cardBg, border: "1px solid rgba(0,0,0,0.1)" }} title={`Card Surface: ${dt.cardBg}`} />
                    <div style={{ width: "32px", height: "32px", borderRadius: "8px", background: dt.pageBg, border: "1px solid rgba(0,0,0,0.1)" }} title={`Page Canvas: ${dt.pageBg}`} />
                    <div style={{ width: "32px", height: "32px", borderRadius: "8px", background: dt.accentSoft || dt.brand, border: "1px solid rgba(0,0,0,0.1)" }} title="Accent Tile" />
                    
                    <div style={{ marginLeft: "auto", textAlign: "right" }}>
                      <div style={{ fontSize: "12px", fontWeight: 800 }}>Contrast: {cr.toFixed(1)}:1</div>
                      <span className={`zk-pill ${wcag.passAA ? "ok" : "warn"}`} style={{ fontSize: "10px" }}>
                        WCAG {wcag.rating}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Actions */}
            <div style={{ display: "flex", gap: "10px", marginTop: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="zk-btn"
                style={{ flex: 1 }}
                onClick={() => {
                  setTargetThemeForPreview(detailTheme);
                  setDetailTheme(null);
                  setCurrentView("preview");
                }}
              >
                Multi-Width Preview
              </button>
              <button
                type="button"
                className="zk-btn"
                style={{ flex: 1 }}
                onClick={() => {
                  setCustomizerBaseTheme(detailTheme);
                  setDetailTheme(null);
                  setCurrentView("workspace");
                }}
              >
                Open in Customizer
              </button>
              <button
                type="button"
                className="zk-btn zk-btn-pri"
                style={{ flex: 1 }}
                onClick={() => handleApplyTheme(detailTheme)}
              >
                Apply Theme
              </button>
            </div>
          </div>
        </div>
      )}

      {/* S06 / S07 / S08 / S09 / S10 / S11: 22-Tool Customization Workspace */}
      {currentView === "workspace" && (
        <ThemeStudioWorkspace
          initialTheme={customizerBaseTheme || activeTheme}
          accountRef={accountRef}
          onApplyTheme={(customTheme) => {
            handleApplyTheme(customTheme);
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
