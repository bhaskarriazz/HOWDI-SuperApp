import React, { useState } from 'react';
import { ZBtn, ZPill } from './studio-shared.jsx';

/**
 * PS-VIS-03: Visual Storefront & Page Customizer (BZ06)
 * Route: /studio/customizer
 * Visual storefront editor allowing merchants to toggle layout sections,
 * reorder sections via accessible up/down controls, switch color palettes,
 * change active pages, and preview rendered AST.
 */
export default function StudioStoreCustomizer({
  state = 'normal',
  onNavigate,
  onShowToast,
  selectedTemplate,
  bagCount = 1
}) {
  const [activePage, setActivePage] = useState('Home Page');
  const [palette, setPalette] = useState('Indigo Calm');
  const [sections, setSections] = useState([
    { id: 0, name: 'Hero Banner', on: true },
    { id: 1, name: 'Featured Offerings', on: true },
    { id: 2, name: 'Maker Story Video', on: true },
    { id: 3, name: 'Verified Customer Reviews', on: true },
    { id: 4, name: 'Footer & Trust Badges', on: true }
  ]);

  const toggleSection = (idx) => {
    const target = sections[idx];
    if (!target) return;
    const nextOn = !target.on;
    setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, on: nextOn } : s)));
    onShowToast && onShowToast({
      title: 'Section Toggled',
      desc: `${target.name} is now ${nextOn ? 'VISIBLE' : 'HIDDEN'} in local AST canvas.`
    });
  };

  const moveSection = (idx, direction) => {
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= sections.length) return;
    const item = sections[idx];
    setSections((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[targetIdx];
      next[targetIdx] = temp;
      return next;
    });
    onShowToast && onShowToast({
      title: 'Section Reordered',
      desc: `Moved "${item.name}" ${direction}. AST order updated.`
    });
  };

  const handlePaletteChange = (pal) => {
    setPalette(pal);
    onShowToast && onShowToast({
      title: 'Palette Applied',
      desc: `Applied ${pal} theme tokens to local preview canvas.`
    });
  };

  const handlePageChange = (pg) => {
    setActivePage(pg);
    onShowToast && onShowToast({
      title: 'Page Switched',
      desc: `Visual canvas switched to: ${pg}`
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Editor Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
        <div className="flex items-center gap-3">
          <ZBtn
            kind="sec"
            onClick={() => onNavigate && onNavigate('PS-VIS-01')}
            className="px-3 py-1 text-xs min-h-[36px]"
          >
            ‹ Back
          </ZBtn>
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
              Business OS / Store Design {selectedTemplate ? `• ${selectedTemplate.title}` : ''}
            </span>
            <h2 className="text-base font-extrabold text-[var(--ink)]">Visual Store Customizer (BZ06)</h2>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ZBtn
            kind="sec"
            onClick={() =>
              onShowToast && onShowToast({
                title: 'Draft Saved (Local Only)',
                desc: 'Store configuration AST saved to local browser state. No remote database write.'
              })
            }
            className="text-xs min-h-[38px]"
          >
            Save Draft
          </ZBtn>
          <ZBtn
            kind="pri"
            onClick={() => onNavigate && onNavigate('PS-VIS-11')}
            className="text-xs min-h-[38px]"
          >
            Preview Store
          </ZBtn>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Rail: Section Hierarchy & Reordering Controls (3 cols) */}
        <div className="lg:col-span-3 space-y-3">
          <div className="panel-inset p-3 space-y-2">
            <span className="text-[11px] font-bold text-[var(--ink-3)] uppercase">Active Page</span>
            <select
              value={activePage}
              onChange={(e) => handlePageChange(e.target.value)}
              className="w-full panel-inset px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] border border-[var(--line-2)] rounded-lg outline-none"
            >
              <option>Home Page</option>
              <option>Products Catalog</option>
              <option>About the Maker</option>
              <option>Book a Service</option>
            </select>
          </div>

          <div className="card-panel p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[var(--ink-3)] uppercase">Layout Sections</span>
              <button
                type="button"
                onClick={() =>
                  onShowToast && onShowToast({
                    title: 'Add Section Simulated',
                    desc: 'Opens modal with approved reusable block schemas (Hero, Story, Catalog, Reviews).'
                  })
                }
                className="text-xs font-bold text-[var(--cobalt)] cursor-pointer hover:underline"
              >
                + Add Block
              </button>
            </div>
            <div className="space-y-1.5 text-xs">
              {sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  className="p-2 panel-inset rounded-lg flex items-center justify-between font-medium"
                >
                  <span className="truncate pr-1">⋮⋮ {sec.name}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {/* Accessible Up/Down Reorder Controls */}
                    <button
                      type="button"
                      onClick={() => moveSection(idx, 'up')}
                      disabled={idx === 0}
                      aria-label={`Move ${sec.name} up`}
                      title={`Move ${sec.name} up`}
                      className="w-6 h-6 rounded flex items-center justify-center text-[10px] text-[var(--ink-2)] disabled:opacity-25 disabled:cursor-not-allowed hover:bg-[var(--panel)] transition"
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSection(idx, 'down')}
                      disabled={idx === sections.length - 1}
                      aria-label={`Move ${sec.name} down`}
                      title={`Move ${sec.name} down`}
                      className="w-6 h-6 rounded flex items-center justify-center text-[10px] text-[var(--ink-2)] disabled:opacity-25 disabled:cursor-not-allowed hover:bg-[var(--panel)] transition"
                    >
                      ▼
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSection(idx)}
                      aria-label={`Toggle visibility of ${sec.name}`}
                      className={`ml-1 text-[10px] font-bold cursor-pointer ${
                        sec.on ? 'text-[var(--ok)]' : 'text-[var(--ink-3)]'
                      }`}
                    >
                      {sec.on ? 'VISIBLE' : 'HIDDEN'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Center Viewport Canvas (6 cols) */}
        <div className="lg:col-span-6 panel-inset p-4 flex flex-col items-center">
          <div className="w-full max-w-[420px] bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-4 shadow-sm space-y-4">
            {/* Mobile Canvas Simulation */}
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-2 text-xs">
              <span className="font-extrabold text-[var(--ink)]">POTTERY STUDIO</span>
              <div className="flex gap-2 text-[10px] text-[var(--ink-3)] items-center">
                <span>{activePage}</span>
                <ZPill kind="cobalt">Bag ({bagCount})</ZPill>
              </div>
            </div>

            {/* Dynamic Rendering of Ordered Sections */}
            {sections.map((sec) => {
              if (!sec.on) {
                return (
                  <div
                    key={sec.id}
                    className="p-2 text-center text-[10px] text-[var(--ink-3)] border border-dashed border-[var(--line-2)] rounded"
                  >
                    [{sec.name} Hidden]
                  </div>
                );
              }

              if (sec.name === 'Hero Banner') {
                return (
                  <div
                    key={sec.id}
                    className="h-28 bg-gradient-to-r from-stone-200 to-amber-100 dark:from-stone-800 dark:to-amber-950 rounded-xl p-3 flex flex-col justify-end"
                  >
                    <span className="text-xs font-extrabold text-[var(--ink)]">Handcrafted Stoneware</span>
                    <span className="text-[10px] text-[var(--ink-2)]">
                      Made with river clay in Bengaluru • Palette: {palette}
                    </span>
                  </div>
                );
              }

              if (sec.name === 'Featured Offerings') {
                return (
                  <div key={sec.id} className="space-y-2">
                    <span className="text-[11px] font-bold text-[var(--ink)]">Featured Offerings</span>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2 panel-inset rounded-lg">
                        <div className="h-14 bg-stone-300 dark:bg-stone-700 rounded mb-1"></div>
                        <p className="font-bold text-[11px]">Matcha Bowl</p>
                        <p className="text-[10px] text-[var(--ink-3)]">₹1,250 (Synthetic)</p>
                      </div>
                      <div className="p-2 panel-inset rounded-lg">
                        <div className="h-14 bg-stone-300 dark:bg-stone-700 rounded mb-1"></div>
                        <p className="font-bold text-[11px]">Pottery Class</p>
                        <p className="text-[10px] text-[var(--cobalt-ink)] font-bold">Book Slot</p>
                      </div>
                    </div>
                  </div>
                );
              }

              if (sec.name === 'Maker Story Video') {
                return (
                  <div key={sec.id} className="p-3 panel-inset rounded-xl space-y-1">
                    <span className="text-[11px] font-bold text-[var(--ink)]">Maker Story</span>
                    <div className="h-16 bg-amber-100 dark:bg-amber-950/60 rounded flex items-center justify-center text-[var(--ink-2)] text-xs font-semibold">
                      ▶ Watch Ceramic Process (02:14)
                    </div>
                  </div>
                );
              }

              if (sec.name === 'Verified Customer Reviews') {
                return (
                  <div key={sec.id} className="p-2.5 panel-inset rounded-xl space-y-1">
                    <div className="flex justify-between items-center text-[10px]">
                      <span className="font-bold text-[var(--ink)]">Verified Reviews</span>
                      <span className="text-amber-500 font-bold">★ 4.9 (120)</span>
                    </div>
                    <p className="text-[10px] text-[var(--ink-2)] italic">"Gorgeous glaze and sturdy feel."</p>
                  </div>
                );
              }

              if (sec.name === 'Footer & Trust Badges') {
                return (
                  <div key={sec.id} className="pt-2 border-t border-[var(--line)] text-center text-[9.5px] text-[var(--ink-3)]">
                    <span>100% Recycled Packaging • Artisan Direct Delivery</span>
                  </div>
                );
              }

              return null;
            })}
          </div>
        </div>

        {/* Right Inspector: Properties (3 cols) */}
        <div className="lg:col-span-3 space-y-3">
          <div className="card-panel p-3 space-y-3">
            <span className="text-[11px] font-bold text-[var(--ink-3)] uppercase">Theme Tokens</span>
            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-[var(--ink-2)]">Color Palette</label>
              <div className="grid grid-cols-2 gap-1.5">
                {['Indigo Calm', 'Terracotta', 'Slate Minimal', 'Forest Teal'].map((pal) => (
                  <ZBtn
                    key={pal}
                    kind={palette === pal ? 'pri' : 'sec'}
                    onClick={() => handlePaletteChange(pal)}
                    className="p-2 rounded-lg font-semibold text-[11px] min-h-[36px]"
                  >
                    {pal}
                  </ZBtn>
                ))}
              </div>
            </div>
            <div className="p-2.5 bg-[var(--warn-soft)] text-[var(--warn-ink)] rounded-xl text-[11px]">
              <strong>Publishing Gate (V2.2-DEC-01):</strong> Live publishing to howdi.in/shop/@handle is pending founder approval. Stores currently operate in preview mode only.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
