// HOWDI Theme Studio — Theme Catalogue View
// Browse approved collections, search by keywords, filter categories, and preview/apply themes.

import React, { useState, useMemo } from "react";
import {
  NAMED_THEMES,
  TECHNICAL_CATEGORIES,
  LIFESTYLE_COLLECTIONS,
  queryThemeCatalogue,
} from "./themeCatalogue.js";
import { getContrastRatio, evaluateWcagCompliance } from "./themeTokens.js";

export default function ThemeStudioCatalogView({
  activeThemeId = "zen-classic",
  onSelectTheme,
  onOpenPreview,
  onOpenCustomizer,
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

  const toggleFavorite = (id) => {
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

  const filteredThemes = useMemo(() => {
    return queryThemeCatalogue({
      query: searchQuery,
      category: selectedCategory,
      collection: selectedCollection,
    });
  }, [searchQuery, selectedCategory, selectedCollection]);

  return (
    <div className="zk-catalog-view" role="region" aria-label="HOWDI Theme Catalogue">
      {/* Top Header */}
      <header className="zk-cat-head">
        <div className="zk-cat-head-left">
          <button type="button" className="zk-ib" onClick={onClose} aria-label="Back">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <div>
            <h1 style={{ fontSize: "22px", fontWeight: 800 }}>Theme Studio</h1>
            <small style={{ color: "var(--z-muted)" }}>60 approved styles &amp; collections</small>
          </div>
        </div>

        <button type="button" className="zk-btn zk-btn-pri" onClick={onOpenCustomizer}>
          + Create My Theme
        </button>
      </header>

      {/* Search Bar */}
      <div className="zk-search zk-cat-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by name, lifestyle or category..."
          aria-label="Search Themes"
        />
        {searchQuery && (
          <button type="button" onClick={() => setSearchQuery("")} aria-label="Clear Search">
            ×
          </button>
        )}
      </div>

      {/* Category Filter Chips */}
      <div className="zk-chips scroll zk-cat-chips" role="tablist" aria-label="Categories">
        <button
          type="button"
          role="tab"
          aria-selected={selectedCategory === "all"}
          className={selectedCategory === "all" ? "on" : ""}
          onClick={() => setSelectedCategory("all")}
        >
          All Categories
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
            >
              {/* Card Color Strip Preview */}
              <div
                className="zk-cat-swatch-strip"
                style={{
                  background: `linear-gradient(135deg, ${t.brand} 0%, ${t.accentSoft} 100%)`,
                }}
              >
                <button
                  type="button"
                  className={`zk-cat-fav-btn ${isFav ? "active" : ""}`}
                  onClick={() => toggleFavorite(theme.id)}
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
              </div>

              {/* Action Buttons */}
              <div className="zk-cat-actions">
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
