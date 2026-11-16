// HOWDI Theme Studio — Responsive Multi-Width Preview Container
// Validates visual appearance across 390px, 768px, 1024px, 1280px, and 1440px viewports.

import React, { useState } from "react";
import { getCssVariablesInline } from "./themeEngineCore.js";
import { evaluateWcagCompliance, getContrastRatio } from "./themeTokens.js";

const VIEWPORTS = [
  { width: 390, name: "Mobile (390px)", icon: "phone" },
  { width: 768, name: "Tablet (768px)", icon: "tablet" },
  { width: 1024, name: "Laptop (1024px)", icon: "laptop" },
  { width: 1280, name: "Desktop (1280px)", icon: "monitor" },
  { width: 1440, name: "Wide (1440px)", icon: "tv" },
];

export default function ThemePreviewContainer({
  themeConfig,
  activeMode = "light",
  onClose,
}) {
  const [selectedWidth, setSelectedWidth] = useState(390);
  const [simulatedPillar, setSimulatedPillar] = useState("Home");
  const [emulateReducedMotion, setEmulateReducedMotion] = useState(false);

  const tokens =
    activeMode === "dark"
      ? themeConfig?.darkTokens || themeConfig?.tokens
      : themeConfig?.lightTokens || themeConfig?.tokens;

  const bgContrast = getContrastRatio(tokens.brand, tokens.cardBg);
  const wcag = evaluateWcagCompliance(bgContrast, true);

  return (
    <div className="zk-preview-modal" role="dialog" aria-modal="true" aria-label="Responsive Theme Preview">
      <header className="zk-pm-header">
        <div className="zk-pm-head-left">
          <button type="button" className="zk-ib" onClick={onClose} aria-label="Close Preview">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
          <div>
            <b>Responsive Theme Preview: {themeConfig?.name || "Theme"}</b>
            <small style={{ display: "block", color: "var(--z-muted)" }}>
              WCAG Action Contrast: {wcag.ratio}:1 ({wcag.rating})
            </small>
          </div>
        </div>

        {/* Viewport Width Selector */}
        <div className="zk-pm-viewports" role="radiogroup" aria-label="Target Viewport Width">
          {VIEWPORTS.map((vp) => (
            <button
              key={vp.width}
              type="button"
              role="radio"
              aria-checked={selectedWidth === vp.width}
              className={`zk-pm-vp-btn ${selectedWidth === vp.width ? "active" : ""}`}
              onClick={() => setSelectedWidth(vp.width)}
            >
              {vp.name}
            </button>
          ))}
        </div>

        {/* Emulate Reduced Motion Toggle */}
        <label className="zk-check" style={{ fontSize: "13px" }}>
          <input
            type="checkbox"
            checked={emulateReducedMotion}
            onChange={(e) => setEmulateReducedMotion(e.target.checked)}
          />
          <span className="zk-cb" />
          <span>Reduced Motion</span>
        </label>
      </header>

      {/* Viewport Simulation Stage */}
      <div className="zk-pm-stage">
        <div
          className="zk-pm-frame"
          style={{
            width: `${selectedWidth}px`,
            maxWidth: "100%",
            "--z-cobalt": tokens.brand,
            "--z-page": tokens.pageBg,
            "--z-card": tokens.cardBg,
            "--z-line": tokens.cardBorder,
            "--z-ink": tokens.textPrimary,
            "--z-ink2": tokens.textSecondary,
            "--z-muted": tokens.textMuted,
            "--z-soft": tokens.accentSoft,
            "--z-tile": tokens.accentTile,
            transition: emulateReducedMotion ? "none" : "width 0.25s ease-out",
          }}
        >
          {/* Simulated Application Shell (Header) */}
          <div className="zk-pm-sim-topbar">
            <span className="zk-pm-brand">HOWDI<span style={{ color: tokens.brand }}>.</span></span>
            <div className="zk-pm-nav-chips">
              {["Home", "Connect", "Shop", "Work", "Learn"].map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`zk-pm-nav-chip ${simulatedPillar === p ? "active" : ""}`}
                  onClick={() => setSimulatedPillar(p)}
                >
                  {p}
                </button>
              ))}
            </div>
            <span className="zk-pill">{activeMode.toUpperCase()}</span>
          </div>

          {/* Simulated Body Content */}
          <main className="zk-pm-sim-body">
            <div className="zk-card">
              <h2>{themeConfig?.name || "Theme Preview"}</h2>
              <p style={{ color: tokens.textSecondary, marginTop: "6px" }}>
                Rendering at <b>{selectedWidth}px</b> width. All card boundaries, spacing, and typographic scales are active.
              </p>
              <div style={{ display: "flex", gap: "10px", marginTop: "12px" }}>
                <button
                  type="button"
                  className="zk-btn zk-btn-pri"
                  style={{ background: tokens.brand, color: "#fff" }}
                >
                  Primary Action
                </button>
                <button type="button" className="zk-btn">
                  Secondary
                </button>
              </div>
            </div>

            {/* Two-Column Responsive Card Grid */}
            <div className="zk-pm-grid" style={{ display: "grid", gridTemplateColumns: selectedWidth >= 768 ? "1fr 1fr" : "1fr", gap: "12px" }}>
              <div className="zk-card">
                <b>Sample Feed Item</b>
                <p style={{ color: tokens.textMuted, fontSize: "13px" }}>
                  Card borders and surfaces adapt seamlessly to dark and light modes.
                </p>
              </div>
              <div className="zk-card">
                <b>Store Product Showcase</b>
                <p style={{ color: tokens.brand, fontWeight: 800 }}>₹1,250</p>
              </div>
            </div>
          </main>

          {/* Locked Global Dock Representation */}
          <div className="zk-pm-dock-lock">
            <span>Connect</span>
            <span>Shop</span>
            <span className="zk-pm-spark-slot" style={{ background: tokens.brand }}>Spark</span>
            <span>Move</span>
            <span>Work</span>
            <span>Learn</span>
          </div>
        </div>
      </div>
    </div>
  );
}
