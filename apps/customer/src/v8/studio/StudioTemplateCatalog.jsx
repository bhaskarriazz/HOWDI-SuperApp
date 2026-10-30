import React, { useState } from 'react';
import { ZBtn, ZPill } from './studio-shared.jsx';

/**
 * PS-VIS-01: Ready-Made Storefront Catalog
 * Route: /studio/catalog
 * Shows official and community starter templates, industry filter chips,
 * template preview, and direct route to customizer or RFP composer.
 */
export default function StudioTemplateCatalog({ state = 'normal', onNavigate, onShowToast }) {
  const isDelisted = state === 'delisted_sim';
  const [selectedIndustry, setSelectedIndustry] = useState('All Archetypes (64)');

  const industries = [
    'All Archetypes (64)',
    'Handmade & Crafts',
    'Clinical & Health',
    'Food & Dining',
    'Services & Home',
    'Boutique Retail'
  ];

  const templates = [
    {
      id: 'tmpl-pottery',
      title: 'Artisan Pottery Pro',
      creator: '@howdistudio',
      type: 'Official Free',
      typeChip: 'chip-ok',
      desc: 'Earthy ceramics, product zoom & maker story',
      rating: '4.95',
      installs: '1,420 installs',
      gradient: 'from-indigo-100 to-blue-50 dark:from-indigo-950 dark:to-blue-900',
    },
    {
      id: 'tmpl-wellness',
      title: 'Holistic Wellness Clinic',
      creator: '@arjun_ux',
      type: 'Community Free (SCTA)',
      typeChip: 'chip-cobalt',
      desc: 'Dual goods + appointment booking slots',
      rating: '4.92',
      installs: '890 installs',
      gradient: 'from-emerald-100 to-teal-50 dark:from-emerald-950 dark:to-teal-900',
    },
    {
      id: 'tmpl-harvest',
      title: 'Organic Harvest Direct',
      creator: '@priyacrafts',
      type: 'Community Free (SCTA)',
      typeChip: 'chip-cobalt',
      desc: 'Fresh farm harvests, subscription bag picker',
      rating: '4.88',
      installs: '630 installs',
      gradient: 'from-amber-100 to-orange-50 dark:from-amber-950 dark:to-orange-900',
    }
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
            Shop / Product Studio
          </span>
          <h2 className="text-xl font-extrabold text-[var(--ink)]">Ready-Made Storefront Catalog</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Official and community starter templates for instant store creation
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

      {/* Industry Filter Chips */}
      <div className="flex flex-wrap gap-2 text-xs">
        {industries.map((ind) => {
          const isActive = selectedIndustry === ind;
          return (
            <button
              key={ind}
              type="button"
              onClick={() => setSelectedIndustry(ind)}
              className={`px-3 py-1.5 rounded-full font-semibold transition ${
                isActive
                  ? 'bg-[var(--cobalt)] text-white font-bold'
                  : 'panel-inset text-[var(--ink-2)] hover:border-[var(--cobalt)]'
              }`}
            >
              {ind}
            </button>
          );
        })}
      </div>

      {/* Template Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {templates.map((tmpl) => (
          <div
            key={tmpl.id}
            className="card-panel overflow-hidden border border-[var(--line)] shadow-sm hover:border-[var(--cobalt)] transition"
          >
            <div
              className={`h-44 bg-gradient-to-br ${tmpl.gradient} p-4 relative flex flex-col justify-between`}
            >
              <ZPill
                kind={tmpl.typeChip === 'chip-ok' ? 'ok' : 'cobalt'}
                className="self-start text-[10px]"
              >
                {tmpl.type}
              </ZPill>
              <div className="bg-[var(--panel)]/90 backdrop-blur p-2.5 rounded-xl border border-[var(--line)]">
                <h4 className="text-xs font-bold text-[var(--ink)]">{tmpl.title}</h4>
                <p className="text-[10px] text-[var(--ink-3)]">{tmpl.desc}</p>
              </div>
            </div>
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--ink-2)]">
                  By <strong>{tmpl.creator}</strong>
                </span>
                <span className="text-amber-500 font-bold">
                  ★ {tmpl.rating}{' '}
                  <span className="text-[var(--ink-3)] font-normal">({tmpl.installs})</span>
                </span>
              </div>
              <div className="flex gap-2">
                <ZBtn
                  kind="pri"
                  onClick={() => onNavigate && onNavigate('PS-VIS-03')}
                  className="flex-1 text-xs min-h-[36px]"
                >
                  Use Template
                </ZBtn>
                <ZBtn
                  kind="sec"
                  onClick={() => onNavigate && onNavigate('PS-VIS-11')}
                  className="text-xs min-h-[36px]"
                >
                  Live Demo
                </ZBtn>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Delisted comparison note if state active */}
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

      {/* Bottom Notice */}
      <div className="panel-inset p-3 rounded-xl text-xs text-[var(--ink-3)] flex items-center justify-between">
        <span>
          All starter templates licensed under proposed{' '}
          <strong>HOWDI Standard Community Template Agreement (DEC-305)</strong>. Wave 1 rollout targets
          60 archetypes (V2.2-DEC-04).
        </span>
        <span className="chip chip-hold text-[10px]">
          DEC-305 & V2.2-DEC-04 Pending Approval
        </span>
      </div>
    </div>
  );
}
