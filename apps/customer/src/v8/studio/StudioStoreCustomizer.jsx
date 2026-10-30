import React, { useState } from 'react';

/**
 * PS-VIS-03: Visual Storefront & Page Customizer (BZ06)
 * Route: /studio/customizer
 * Visual storefront editor allowing merchants to toggle layout sections,
 * switch color palettes, change active pages, and preview rendered AST.
 */
export default function StudioStoreCustomizer({
  state = 'normal',
  onNavigate,
  onShowToast,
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
    setSections((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], on: !next[idx].on };
      const statusText = next[idx].on ? 'VISIBLE' : 'HIDDEN';
      onShowToast && onShowToast({
        title: 'Section Toggled',
        desc: `${next[idx].name} is now ${statusText} in local AST canvas.`
      });
      return next;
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
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('PS-VIS-01')}
            className="btn-outline px-3 py-1 text-xs"
          >
            ‹ Back
          </button>
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
              Business OS / Store Design
            </span>
            <h2 className="text-base font-extrabold text-[var(--ink)]">Visual Store Customizer (BZ06)</h2>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onShowToast && onShowToast({
                title: 'Draft Saved (Local Only)',
                desc: 'Store configuration AST saved to local browser state. No remote database write.'
              })
            }
            className="btn-outline text-xs"
          >
            Save Draft
          </button>
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('PS-VIS-11')}
            className="btn-cobalt text-xs"
          >
            Preview Store
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Rail: Section Hierarchy (3 cols) */}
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
                className="text-xs font-bold text-[var(--cobalt)] cursor-pointer"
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
                  <span>⋮⋮ {sec.name}</span>
                  <button
                    type="button"
                    onClick={() => toggleSection(idx)}
                    className={`text-[10px] font-bold cursor-pointer ${
                      sec.on ? 'text-[var(--ok)]' : 'text-[var(--ink-3)]'
                    }`}
                  >
                    {sec.on ? 'VISIBLE' : 'HIDDEN'}
                  </button>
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
              <div className="flex gap-2 text-[10px] text-[var(--ink-3)]">
                <span>{activePage}</span> <span>Bag ({bagCount})</span>
              </div>
            </div>

            {sections[0]?.on ? (
              <div className="h-28 bg-gradient-to-r from-stone-200 to-amber-100 dark:from-stone-800 dark:to-amber-950 rounded-xl p-3 flex flex-col justify-end">
                <span className="text-xs font-extrabold text-[var(--ink)]">Handcrafted Stoneware</span>
                <span className="text-[10px] text-[var(--ink-2)]">
                  Made with river clay in Bengaluru • Palette: {palette}
                </span>
              </div>
            ) : (
              <div className="p-2 text-center text-[10px] text-[var(--ink-3)] border border-dashed border-[var(--line-2)] rounded">
                [Hero Banner Hidden]
              </div>
            )}

            {sections[1]?.on && (
              <div className="space-y-2">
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
            )}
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
                  <button
                    key={pal}
                    type="button"
                    onClick={() => handlePaletteChange(pal)}
                    className={`p-2 rounded-lg font-semibold text-[11px] ${
                      palette === pal
                        ? 'bg-[var(--cobalt)] text-white font-bold'
                        : 'panel-inset text-[var(--ink-2)] hover:border-[var(--cobalt)]'
                    }`}
                  >
                    {pal}
                  </button>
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
