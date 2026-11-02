import React, { useState } from 'react';
import './studio.css';

import {
  WatermarkBanner,
  StateNoticeBanner,
  HowdiSixPillarDock,
  StudioToast
} from './studio-shared.jsx';

import StudioTemplateCatalog from './StudioTemplateCatalog.jsx';
import StudioTemplateSubmit from './StudioTemplateSubmit.jsx';
import StudioStoreCustomizer from './StudioStoreCustomizer.jsx';
import StudioDesignerProfile from './StudioDesignerProfile.jsx';
import StudioRfpComposer from './StudioRfpComposer.jsx';
import StudioRfpBrowse from './StudioRfpBrowse.jsx';
import StudioProposalCompare from './StudioProposalCompare.jsx';
import StudioProjectWorkspace from './StudioProjectWorkspace.jsx';
import StudioDesignerReviews from './StudioDesignerReviews.jsx';
import StudioAgencyConsole from './StudioAgencyConsole.jsx';
import StudioStorefrontPreview from './StudioStorefrontPreview.jsx';
import StudioDelistingSimulator from './StudioDelistingSimulator.jsx';
import ThemeStorefrontRenderer from './ThemeStorefrontRenderer.jsx';
import { FIFTEEN_FREE_TEMPLATES } from './studio-template-catalog-data.js';
import {
  CANONICAL_THEME_MAP,
  PRESENTATION_THEME_MAP,
  resolveCanonicalId,
  resolvePresentationId
} from './theme-mapping.js';

export {
  StudioTemplateCatalog,
  StudioTemplateSubmit,
  StudioStoreCustomizer,
  StudioDesignerProfile,
  StudioRfpComposer,
  StudioRfpBrowse,
  StudioProposalCompare,
  StudioProjectWorkspace,
  StudioDesignerReviews,
  StudioAgencyConsole,
  StudioStorefrontPreview,
  StudioDelistingSimulator,
  ThemeStorefrontRenderer,
  CANONICAL_THEME_MAP,
  PRESENTATION_THEME_MAP,
  resolveCanonicalId,
  resolvePresentationId
};

export const STUDIO_SCREENS = [
  { id: 'PS-VIS-01', title: 'PS-VIS-01 — Ready-Made Storefront Catalog', component: StudioTemplateCatalog, route: '/studio/catalog' },
  { id: 'PS-VIS-02', title: 'PS-VIS-02 — Creator Template Submission Desk', component: StudioTemplateSubmit, route: '/studio/submit' },
  { id: 'PS-VIS-03', title: 'PS-VIS-03 — Visual Storefront & Page Customizer', component: StudioStoreCustomizer, route: '/studio/customizer' },
  { id: 'PS-VIS-04', title: 'PS-VIS-04 — Designer Profile & Portfolio Desk', component: StudioDesignerProfile, route: '/studio/designer/@handle' },
  { id: 'PS-VIS-05', title: 'PS-VIS-05 — Custom Design RFP Requirement Composer', component: StudioRfpComposer, route: '/studio/rfp/new' },
  { id: 'PS-VIS-06', title: 'PS-VIS-06 — Freelancer RFP Discovery & Bid Modal', component: StudioRfpBrowse, route: '/studio/rfp/browse' },
  { id: 'PS-VIS-07', title: 'PS-VIS-07 — Proposal Comparison & Selection Matrix', component: StudioProposalCompare, route: '/studio/rfp/compare' },
  { id: 'PS-VIS-08', title: 'PS-VIS-08 — Design Project Collaboration Workspace', component: StudioProjectWorkspace, route: '/studio/project/:id' },
  { id: 'PS-VIS-09', title: 'PS-VIS-09 — Designer Ratings, Reviews & History', component: StudioDesignerReviews, route: '/studio/designer/@handle/reviews' },
  { id: 'PS-VIS-10', title: 'PS-VIS-10 — Agency Multi-Store Management Console', component: StudioAgencyConsole, route: '/studio/agency' },
  { id: 'PS-VIS-11', title: 'PS-VIS-11 — Published Storefront Consumer Preview', component: StudioStorefrontPreview, route: '/studio/preview/@handle' },
  { id: 'PS-VIS-12', title: 'PS-VIS-12 — Template Delisting & Grandfathering Matrix', component: StudioDelistingSimulator, route: '/studio/delisting-simulator' }
];

/**
 * ProductStudioRoot
 * Master interactive container for Product Studio V1.1 presentation layer.
 * Includes interactive viewport switching (390, 768, 1280, 1440px),
 * light/dark theme toggling, simulated state injection, and fixed 6-pillar dock.
 */
export default function ProductStudioRoot({
  initialScreenId = 'PS-VIS-01',
  initialViewport = '1440',
  initialTheme = 'light'
}) {
  const [activeScreenId, setActiveScreenId] = useState(initialScreenId);
  const [viewport, setViewport] = useState(initialViewport);
  const [isDark, setIsDark] = useState(initialTheme === 'dark');
  const [simState, setSimState] = useState('normal');
  const [toast, setToast] = useState(null);
  const [selectedCandidate, setSelectedCandidate] = useState('Arjun Mehta');
  const [selectedTemplate, setSelectedTemplate] = useState(FIFTEEN_FREE_TEMPLATES[0]);
  const [bagCount, setBagCount] = useState(1);
  const [activePillar, setActivePillar] = useState('SHOP');

  const showToast = (toastObj) => {
    setToast(toastObj);
    setTimeout(() => {
      setToast((cur) => (cur === toastObj ? null : cur));
    }, 4000);
  };

  const handleScreenChange = (id) => {
    setActiveScreenId(id);
    if (id === 'PS-VIS-05' || id === 'PS-VIS-06' || id === 'PS-VIS-07' || id === 'PS-VIS-08' || id === 'PS-VIS-09') {
      setActivePillar('WORK');
    } else {
      setActivePillar('SHOP');
    }
  };

  const activeScreenObj = STUDIO_SCREENS.find((s) => s.id === activeScreenId) || STUDIO_SCREENS[0];
  const ActiveComponent = activeScreenObj.component;

  // Viewport width style classes
  const getViewportWidthClass = () => {
    switch (viewport) {
      case '390':
        return 'w-[390px]';
      case '768':
        return 'w-[768px]';
      case '1280':
        return 'w-full max-w-[1280px]';
      case '1440':
      default:
        return 'w-full max-w-[1440px]';
    }
  };

  return (
    <div className={`studio-container ${isDark ? 'dark' : ''}`}>
      {/* Top Gallery Header Bar */}
      <header className="sticky top-0 z-30 card-panel rounded-none border-b border-[var(--line)] shadow-sm px-4 py-2.5 backdrop-blur-md bg-[var(--panel)]/95">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-[var(--cobalt)] text-white font-black flex items-center justify-center text-sm shadow-md">
              PS
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xs lg:text-sm font-extrabold text-[var(--ink)] leading-tight tracking-tight">
                  Product Studio V2
                </h1>
                <span className="chip chip-ok text-[9.5px] tracking-wider uppercase font-bold">
                  FOUNDER VISUAL APPROVED — TECHNICAL REVIEW PASSED
                </span>
              </div>
              <p className="text-[10px] text-[var(--ink-3)] font-medium">
                Zen V2 Visual Specification & Screen Gallery V1.1
              </p>
            </div>
          </div>

          {/* Controls: Screen Select, Viewport, Theme, State */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Screen Selector */}
            <select
              id="screenSelect"
              value={activeScreenId}
              onChange={(e) => handleScreenChange(e.target.value)}
              aria-label="Select screen"
              className="panel-inset px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] outline-none cursor-pointer"
            >
              {STUDIO_SCREENS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>

            {/* Viewport Switcher (390, 768, 1280, 1440px) */}
            <div className="flex items-center panel-inset p-0.5 text-xs">
              {['1440', '1280', '768', '390'].map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setViewport(w)}
                  className={`px-2 py-1 rounded-lg text-xs transition ${
                    viewport === w
                      ? 'font-bold bg-[var(--cobalt)] text-white'
                      : 'font-semibold text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
                >
                  {w}w
                </button>
              ))}
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={() => setIsDark(!isDark)}
              className="panel-inset px-2.5 py-1.5 text-xs flex items-center gap-1 font-semibold text-[var(--ink)]"
            >
              <span>{isDark ? '☀️ Light' : '🌙 Dark'}</span>
            </button>

            {/* Simulated UI State Switcher */}
            <select
              id="stateSelect"
              value={simState}
              onChange={(e) => setSimState(e.target.value)}
              aria-label="Select simulated UI state"
              className="panel-inset px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] outline-none cursor-pointer"
            >
              <option value="normal">State: Normal / Active</option>
              <option value="loading">State: Loading</option>
              <option value="quota_limit">State: Agency Quota Limit (5/5)</option>
              <option value="suspended_role">State: Suspended Role</option>
              <option value="delisted_sim">State: Template Delisted (Grandfathered)</option>
            </select>
          </div>
        </div>
      </header>

      {/* Main Viewport Container */}
      <main className="mt-4 px-3 lg:px-4">
        <div className={`viewport-container ${getViewportWidthClass()}`}>
          {/* Watermark Governance Banner */}
          <WatermarkBanner />

          {/* Dynamic State Notice Banner */}
          <StateNoticeBanner state={simState} />

          {/* Screen Container */}
          <div className="card-panel p-4 lg:p-6 min-h-[640px] shadow-sm">
            {simState === 'loading' ? (
              <div className="py-24 text-center space-y-4">
                <div className="inline-block w-8 h-8 border-3 border-[var(--cobalt)] border-t-transparent rounded-full animate-spin"></div>
                <p className="text-xs font-semibold text-[var(--ink-2)]">
                  Loading {activeScreenId} visual proof...
                </p>
                <p className="text-[11px] text-[var(--ink-3)]">
                  Connecting to simulated Zen V2 presentation layer (no remote API calls)
                </p>
              </div>
            ) : (
              <ActiveComponent
                state={simState}
                onNavigate={handleScreenChange}
                onShowToast={showToast}
                selectedCandidate={selectedCandidate}
                onSelectCandidate={setSelectedCandidate}
                selectedTemplate={selectedTemplate}
                onSelectTemplate={setSelectedTemplate}
                bagCount={bagCount}
                onUpdateBagCount={setBagCount}
              />
            )}
          </div>
        </div>
      </main>

      {/* Fixed HOWDI Six-Pillar Navigation Dock (FOUNDER-NAV-FREEZE-001) */}
      <HowdiSixPillarDock
        activePillar={activePillar}
        onSelectPillar={(pillar) => {
          setActivePillar(pillar);
          if (pillar === 'WORK') {
            setActiveScreenId('PS-VIS-06');
          } else if (pillar === 'SHOP') {
            setActiveScreenId('PS-VIS-01');
          }
        }}
      />

      {/* Floating Simulation Toast */}
      <StudioToast message={toast} onClose={() => setToast(null)} />
    </div>
  );
}
