// HOWDI Theme Studio — Create My Theme (22-Capability Workspace)
// Implements the full functional 22-tool customization suite with live preview, undo/redo, and WCAG contrast inspection.

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  ZEN_V2_LIGHT_TOKENS,
  ZEN_V2_DARK_TOKENS,
  HIGH_CONTRAST_TOKENS,
  APPROVED_PRIMARY_SWATCHES,
  ICON_CONTRACTS,
  MOTION_PRESETS,
  getContrastRatio,
  evaluateWcagCompliance,
  validateThemeTokens,
} from "./themeTokens.js";
import {
  saveThemeDraft,
  loadThemeDraft,
  clearThemeDraft,
  exportThemeToJson,
  importThemeFromJson,
} from "./themeStorageAdapter.js";
import { getCssVariablesInline } from "./themeEngineCore.js";

const MAX_HISTORY = 30;

export default function ThemeStudioWorkspace({
  initialTheme = null,
  accountRef = "me",
  onApplyTheme,
  onClose,
}) {
  // Theme identification
  const [themeName, setThemeName] = useState(() => initialTheme?.name || "My Custom Theme");
  const [modePreference, setModePreference] = useState(() => initialTheme?.modePreference || "system");

  // Editable tokens
  const [tokens, setTokens] = useState(() => {
    return { ...ZEN_V2_LIGHT_TOKENS, ...(initialTheme?.tokens || initialTheme?.lightTokens || {}) };
  });

  // Undo / Redo History Stack (Tool 19)
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Version Snapshots (Tool 21)
  const [snapshots, setSnapshots] = useState([]);

  // Preview Pillar Selection (Tool 18)
  const [previewPillar, setPreviewPillar] = useState("Home"); // Home | Connect | Shop | Work | Learn

  // Toast / Status Message
  const [statusMessage, setStatusMessage] = useState("");
  const showToast = (msg) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(""), 2600);
  };

  // Push state to history stack
  const pushState = useCallback((newTokens, newName, newMode) => {
    setHistory((prev) => {
      const nextSlice = prev.slice(0, historyIndex + 1);
      if (nextSlice.length >= MAX_HISTORY) nextSlice.shift();
      return [...nextSlice, { tokens: newTokens, name: newName, mode: newMode }];
    });
    setHistoryIndex((prev) => Math.min(MAX_HISTORY - 1, prev + 1));
  }, [historyIndex]);

  // Update a single token with history tracking
  const updateToken = (key, value) => {
    const next = { ...tokens, [key]: value };
    const { sanitized } = validateThemeTokens(next);
    setTokens(sanitized);
    pushState(sanitized, themeName, modePreference);
    // Autosave draft (Tool 20)
    saveThemeDraft(accountRef, { name: themeName, modePreference, tokens: sanitized });
  };

  // Tool 19: Undo action
  const handleUndo = () => {
    if (historyIndex > 0) {
      const targetIndex = historyIndex - 1;
      const target = history[targetIndex];
      setTokens(target.tokens);
      setThemeName(target.name);
      setModePreference(target.mode);
      setHistoryIndex(targetIndex);
      showToast("Undo applied");
    }
  };

  // Tool 19: Redo action
  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const targetIndex = historyIndex + 1;
      const target = history[targetIndex];
      setTokens(target.tokens);
      setThemeName(target.name);
      setModePreference(target.mode);
      setHistoryIndex(targetIndex);
      showToast("Redo applied");
    }
  };

  // Tool 20: Draft restoration on mount
  useEffect(() => {
    const draft = loadThemeDraft(accountRef);
    if (draft && draft.tokens) {
      setTokens(draft.tokens);
      if (draft.name) setThemeName(draft.name);
      if (draft.modePreference) setModePreference(draft.modePreference);
      pushState(draft.tokens, draft.name || themeName, draft.modePreference || modePreference);
    } else {
      pushState(tokens, themeName, modePreference);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Tool 17: Real-time WCAG AA / AAA Contrast Analysis
  const contrastAnalysis = useMemo(() => {
    const primaryOnCard = getContrastRatio(tokens.brand, tokens.cardBg);
    const textOnCard = getContrastRatio(tokens.textPrimary, tokens.cardBg);
    const mutedOnCard = getContrastRatio(tokens.textMuted, tokens.cardBg);
    const borderOnPage = getContrastRatio(tokens.cardBorder, tokens.pageBg);

    return {
      primaryAction: evaluateWcagCompliance(primaryOnCard, true),
      bodyText: evaluateWcagCompliance(textOnCard, false),
      mutedText: evaluateWcagCompliance(mutedOnCard, false),
      borderCard: evaluateWcagCompliance(borderOnPage, true),
      overallSafe: primaryOnCard >= 3.0 && textOnCard >= 4.5,
    };
  }, [tokens]);

  // Tool 21: Snapshot creation
  const handleCreateSnapshot = () => {
    const snap = {
      id: `snap-${Date.now()}`,
      name: `${themeName} (v${snapshots.length + 1})`,
      tokens: { ...tokens },
      timestamp: new Date().toLocaleTimeString(),
    };
    setSnapshots((prev) => [snap, ...prev.slice(0, 4)]);
    showToast(`Snapshot v${snapshots.length + 1} saved`);
  };

  // Tool 21: Restore snapshot
  const handleRestoreSnapshot = (snap) => {
    setTokens(snap.tokens);
    pushState(snap.tokens, themeName, modePreference);
    showToast(`Restored ${snap.name}`);
  };

  // Tool 22: JSON Export
  const handleExportJson = () => {
    const jsonStr = exportThemeToJson({ name: themeName, modePreference, tokens });
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${themeName.toLowerCase().replace(/[^a-z0-9]/g, "-")}.howdi-theme.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Theme exported as JSON");
  };

  // Tool 22: JSON Import
  const handleImportJson = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const res = importThemeFromJson(String(ev.target?.result || ""));
      if (res.success && res.theme) {
        setTokens(res.theme.tokens);
        setThemeName(res.theme.name);
        setModePreference(res.theme.modePreference);
        pushState(res.theme.tokens, res.theme.name, res.theme.modePreference);
        showToast("Theme imported successfully!");
      } else {
        showToast(`Import failed: ${res.error}`);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  // Reset to default
  const handleResetDefaults = () => {
    setTokens({ ...ZEN_V2_LIGHT_TOKENS });
    setThemeName("Zen V2 Classic");
    setModePreference("system");
    clearThemeDraft(accountRef);
    pushState(ZEN_V2_LIGHT_TOKENS, "Zen V2 Classic", "system");
    showToast("Reset to Zen V2 Classic");
  };

  // Apply to app
  const handleSaveAndApply = () => {
    const finalTheme = {
      id: `custom-${Date.now().toString(36)}`,
      name: themeName.trim() || "My Custom Theme",
      tokens,
      lightTokens: tokens,
      modePreference,
    };
    clearThemeDraft(accountRef);
    onApplyTheme?.(finalTheme);
    showToast("Theme applied to HOWDI!");
    onClose?.();
  };

  return (
    <div className="zk-theme-workspace" role="region" aria-label="Create My Theme Workspace">
      {/* Workspace Header */}
      <header className="zk-tw-head">
        <div className="zk-tw-head-left">
          <button type="button" className="zk-ib" onClick={onClose} aria-label="Close Theme Studio">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <div>
            <h1 className="zk-tw-title">Create My Theme</h1>
            <input
              type="text"
              className="zk-tw-name-input"
              value={themeName}
              maxLength={40}
              onChange={(e) => setThemeName(e.target.value)}
              placeholder="Theme name"
              aria-label="Theme Name"
            />
          </div>
        </div>

        <div className="zk-tw-head-actions">
          {/* Tool 19: Undo / Redo */}
          <button
            type="button"
            className="zk-tw-btn-icon"
            onClick={handleUndo}
            disabled={historyIndex <= 0}
            title="Undo"
            aria-label="Undo edit"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 10h11a5 5 0 0 1 5 5v2"/><path d="M7 6L3 10l4 4"/></svg>
          </button>
          <button
            type="button"
            className="zk-tw-btn-icon"
            onClick={handleRedo}
            disabled={historyIndex >= history.length - 1}
            title="Redo"
            aria-label="Redo edit"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10H10a5 5 0 0 0-5 5v2"/><path d="M17 6l4 4-4 4"/></svg>
          </button>

          <button type="button" className="zk-btn" onClick={handleResetDefaults}>Reset</button>
          <button type="button" className="zk-btn zk-btn-pri" onClick={handleSaveAndApply}>Apply Theme</button>
        </div>
      </header>

      {/* Main Workspace Body: Controls on left, Live Preview on right */}
      <div className="zk-tw-body">
        {/* Left Column: 22 Customization Capabilities */}
        <section className="zk-tw-controls" aria-label="Theme Customization Tools">
          {/* Tool 01: Mode Selector */}
          <div className="zk-tw-tool">
            <label className="zk-fl">1. Display Mode</label>
            <div className="zk-seg" role="radiogroup" aria-label="Mode">
              {[["light", "Light"], ["dark", "Dark"], ["system", "Auto System"], ["highContrast", "High Contrast"]].map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={modePreference === k}
                  onClick={() => { setModePreference(k); pushState(tokens, themeName, k); }}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* Tool 02: Primary Accent Palette */}
          <div className="zk-tw-tool">
            <label className="zk-fl">2. Primary Accent Color</label>
            <div className="zk-tw-swatches">
              {APPROVED_PRIMARY_SWATCHES.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  className={`zk-tw-swatch ${tokens.brand === sw.hex ? "active" : ""}`}
                  style={{ background: sw.hex }}
                  onClick={() => updateToken("brand", sw.hex)}
                  title={sw.name}
                  aria-label={`Select ${sw.name}`}
                />
              ))}
            </div>
          </div>

          {/* Tool 03: Secondary Tint */}
          <div className="zk-tw-tool">
            <label className="zk-fl">3. Chip & Highlight Tint</label>
            <div className="zk-tw-color-row">
              <input
                type="color"
                value={tokens.accentTile}
                onChange={(e) => updateToken("accentTile", e.target.value)}
                aria-label="Secondary Accent Color"
              />
              <span className="zk-tw-color-hex">{tokens.accentTile}</span>
            </div>
          </div>

          {/* Tool 04: Surface Tone & Depth */}
          <div className="zk-tw-tool">
            <label className="zk-fl">4. Card Surface Tone</label>
            <div className="zk-seg">
              {[["#FFFFFF", "Pure White"], ["#F8FAFC", "Soft Tint"], ["#121D3D", "Dark Blue"], ["#0A0A0A", "OLED Black"]].map(([bg, lbl]) => (
                <button
                  key={bg}
                  type="button"
                  aria-selected={tokens.cardBg === bg}
                  onClick={() => updateToken("cardBg", bg)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Tool 05: Page Background Tone */}
          <div className="zk-tw-tool">
            <label className="zk-fl">5. Page Canvas Background</label>
            <div className="zk-seg">
              {[["#F3F6FC", "Zen Mist"], ["#FFFFFF", "Clean White"], ["#0B1430", "Navy Night"], ["#000000", "True Pitch"]].map(([bg, lbl]) => (
                <button
                  key={bg}
                  type="button"
                  aria-selected={tokens.pageBg === bg}
                  onClick={() => updateToken("pageBg", bg)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Tool 06: Card Border Thickness */}
          <div className="zk-tw-tool">
            <label className="zk-fl">6. Card Border Weight</label>
            <div className="zk-seg">
              {[[1, "Hairline (1px)"], [2, "Standard (2px)"], [3, "Contrast (3px)"]].map(([w, lbl]) => (
                <button
                  key={w}
                  type="button"
                  aria-selected={tokens.cardBorderWidth === w}
                  onClick={() => updateToken("cardBorderWidth", w)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Tool 07: Corner Radius Engine */}
          <div className="zk-tw-tool">
            <div className="zk-tw-row-between">
              <label className="zk-fl">7. Corner Radius</label>
              <span className="zk-tw-val">{tokens.cardRadius}px</span>
            </div>
            <input
              type="range"
              min="0"
              max="28"
              step="2"
              value={tokens.cardRadius}
              onChange={(e) => updateToken("cardRadius", Number(e.target.value))}
              aria-label="Corner Radius Slider"
            />
          </div>

          {/* Tool 08: Card Spacing & Density */}
          <div className="zk-tw-tool">
            <label className="zk-fl">8. Card Spacing & Density</label>
            <div className="zk-seg">
              {[[10, "Compact (10px)"], [14, "Balanced (14px)"], [18, "Relaxed (18px)"]].map(([gap, lbl]) => (
                <button
                  key={gap}
                  type="button"
                  aria-selected={tokens.cardSpacing === gap}
                  onClick={() => updateToken("cardSpacing", gap)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Tool 09: Text Scaling */}
          <div className="zk-tw-tool">
            <label className="zk-fl">9. Typography Scale</label>
            <div className="zk-seg">
              {[[90, "90% Compact"], [100, "100% Normal"], [115, "115% Large"]].map(([scale, lbl]) => (
                <button
                  key={scale}
                  type="button"
                  aria-selected={tokens.textScale === scale}
                  onClick={() => updateToken("textScale", scale)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Tool 10: Typography Weight Preset */}
          <div className="zk-tw-tool">
            <label className="zk-fl">10. Typography Character</label>
            <div className="zk-seg">
              {[["standard", "Balanced Inter"], ["editorial", "Editorial Clarity"], ["compact", "Compact Data"]].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  aria-selected={tokens.typographyPreset === k}
                  onClick={() => updateToken("typographyPreset", k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Tool 11: Button Style Preset */}
          <div className="zk-tw-tool">
            <label className="zk-fl">11. Button Shape & Style</label>
            <div className="zk-seg">
              {[["solid", "Solid Filled"], ["soft", "Soft Tinted"], ["outline", "Outline"]].map(([st, lbl]) => (
                <button
                  key={st}
                  type="button"
                  aria-selected={tokens.buttonStyle === st}
                  onClick={() => updateToken("buttonStyle", st)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Tool 12: Icon Contract Selector */}
          <div className="zk-tw-tool">
            <label className="zk-fl">12. Icon Style (Contracts A-F)</label>
            <select
              className="zk-input"
              value={tokens.iconContract}
              onChange={(e) => updateToken("iconContract", e.target.value)}
              aria-label="Icon Contract"
            >
              {Object.entries(ICON_CONTRACTS).map(([k, val]) => (
                <option key={k} value={val.id}>{val.name}</option>
              ))}
            </select>
          </div>

          {/* Tool 13: Focus Ring Treatment */}
          <div className="zk-tw-tool">
            <label className="zk-fl">13. Focus Ring Visibility (WCAG 3:1)</label>
            <div className="zk-seg">
              {[["#1F5AF6", "Cobalt (Standard)"], ["#000000", "Black (High Contrast)"], ["#D97706", "Amber Ring"]].map(([c, lbl]) => (
                <button
                  key={c}
                  type="button"
                  aria-selected={tokens.focusRingColor === c}
                  onClick={() => updateToken("focusRingColor", c)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Tool 14: Glow Layer Intensity */}
          <div className="zk-tw-tool">
            <label className="zk-fl">14. Interactive Glow Layer</label>
            <div className="zk-seg">
              {[["off", "Off (0%)"], ["subtle", "Subtle (12%)"], ["standard", "Standard (24%)"], ["bold", "Electric (40%)"]].map(([gl, lbl]) => (
                <button
                  key={gl}
                  type="button"
                  aria-selected={tokens.glowLevel === gl}
                  onClick={() => updateToken("glowLevel", gl)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {/* Tool 15: Motion Profile Selection */}
          <div className="zk-tw-tool">
            <label className="zk-fl">15. Motion Profile (MOT-01..07)</label>
            <select
              className="zk-input"
              value={tokens.motionPreset}
              onChange={(e) => updateToken("motionPreset", e.target.value)}
              aria-label="Motion Preset"
            >
              {Object.entries(MOTION_PRESETS).map(([k, val]) => (
                <option key={k} value={k}>{k}: {val.name}</option>
              ))}
            </select>
          </div>

          {/* Tool 16: Safe Dock & Header Protection Lock */}
          <div className="zk-tw-tool zk-tw-lock-box">
            <div className="zk-tw-lock-header">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              <b>16. Protected Shell Invariants</b>
            </div>
            <p className="zk-tw-lock-desc">
              The 6 dock pillars (Connect, Shop, Spark, Move, Work, Learn) and the HOWDI logo header remain locked in canonical layout. No theme can reposition Spark or hide Home.
            </p>
          </div>

          {/* Tool 17: Contrast Inspector */}
          <div className="zk-tw-tool zk-tw-contrast-box">
            <label className="zk-fl">17. Real-Time WCAG Contrast Inspector</label>
            <div className="zk-tw-contrast-grid">
              <div className="zk-tw-metric">
                <small>Action / Card</small>
                <b>{contrastAnalysis.primaryAction.ratio}:1</b>
                <span className={`zk-pill ${contrastAnalysis.primaryAction.passAA ? "ok" : "err"}`}>
                  {contrastAnalysis.primaryAction.rating}
                </span>
              </div>
              <div className="zk-tw-metric">
                <small>Body / Card</small>
                <b>{contrastAnalysis.bodyText.ratio}:1</b>
                <span className={`zk-pill ${contrastAnalysis.bodyText.passAA ? "ok" : "err"}`}>
                  {contrastAnalysis.bodyText.rating}
                </span>
              </div>
              <div className="zk-tw-metric">
                <small>Muted / Card</small>
                <b>{contrastAnalysis.mutedText.ratio}:1</b>
                <span className={`zk-pill ${contrastAnalysis.mutedText.passAA ? "ok" : "warn"}`}>
                  {contrastAnalysis.mutedText.rating}
                </span>
              </div>
            </div>
          </div>

          {/* Tool 21: Snapshot Versions */}
          <div className="zk-tw-tool">
            <div className="zk-tw-row-between">
              <label className="zk-fl">21. Version Snapshots</label>
              <button type="button" className="zk-link" onClick={handleCreateSnapshot}>+ Save Snapshot</button>
            </div>
            {snapshots.length === 0 ? (
              <p className="zk-tw-muted-note">No snapshots taken yet.</p>
            ) : (
              <div className="zk-tw-snap-list">
                {snapshots.map((s) => (
                  <button key={s.id} type="button" className="zk-tw-snap-item" onClick={() => handleRestoreSnapshot(s)}>
                    <span>{s.name}</span>
                    <small>{s.timestamp}</small>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tool 22: JSON Import / Export */}
          <div className="zk-tw-tool">
            <label className="zk-fl">22. Theme JSON Import &amp; Export</label>
            <div className="zk-tw-btn-group">
              <button type="button" className="zk-btn" onClick={handleExportJson}>Export .howdi-theme.json</button>
              <label className="zk-btn zk-tw-upload-btn">
                Import JSON
                <input type="file" accept=".json,application/json" onChange={handleImportJson} hidden />
              </label>
            </div>
          </div>
        </section>

        {/* Right Column: Tool 18 Interactive Multi-Pillar Live Preview */}
        <section className="zk-tw-preview-pane" aria-label="Interactive Preview Pane">
          <div className="zk-tw-prev-tabs">
            <span className="zk-tw-prev-label">18. Live Preview Pillar:</span>
            {["Home", "Connect", "Shop", "Work", "Learn"].map((p) => (
              <button
                key={p}
                type="button"
                className={`zk-tw-pill-tab ${previewPillar === p ? "active" : ""}`}
                onClick={() => setPreviewPillar(p)}
              >
                {p}
              </button>
            ))}
          </div>

          {/* Simulated App Viewport applying active custom tokens */}
          <div
            className="zk-tw-viewport"
            style={{
              "--z-cobalt": tokens.brand,
              "--z-page": tokens.pageBg,
              "--z-card": tokens.cardBg,
              "--z-line": tokens.cardBorder,
              "--z-ink": tokens.textPrimary,
              "--z-ink2": tokens.textSecondary,
              "--z-muted": tokens.textMuted,
              "--z-soft": tokens.accentSoft,
              "--z-tile": tokens.accentTile,
              borderRadius: `${tokens.cardRadius}px`,
            }}
          >
            {/* Header Simulation */}
            <div className="zk-tw-sim-header">
              <b>HOWDI<span style={{ color: tokens.brand }}>.</span></b>
              <span className="zk-pill">{previewPillar} Pillar</span>
            </div>

            {/* Content Simulation based on selected pillar */}
            <div className="zk-tw-sim-content" style={{ gap: `${tokens.cardSpacing}px` }}>
              {previewPillar === "Home" && (
                <>
                  <div className="zk-card" style={{ borderRadius: `${tokens.cardRadius}px` }}>
                    <h3>Welcome to HOWDI</h3>
                    <p style={{ color: tokens.textMuted, fontSize: "13px" }}>One identity. 6 permanent pillars.</p>
                    <button type="button" className="zk-btn zk-btn-pri" style={{ background: tokens.brand, color: "#fff", marginTop: "10px" }}>
                      Explore Services
                    </button>
                  </div>
                  <div className="zk-card" style={{ borderRadius: `${tokens.cardRadius}px` }}>
                    <b>Today in Telangana</b>
                    <small style={{ color: tokens.textMuted }}>Mandi prices &amp; local updates</small>
                  </div>
                </>
              )}

              {previewPillar === "Connect" && (
                <div className="zk-card" style={{ borderRadius: `${tokens.cardRadius}px` }}>
                  <b>@anita_textiles shared a Story</b>
                  <p style={{ color: tokens.textSecondary, marginTop: "6px" }}>New hand-spun cotton blankets ready this week in Hanamkonda.</p>
                  <span className="zk-pill ok">Verified Creator</span>
                </div>
              )}

              {previewPillar === "Shop" && (
                <div className="zk-card" style={{ borderRadius: `${tokens.cardRadius}px` }}>
                  <b>Handmade Terracotta Diya Set</b>
                  <p style={{ color: tokens.brand, fontWeight: 800, fontSize: "16px" }}>₹450</p>
                  <button type="button" className="zk-btn zk-btn-pri" style={{ background: tokens.brand, color: "#fff" }}>Add to Cart</button>
                </div>
              )}

              {previewPillar === "Work" && (
                <div className="zk-card" style={{ borderRadius: `${tokens.cardRadius}px` }}>
                  <b>Suresh Kumar — Master Carpenter</b>
                  <small style={{ color: tokens.textMuted }}>4.8 ★ · 42 tasks completed</small>
                  <button type="button" className="zk-btn" style={{ marginTop: "10px" }}>Book Service</button>
                </div>
              )}

              {previewPillar === "Learn" && (
                <div className="zk-card" style={{ borderRadius: `${tokens.cardRadius}px` }}>
                  <b>Zilla Parishad High School Circular</b>
                  <small style={{ color: tokens.textMuted }}>PTM scheduled for Saturday morning</small>
                  <span className="zk-pill" style={{ marginTop: "8px" }}>Official Notice</span>
                </div>
              )}
            </div>

            {/* Simulated Dock Anchor showing invariants */}
            <div className="zk-tw-sim-dock">
              <span>Connect</span>
              <span>Shop</span>
              <span className="zk-tw-sim-spark" style={{ background: tokens.brand }}>Spark</span>
              <span>Move</span>
              <span>Work</span>
              <span>Learn</span>
            </div>
          </div>
        </section>
      </div>

      {statusMessage && <div className="zk-tw-toast" role="status">{statusMessage}</div>}
    </div>
  );
}
