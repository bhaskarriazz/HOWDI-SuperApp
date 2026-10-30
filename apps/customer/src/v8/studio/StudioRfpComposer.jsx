import React, { useState } from 'react';

/**
 * PS-VIS-05: Custom Design RFP Requirement Composer
 * Route: /studio/rfp/new
 * Allows merchants to compose and post design RFPs for freelance designers.
 * Contains explicit financial governance notice per founder baseline.
 */
export default function StudioRfpComposer({
  state = 'normal',
  onNavigate,
  onShowToast
}) {
  const isSuspended = state === 'suspended_role';
  const [selectedScope, setSelectedScope] = useState('Full Storefront Design');
  const [brief, setBrief] = useState(
    'We run an organic cold-pressed oil brand. We need a warm, earthy aesthetic with an integrated recipe blog and subscription checkout...'
  );
  const [budgetScope, setBudgetScope] = useState('₹10,000 – ₹18,000 (Standard)');
  const [timeline, setTimeline] = useState('Within 7 Days');

  const scopes = [
    { title: 'Full Storefront Design', desc: '3-5 custom responsive pages' },
    { title: 'Single Page Redesign', desc: 'Hero, About, or Booking desk' },
    { title: 'Signup / Login Experience', desc: 'Custom branded onboarding' },
    { title: 'Brand Identity & Palette', desc: 'Logo, typography & tokens' }
  ];

  const handlePublish = (e) => {
    e.preventDefault();
    if (isSuspended) {
      onShowToast && onShowToast({
        title: 'Post Blocked',
        desc: 'Merchant role is suspended. Cannot post RFPs.'
      });
      return;
    }
    onShowToast && onShowToast({
      title: 'RFP Published (Simulation)',
      desc: 'Project RFP dispatched to Work pillar freelancer queue.'
    });
    onNavigate && onNavigate('PS-VIS-06');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="text-center space-y-1 border-b border-[var(--line)] pb-4">
        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
          Work / Design Marketplace
        </span>
        <h2 className="text-xl font-extrabold text-[var(--ink)]">Post a Custom Design Project (RFP)</h2>
        <p className="text-xs text-[var(--ink-3)]">
          Commission top freelancers for full storefronts, signup desks, or custom page styling
        </p>
      </div>

      <form onSubmit={handlePublish} className="card-panel p-6 space-y-4 shadow-sm border border-[var(--line)]">
        {/* Step 1: Scope */}
        <div className="space-y-2 text-xs">
          <label className="block font-bold text-[var(--ink)]">1. Select Project Scope</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {scopes.map((s) => {
              const isSelected = selectedScope === s.title;
              return (
                <div
                  key={s.title}
                  onClick={() => setSelectedScope(s.title)}
                  className={`p-3 panel-inset rounded-xl cursor-pointer transition ${
                    isSelected
                      ? 'border border-[var(--cobalt)] bg-[var(--cobalt-soft)]/20'
                      : 'border border-[var(--line-2)] hover:border-[var(--cobalt)]'
                  }`}
                >
                  <p className="font-bold text-[var(--ink)]">{s.title}</p>
                  <p className="text-[10px] text-[var(--ink-3)]">{s.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Step 2: Project Brief */}
        <div className="space-y-2 text-xs">
          <label className="block font-bold text-[var(--ink)]">2. Describe Your Brand & Needs</label>
          <textarea
            rows="3"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            disabled={isSuspended}
            className="w-full panel-inset p-3 text-xs text-[var(--ink)] outline-none border border-[var(--line-2)] rounded-xl"
            placeholder="Describe your brand, aesthetic preferences, and specific requirements..."
          />
        </div>

        {/* Step 3: Budget Range & Timeline */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-bold text-[var(--ink)]">Estimated Budget Scope (Synthetic)</label>
            <select
              value={budgetScope}
              onChange={(e) => setBudgetScope(e.target.value)}
              disabled={isSuspended}
              className="w-full panel-inset px-3 py-2 text-xs text-[var(--ink)] outline-none border border-[var(--line-2)] rounded-lg"
            >
              <option>₹10,000 – ₹18,000 (Standard)</option>
              <option>₹18,000 – ₹30,000 (Complete Suite)</option>
              <option>₹30,000+ (Enterprise Custom)</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-[var(--ink)]">Target Completion</label>
            <select
              value={timeline}
              onChange={(e) => setTimeline(e.target.value)}
              disabled={isSuspended}
              className="w-full panel-inset px-3 py-2 text-xs text-[var(--ink)] outline-none border border-[var(--line-2)] rounded-lg"
            >
              <option>Within 7 Days</option>
              <option>Within 14 Days</option>
              <option>Flexible Timeline</option>
            </select>
          </div>
        </div>

        {/* Mandatory Financial Governance Correction Banner */}
        <div className="p-3 bg-[var(--danger-soft)] text-[var(--danger)] rounded-xl text-[11px] border border-[var(--danger)] space-y-1">
          <p className="font-bold uppercase tracking-wide">Governance Notice:</p>
          <p>
            Visual proposal only. Paid bidding, project settlement, escrow, platform fees and payment activation are not authorized. All financial capabilities remain subject to founder decisions and HPay security approval.
          </p>
        </div>

        <button
          type="submit"
          disabled={isSuspended}
          className="btn-cobalt w-full text-xs"
        >
          Publish Project to Work Marketplace (Simulation)
        </button>
      </form>
    </div>
  );
}
