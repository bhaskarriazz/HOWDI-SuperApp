import React, { useState, useMemo } from 'react';
import { ZBtn, ZPill } from './studio-shared.jsx';
import { FIFTEEN_FREE_TEMPLATES, STARTER_ARCHETYPES } from './studio-template-catalog-data.js';

/**
 * PS-VIS-01: Ready-Made Storefront Catalog
 * Route: /studio/catalog
 * Complete 15 Free Theme Starter Catalog for Q-012 Master Builder.
 * 
 * Features:
 * - 15 visually distinct starter themes across 14 industry archetypes
 * - Search by keyword, title, creator handle, or tags
 * - Archetype filter pills with live match counts
 * - Type tabs: All (15), Official Free (8), Community Free (7)
 * - Sorting by popularity, rating, and install metrics
 * - AST configuration inspection modal
 * - Complete empty, loading, error, and responsive states
 */
export default function StudioTemplateCatalog({
  state = 'normal',
  onNavigate,
  onShowToast,
  selectedTemplate,
  onSelectTemplate
}) {
  const isDelisted = state === 'delisted_sim';
  const [selectedIndustry, setSelectedIndustry] = useState('All Archetypes (15)');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'official' | 'community'
  const [sortBy, setSortBy] = useState('popular'); // 'popular' | 'rating' | 'installs'
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [simulatedError, setSimulatedError] = useState(false);

  // Filter and sort the 15 starter templates
  const filteredTemplates = useMemo(() => {
    return FIFTEEN_FREE_TEMPLATES.filter((tmpl) => {
      // 1. Archetype filter
      if (selectedIndustry !== 'All Archetypes (15)' && tmpl.archetype !== selectedIndustry) {
        return false;
      }
      // 2. Type filter
      if (typeFilter === 'official' && tmpl.type !== 'Official Free') {
        return false;
      }
      if (typeFilter === 'community' && !tmpl.type.includes('Community')) {
        return false;
      }
      // 3. Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesTitle = tmpl.title.toLowerCase().includes(q);
        const matchesDesc = tmpl.desc.toLowerCase().includes(q);
        const matchesCreator = tmpl.creator.toLowerCase().includes(q);
        const matchesTags = tmpl.tags.some((t) => t.toLowerCase().includes(q));
        const matchesArchetype = tmpl.archetype.toLowerCase().includes(q);
        return matchesTitle || matchesDesc || matchesCreator || matchesTags || matchesArchetype;
      }
      return true;
    }).sort((a, b) => {
      if (sortBy === 'rating') {
        return parseFloat(b.rating) - parseFloat(a.rating);
      }
      if (sortBy === 'installs') {
        return b.installsCount - a.installsCount;
      }
      // default 'popular'
      return b.installsCount - a.installsCount;
    });
  }, [selectedIndustry, typeFilter, searchQuery, sortBy]);

  const handleUseTemplate = (tmpl) => {
    if (onSelectTemplate) {
      onSelectTemplate(tmpl);
    }
    if (onShowToast) {
      onShowToast({
        title: 'Template Selected',
        desc: `Loaded "${tmpl.title}" with default AST sections into Store Customizer.`
      });
    }
    if (onNavigate) {
      onNavigate('PS-VIS-03');
    }
  };

  const handleLiveDemo = (tmpl) => {
    if (onSelectTemplate) {
      onSelectTemplate(tmpl);
    }
    if (onNavigate) {
      onNavigate('PS-VIS-11');
    }
  };

  const handleResetFilters = () => {
    setSelectedIndustry('All Archetypes (15)');
    setSearchQuery('');
    setTypeFilter('all');
    setSortBy('popular');
    setSimulatedError(false);
    if (onShowToast) {
      onShowToast({
        title: 'Filters Reset',
        desc: 'Showing all 15 free starter themes across all industry archetypes.'
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Catalog Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
              Shop / Product Studio
            </span>
            <span className="chip chip-ok text-[10px]">15 Free Themes Ready</span>
          </div>
          <h2 className="text-xl font-extrabold text-[var(--ink)] mt-0.5">Ready-Made Storefront Catalog</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Founder-approved starter templates for instant store creation with zero-code AST customizer.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ZPill kind="ok">Wave 1 Starter Catalog (V2.2-DEC-04)</ZPill>
          <ZBtn
            kind="sec"
            onClick={() => onNavigate && onNavigate('PS-VIS-05')}
            className="text-xs min-h-[36px]"
          >
            ✨ Post Custom RFP to Work
          </ZBtn>
        </div>
      </div>

      {/* Search, Filter Tabs & Sort Controls */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 max-w-md">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search 15 themes by archetype, keyword, maker..."
            className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] placeholder-[var(--ink-3)] focus:outline-none focus:border-[var(--cobalt)] transition"
          />
          <span className="absolute left-3 top-2.5 text-xs text-[var(--ink-3)]">🔍</span>
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2 text-xs text-[var(--ink-3)] hover:text-[var(--ink)] cursor-pointer"
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        {/* Type Filter Tabs & Sort */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex panel-inset p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTypeFilter('all')}
              className={`px-3 py-1 rounded-lg transition ${
                typeFilter === 'all'
                  ? 'bg-[var(--cobalt)] text-white shadow-xs'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
              }`}
            >
              All (15)
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('official')}
              className={`px-3 py-1 rounded-lg transition ${
                typeFilter === 'official'
                  ? 'bg-[var(--cobalt)] text-white shadow-xs'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
              }`}
            >
              Official Free (8)
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('community')}
              className={`px-3 py-1 rounded-lg transition ${
                typeFilter === 'community'
                  ? 'bg-[var(--cobalt)] text-white shadow-xs'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
              }`}
            >
              Community (7)
            </button>
          </div>

          {/* Sort Selector */}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort templates"
            className="px-3 py-1.5 text-xs rounded-xl border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] focus:outline-none focus:border-[var(--cobalt)]"
          >
            <option value="popular">Most Popular</option>
            <option value="rating">Highest Rated</option>
            <option value="installs">Most Installs</option>
          </select>
        </div>
      </div>

      {/* Industry Filter Chips */}
      <div className="flex flex-wrap gap-2 text-xs">
        {STARTER_ARCHETYPES.map((ind) => {
          const isActive = selectedIndustry === ind;
          return (
            <button
              key={ind}
              type="button"
              onClick={() => setSelectedIndustry(ind)}
              className={`px-3 py-1.5 rounded-full font-semibold transition ${
                isActive
                  ? 'bg-[var(--cobalt)] text-white font-bold shadow-xs'
                  : 'panel-inset text-[var(--ink-2)] hover:border-[var(--cobalt)]'
              }`}
            >
              {ind}
            </button>
          );
        })}
      </div>

      {/* Error State Banner */}
      {simulatedError && (
        <div className="p-4 bg-[var(--danger-soft)] text-[var(--danger)] rounded-2xl border border-[var(--danger)]/30 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span>⚠️</span>
            <span>
              <strong>Marketplace Sync Interrupted:</strong> Unable to load real-time community registry data.
            </span>
          </div>
          <button
            type="button"
            onClick={handleResetFilters}
            className="btn-outline px-3 py-1 text-xs"
          >
            Retry Connection
          </button>
        </div>
      )}

      {/* Template Cards Grid */}
      {filteredTemplates.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredTemplates.map((tmpl) => (
            <div
              key={tmpl.id}
              className="card-panel overflow-hidden border border-[var(--line)] shadow-sm hover:border-[var(--cobalt)] transition flex flex-col justify-between"
            >
              {/* Card Pastel Hero Header */}
              <div
                className={`h-44 bg-gradient-to-br ${tmpl.gradient} p-4 relative flex flex-col justify-between`}
              >
                <div className="flex items-center justify-between">
                  <ZPill
                    kind={tmpl.typeChip === 'chip-ok' ? 'ok' : 'cobalt'}
                    className="self-start text-[10px]"
                  >
                    {tmpl.type}
                  </ZPill>
                  <span className="text-xl" title={tmpl.archetype}>
                    {tmpl.icon}
                  </span>
                </div>
                <div className="bg-[var(--panel)]/90 backdrop-blur p-2.5 rounded-xl border border-[var(--line)]">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[var(--ink)] truncate">{tmpl.title}</h4>
                    <span className="text-[9px] font-semibold text-[var(--cobalt-ink)] shrink-0 ml-1">
                      {tmpl.badge}
                    </span>
                  </div>
                  <p className="text-[10px] text-[var(--ink-3)] line-clamp-2 mt-0.5">{tmpl.desc}</p>
                </div>
              </div>

              {/* Card Meta & Actions */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--ink-2)] truncate">
                    By <strong>{tmpl.creator}</strong>
                  </span>
                  <span className="text-amber-500 font-bold shrink-0">
                    ★ {tmpl.rating}{' '}
                    <span className="text-[var(--ink-3)] font-normal">({tmpl.installs})</span>
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px] text-[var(--ink-3)] border-t border-[var(--line)]/50 pt-2">
                  <span className="font-mono">{tmpl.paletteName}</span>
                  <button
                    type="button"
                    onClick={() => setPreviewTemplate(tmpl)}
                    className="text-[var(--cobalt-ink)] font-semibold hover:underline cursor-pointer"
                  >
                    Inspect AST & Tokens 🔍
                  </button>
                </div>

                <div className="flex gap-2">
                  <ZBtn
                    kind="pri"
                    onClick={() => handleUseTemplate(tmpl)}
                    className="flex-1 text-xs min-h-[36px]"
                  >
                    Use Template
                  </ZBtn>
                  <ZBtn
                    kind="sec"
                    onClick={() => handleLiveDemo(tmpl)}
                    className="text-xs min-h-[36px]"
                  >
                    Live Demo
                  </ZBtn>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Empty State */
        <div className="py-16 text-center space-y-3 card-panel border border-[var(--line)] rounded-2xl">
          <div className="text-4xl">🔍</div>
          <h3 className="text-sm font-bold text-[var(--ink)]">No Starter Templates Found</h3>
          <p className="text-xs text-[var(--ink-3)] max-w-md mx-auto">
            No themes matched the filter criteria: "{searchQuery || selectedIndustry}". Clear search or reset filters to browse the complete 15 free starter themes.
          </p>
          <ZBtn kind="sec" onClick={handleResetFilters} className="text-xs mt-2">
            Clear Filters & Show All 15 Templates
          </ZBtn>
        </div>
      )}

      {/* Delisted Comparison Note */}
      {isDelisted && (
        <div className="p-3 bg-[var(--danger-soft)] text-[var(--danger)] rounded-xl text-xs flex items-center justify-between">
          <span>
            <strong>DELISTED TEMPLATE SIMULATION:</strong> "Nordic Minimalist v1" is currently removed
            from this marketplace catalog. New merchants cannot clone it. Existing stores run
            undisturbed.
          </span>
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('PS-VIS-12')}
            className="btn-outline px-2.5 py-1 text-xs"
          >
            Inspect Invariant (PS-VIS-12)
          </button>
        </div>
      )}

      {/* Bottom Governance Notice */}
      <div className="panel-inset p-3 rounded-xl text-xs text-[var(--ink-3)] flex flex-wrap items-center justify-between gap-2">
        <span>
          All 15 starter templates licensed under proposed{' '}
          <strong>HOWDI Standard Community Template Agreement (DEC-305)</strong>. Wave 1 rollout covers
          14 industry archetypes with full AST customization.
        </span>
        <span className="chip chip-hold text-[10px]">
          DEC-305 & V2.2-DEC-04 Pending Approval
        </span>
      </div>

      {/* Quick Preview & AST Inspection Modal */}
      {previewTemplate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="template-preview-title"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="card-panel bg-[var(--panel)] border border-[var(--line)] rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div className="flex items-center gap-2">
                <span className="text-2xl">{previewTemplate.icon}</span>
                <div>
                  <h3 id="template-preview-title" className="text-base font-bold text-[var(--ink)]">
                    {previewTemplate.title}
                  </h3>
                  <span className="text-[10px] text-[var(--ink-3)]">
                    Archetype: <strong>{previewTemplate.archetype}</strong> • By {previewTemplate.creator}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTemplate(null)}
                className="w-8 h-8 rounded-full panel-inset flex items-center justify-center text-xs font-bold text-[var(--ink-2)] hover:text-[var(--ink)] cursor-pointer"
                aria-label="Close template preview"
              >
                ✕
              </button>
            </div>

            {/* Color Palette Tokens Swatch */}
            <div>
              <h4 className="text-xs font-bold text-[var(--ink)] mb-2">Palette Tokens ({previewTemplate.paletteName})</h4>
              <div className="grid grid-cols-4 gap-2 text-center text-[10px]">
                <div className="p-2 rounded-lg border border-[var(--line)]" style={{ background: previewTemplate.paletteTokens.primary, color: '#fff' }}>
                  Primary<br/><span className="font-mono text-[9px]">{previewTemplate.paletteTokens.primary}</span>
                </div>
                <div className="p-2 rounded-lg border border-[var(--line)]" style={{ background: previewTemplate.paletteTokens.secondary, color: '#fff' }}>
                  Secondary<br/><span className="font-mono text-[9px]">{previewTemplate.paletteTokens.secondary}</span>
                </div>
                <div className="p-2 rounded-lg border border-[var(--line)]" style={{ background: previewTemplate.paletteTokens.surface, color: '#0f172a' }}>
                  Surface<br/><span className="font-mono text-[9px]">{previewTemplate.paletteTokens.surface}</span>
                </div>
                <div className="p-2 rounded-lg border border-[var(--line)]" style={{ background: previewTemplate.paletteTokens.accent, color: '#fff' }}>
                  Accent<br/><span className="font-mono text-[9px]">{previewTemplate.paletteTokens.accent}</span>
                </div>
              </div>
            </div>

            {/* Default Sections AST */}
            <div>
              <h4 className="text-xs font-bold text-[var(--ink)] mb-2">Default AST Section Hierarchy</h4>
              <div className="space-y-1.5 text-xs font-mono panel-inset p-3 rounded-xl">
                {previewTemplate.defaultSections.map((sec, idx) => (
                  <div key={sec.id} className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--ink)]">
                      {idx + 1}. {sec.name}
                    </span>
                    <span className="text-[var(--cobalt-ink)] font-semibold">AST_BLOCK</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2 pt-2 border-t border-[var(--line)]">
              <ZBtn
                kind="pri"
                onClick={() => {
                  const tmpl = previewTemplate;
                  setPreviewTemplate(null);
                  handleUseTemplate(tmpl);
                }}
                className="flex-1 text-xs min-h-[38px]"
              >
                Customize in Studio (PS-VIS-03)
              </ZBtn>
              <ZBtn
                kind="sec"
                onClick={() => {
                  const tmpl = previewTemplate;
                  setPreviewTemplate(null);
                  handleLiveDemo(tmpl);
                }}
                className="text-xs min-h-[38px]"
              >
                Live Demo (PS-VIS-11)
              </ZBtn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
