import React, { useState } from 'react';

/**
 * PS-VIS-02: Creator Template Submission & Management Desk
 * Route: /studio/submit
 * Allows creators to submit serialized AST templates for staff review,
 * inspect sanitization linting, declare IP ownership (DEC-305 proposal),
 * and manage submitted template states.
 */
export default function StudioTemplateSubmit({ state = 'normal', onNavigate, onShowToast }) {
  const isSuspended = state === 'suspended_role';
  const [templateTitle, setTemplateTitle] = useState('Nordic Minimalist Living');
  const [category, setCategory] = useState('Home & Decor');
  const [palette, setPalette] = useState('Minimal Slate (Cool Gray)');
  const [ipAgreed, setIpAgreed] = useState(true);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isSuspended) {
      onShowToast && onShowToast({
        title: 'Submission Blocked',
        desc: 'Creator role is suspended. Cannot submit templates.'
      });
      return;
    }
    onShowToast && onShowToast({
      title: 'Submission Simulated (Local)',
      desc: 'Template queued for internal staff review (DEC-302 rule). Community curators have zero publishing authority.'
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-[var(--line)] pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
            Studio / Creator Desk
          </span>
          <h2 className="text-xl font-extrabold text-[var(--ink)]">Template Submission & Management</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Submit reusable AST storefront themes for internal staff review and community distribution
          </p>
        </div>
        {isSuspended ? (
          <span className="chip chip-danger text-[10px]">CREATOR ROLE SUSPENDED</span>
        ) : (
          <span className="chip chip-ok text-[10px]">Active Creator</span>
        )}
      </div>

      {isSuspended && (
        <div className="p-4 bg-[var(--danger-soft)] text-[var(--danger)] rounded-2xl border border-[var(--danger)] text-xs space-y-1">
          <strong>SUBMISSION LOCKED:</strong> Creator submissions are blocked while CREATOR role is under review. Your base CUSTOMER account and personal CONNECT messaging remain active.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Submission Form (7 cols) */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-4">
          <div className="panel-inset p-4 space-y-3">
            <h3 className="text-sm font-bold text-[var(--ink)]">1. Template Metadata</h3>
            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-[var(--ink-2)]">Template Title</label>
              <input
                className="w-full panel-inset px-3 py-2 text-xs text-[var(--ink)] outline-none border border-[var(--line-2)] rounded-lg"
                value={templateTitle}
                onChange={(e) => setTemplateTitle(e.target.value)}
                disabled={isSuspended}
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[var(--ink-2)]">Target Category</label>
                <select
                  className="w-full panel-inset px-3 py-2 text-xs text-[var(--ink)] outline-none border border-[var(--line-2)] rounded-lg"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={isSuspended}
                >
                  <option>Home & Decor</option>
                  <option>Boutique Retail</option>
                  <option>Health & Wellness</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[var(--ink-2)]">Default Color Palette</label>
                <select
                  className="w-full panel-inset px-3 py-2 text-xs text-[var(--ink)] outline-none border border-[var(--line-2)] rounded-lg"
                  value={palette}
                  onChange={(e) => setPalette(e.target.value)}
                  disabled={isSuspended}
                >
                  <option>Minimal Slate (Cool Gray)</option>
                  <option>Warm Sand (Earthy)</option>
                </select>
              </div>
            </div>
          </div>

          {/* AST Uploader & Linter */}
          <div className="panel-inset p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--ink)]">2. Storefront AST Schema</h3>
              <span className="chip chip-ok text-[10px]">Linter Passed</span>
            </div>
            <div className="p-3 bg-[var(--panel)] border border-dashed border-[var(--line-2)] rounded-xl text-center space-y-1">
              <span className="text-xl">📄</span>
              <p className="text-xs font-mono text-[var(--cobalt-ink)]">nordic-minimalist-v1.json (24.8 KB)</p>
              <p className="text-[11px] text-[var(--ink-3)]">Zero executable scripts • 100% Zen V2 tokens</p>
            </div>
            <div className="text-[11px] text-[var(--ink-2)] space-y-1 bg-[var(--panel)] p-2.5 rounded-lg border border-[var(--line)]">
              <p className="text-[var(--ok)] font-semibold">✓ Sanitized JSON AST: No &lt;script&gt; or eval</p>
              <p className="text-[var(--ok)] font-semibold">✓ Viewports verified: 390, 768, 1280, 1440px</p>
              <p className="text-[var(--ok)] font-semibold">✓ WCAG AA Contrast ratio verified (&gt;4.5:1)</p>
            </div>
          </div>

          {/* Licensing & Terms (DEC-305) */}
          <div className="panel-inset p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--ink)]">3. Intellectual Property Declaration</h3>
              <span className="chip chip-hold text-[10px]">DEC-305 Pending</span>
            </div>
            <p className="text-xs text-[var(--ink-2)]">
              Proposal: <strong>HOWDI Standard Community Template Agreement (SCTA)</strong>. Grants royalty-free commercial shop deployment on HOWDI with creator attribution. Creator warrants original IP.
            </p>
            <div className="flex items-center gap-2 pt-1 text-xs">
              <input
                type="checkbox"
                id="ipDecl"
                checked={ipAgreed}
                onChange={(e) => setIpAgreed(e.target.checked)}
                className="rounded"
                disabled={isSuspended}
              />
              <label htmlFor="ipDecl" className="font-semibold text-[var(--ink)]">
                I declare original design ownership and accept proposed SCTA terms.
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSuspended || !ipAgreed}
            className="btn-cobalt w-full text-xs"
          >
            Submit Template for Staff Review
          </button>
        </form>

        {/* Right: Creator Portfolio Table (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="card-panel p-4 space-y-3">
            <h3 className="text-sm font-bold text-[var(--ink)]">My Submitted Templates</h3>
            <div className="space-y-2.5">
              <div className="p-3 panel-inset rounded-xl flex items-center justify-between text-xs">
                <div>
                  <h4 className="font-bold text-[var(--ink)]">Nordic Minimalist</h4>
                  <p className="text-[10px] text-[var(--ink-3)]">Submitted 10m ago • v1.0.0</p>
                </div>
                <span className="chip chip-warn text-[10px]">Staff Review</span>
              </div>
              <div className="p-3 panel-inset rounded-xl flex items-center justify-between text-xs">
                <div>
                  <h4 className="font-bold text-[var(--ink)]">Holistic Wellness</h4>
                  <p className="text-[10px] text-[var(--ink-3)]">Approved 3d ago • 890 installs</p>
                </div>
                <span className="chip chip-ok text-[10px]">Live in Catalog</span>
              </div>
            </div>

            {/* Delisting Simulation Action */}
            <div className="pt-3 border-t border-[var(--line)]">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                DEC-304 Delisting Simulation
              </span>
              <button
                type="button"
                onClick={() => onNavigate && onNavigate('PS-VIS-12')}
                className="mt-2 btn-outline w-full text-xs text-[var(--danger)] border-[var(--danger-soft)]"
              >
                Simulate Template Delisting (DEC-304)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
