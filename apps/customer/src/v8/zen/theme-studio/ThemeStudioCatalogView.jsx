// HOWDI Theme Studio — Theme Catalogue View (Screens S01, S02, S03, S07, S08)
// Browse approved collections, search by keywords, filter categories, inspect details, and preview/apply themes.

import React, { useState, useMemo } from "react";
import {
  NAMED_THEMES,
  TECHNICAL_CATEGORIES,
  LIFESTYLE_COLLECTIONS,
  queryThemeCatalogue,
} from "./themeCatalogue.js";
import { getContrastRatio, evaluateWcagCompliance } from "./themeTokens.js";
import { loadThemeDraft } from "./themeStorageAdapter.js";

export default function ThemeStudioCatalogView({
  activeThemeId = "zen-classic",
  accountRef = "me",
  onSelectTheme,
  onOpenPreview,
  onOpenCustomizer,
  onOpenDetail,
  onResetZenClassic,
  onClose,
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedCollection, setSelectedCollection] = useState("all");
  const [favorites, setFavorites] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("howdi.theme.favorites") || '["zen-classic"]');
    } catch {
      return ["zen-classic"];
    }
  });

  const toggleFavorite = (id, e) => {
    e?.stopPropagation();
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem("howdi.theme.favorites", JSON.stringify(next));
      } catch {
        // Ignore storage exceptions
      }
      return next;
    });
  };

  // Check for local custom draft (S07)
  const localDraft = useMemo(() => {
    try {
      return loadThemeDraft(accountRef);
    } catch {
      return null;
    }
  }, [accountRef]);

  const filteredThemes = useMemo(() => {
    if (selectedCategory === "my-themes") {
      return NAMED_THEMES.filter((t) => favorites.includes(t.id));
    }
    return queryThemeCatalogue({
      query: searchQuery,
      category: selectedCategory,
      collection: selectedCollection,
    });
  }, [searchQuery, selectedCategory, selectedCollection, favorites]);

  return (
    <div className="zk-catalog-view" role="region" aria-label="HOWDI Theme Catalogue">
      {/* S01: Top Header & Spotlight */}
      <header className="zk-cat-head">
        <div className="zk-cat-head-left">
          <button type="button" className="zk-ib" onClick={onClose} aria-label="Back">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <div>
            <h1 style={{ fontSize: "22px", fontWeight: 800, margin: 0 }}>Theme Studio</h1>
            <small style={{ color: "var(--z-muted)" }}>30 approved styles &amp; 16 technical categories</small>
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          {/* S08: Restore Zen V2 Classic */}
          <button
            type="button"
            className="zk-btn zk-btn-soft"
            onClick={onResetZenClassic}
            title="Reset all tokens immediately to the canonical Zen V2 Classic baseline"
          >
            Restore Zen Classic
          </button>

          {/* S06: Create My Theme (Customizer Workspace) */}
          <button type="button" className="zk-btn zk-btn-pri" onClick={onOpenCustomizer}>
            + Create My Theme
          </button>
        </div>
      </header>

      {/* S01 / S05: Search Bar */}
      <div className="zk-search zk-cat-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by name, category, or color..."
          aria-label="Search Themes"
        />
        {searchQuery && (
          <button type="button" onClick={() => setSearchQuery("")} aria-label="Clear Search">
            ×
          </button>
        )}
      </div>

      {/* S02: Category Filter Chips & S07 My Themes */}
      <div className="zk-chips scroll zk-cat-chips" role="tablist" aria-label="Categories">
        <button
          type="button"
          role="tab"
          aria-selected={selectedCategory === "all"}
          className={selectedCategory === "all" ? "on" : ""}
          onClick={() => setSelectedCategory("all")}
        >
          All Themes (30)
        </button>

        {/* S07: My Themes Tab */}
        <button
          type="button"
          role="tab"
          aria-selected={selectedCategory === "my-themes"}
          className={selectedCategory === "my-themes" ? "on" : ""}
          onClick={() => setSelectedCategory("my-themes")}
        >
          ★ Favorites &amp; My Themes ({favorites.length + (localDraft ? 1 : 0)})
        </button>

        {TECHNICAL_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={selectedCategory === cat.id}
            className={selectedCategory === cat.id ? "on" : ""}
            onClick={() => setSelectedCategory(cat.id)}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* S07: Local Custom Draft Banner if present */}
      {selectedCategory === "my-themes" && localDraft && (
        <div className="zk-card" style={{ padding: "14px 18px", border: "1px dashed var(--z-cobalt)", background: "var(--z-soft)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontWeight: 800, fontSize: "14px" }}>Local Draft: {localDraft.name || "Unsaved Custom Theme"}</div>
            <small style={{ color: "var(--z-muted)" }}>Autosaved on this device. Ready to edit in Customizer.</small>
          </div>
          <button type="button" className="zk-btn zk-btn-pri" onClick={onOpenCustomizer}>
            Resume Customizing
          </button>
        </div>
      )}

      {/* Theme Cards Grid */}
      <div className="zk-cat-grid" role="list" aria-label="Themes List">
        {filteredThemes.map((theme) => {
          const isActive = theme.id === activeThemeId;
          const isFav = favorites.includes(theme.id);
          const t = theme.lightTokens || theme.tokens;
          const cr = getContrastRatio(t.brand, t.cardBg);
          const wcag = evaluateWcagCompliance(cr, true);

          return (
            <article
              key={theme.id}
              className={`zk-card zk-cat-card ${isActive ? "zk-cat-active" : ""}`}
              role="listitem"
              onClick={() => onOpenDetail?.(theme)}
              style={{ cursor: "pointer" }}
            >
              {/* Card Color Strip Preview */}
              <div
                className="zk-cat-swatch-strip"
                style={{
                  background: `linear-gradient(135deg, ${t.brand} 0%, ${t.accentSoft || t.pageBg} 100%)`,
                }}
              >
                <button
                  type="button"
                  className={`zk-cat-fav-btn ${isFav ? "active" : ""}`}
                  onClick={(e) => toggleFavorite(theme.id, e)}
                  aria-label={isFav ? `Remove ${theme.name} from favorites` : `Add ${theme.name} to favorites`}
                >
                  ★
                </button>
                {isActive && <span className="zk-pill ok zk-cat-active-pill">Active</span>}
              </div>

              {/* Theme Meta */}
              <div className="zk-cat-meta">
                <div className="zk-cat-title-row">
                  <b>{theme.name}</b>
                  <span className={`zk-pill ${wcag.passAA ? "ok" : "warn"}`}>{wcag.rating}</span>
                </div>
                <p className="zk-cat-desc">{theme.description}</p>
                {theme.id === "high-contrast" && (
                  <div style={{ fontSize: "11px", color: "var(--z-muted)", marginTop: "4px" }}>
                    High contrast WCAG 2.1 AA/AAA visual preset for enhanced legibility.
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="zk-cat-actions" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="zk-btn"
                  onClick={() => onOpenDetail?.(theme)}
                >
                  Detail
                </button>
                <button
                  type="button"
                  className="zk-btn"
                  onClick={() => onOpenPreview?.(theme)}
                >
                  Preview
                </button>
                <button
                  type="button"
                  className={`zk-btn ${isActive ? "zk-btn-soft" : "zk-btn-pri"}`}
                  onClick={() => onSelectTheme?.(theme)}
                  disabled={isActive}
                >
                  {isActive ? "Applied" : "Apply"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
