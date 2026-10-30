import React, { useState } from 'react';

/**
 * PS-VIS-06: Freelancer RFP Discovery & Bid Modal
 * Route: /studio/rfp/browse
 * Allows freelancers to browse client RFPs, inspect project requirements,
 * configure proposal terms and milestones, and simulate proposal submission.
 */
export default function StudioRfpBrowse({
  state = 'normal',
  onNavigate,
  onShowToast
}) {
  const isSuspended = state === 'suspended_role';
  const [selectedRfp, setSelectedRfp] = useState('organicroots');
  const [proposedFee, setProposedFee] = useState('18,500');
  const [proposedTimeline, setProposedTimeline] = useState('6 Days');

  const handleBidSubmit = (e) => {
    e.preventDefault();
    if (isSuspended) {
      onShowToast && onShowToast({
        title: 'Bid Blocked',
        desc: 'Freelancer role is suspended. Cannot submit bids.'
      });
      return;
    }
    onShowToast && onShowToast({
      title: 'Proposal Dispatched (Simulation)',
      desc: 'Proposal submitted to client comparison matrix.'
    });
    onNavigate && onNavigate('PS-VIS-07');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
            Work / Freelancer Discovery
          </span>
          <h2 className="text-xl font-extrabold text-[var(--ink)]">Design Projects Open for Bidding</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Explore verified client briefs and submit competitive proposals
          </p>
        </div>
        <span className="chip chip-cobalt">18 Active RFPs (Synthetic)</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: RFP List (6 cols) */}
        <div className="lg:col-span-6 space-y-3">
          <div
            onClick={() => setSelectedRfp('organicroots')}
            className={`card-panel p-4 space-y-2 shadow-sm cursor-pointer transition ${
              selectedRfp === 'organicroots'
                ? 'border-2 border-[var(--cobalt)]'
                : 'border border-[var(--line)] hover:border-[var(--cobalt)]'
            }`}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="chip chip-ok text-[10px]">Full Storefront</span>
              <span className="text-[var(--ink-3)]">Posted 2h ago</span>
            </div>
            <h3 className="text-sm font-bold text-[var(--ink)]">
              Organic Roots Farm — Storefront & Story Redesign
            </h3>
            <p className="text-xs text-[var(--ink-2)] line-clamp-2">
              Need an earthy, modern e-commerce storefront with farm subscription picker and custom pottery styling...
            </p>
            <div className="flex items-center justify-between pt-2 border-t border-[var(--line)] text-xs font-semibold">
              <span>Client: <strong>@organicroots</strong></span>
              <span className="text-[var(--cobalt-ink)]">Est. ₹15,000–₹22,000 (Synthetic)</span>
            </div>
          </div>

          <div
            onClick={() => setSelectedRfp('ayurcare')}
            className={`card-panel p-4 space-y-2 shadow-sm cursor-pointer transition ${
              selectedRfp === 'ayurcare'
                ? 'border-2 border-[var(--cobalt)]'
                : 'border border-[var(--line)] hover:border-[var(--cobalt)]'
            }`}
          >
            <div className="flex items-center justify-between text-xs">
              <span className="chip chip-hold text-[10px]">Signup Flow</span>
              <span className="text-[var(--ink-3)]">Posted 5h ago</span>
            </div>
            <h3 className="text-sm font-bold text-[var(--ink)]">
              AyurCare Clinic — Patient Onboarding Portal
            </h3>
            <p className="text-xs text-[var(--ink-2)] line-clamp-2">
              Designing custom welcome screen and appointment booking slot picker for Ayurveda patients...
            </p>
            <div className="flex items-center justify-between pt-2 border-t border-[var(--line)] text-xs font-semibold">
              <span>Client: <strong>@ayurcare</strong></span>
              <span className="text-[var(--cobalt-ink)]">Est. ₹12,000 (Synthetic)</span>
            </div>
          </div>
        </div>

        {/* Right: Bid Modal / Composer (6 cols) */}
        <form onSubmit={handleBidSubmit} className="lg:col-span-6 card-panel p-5 space-y-4 border border-[var(--line)] shadow-sm">
          <div className="border-b border-[var(--line)] pb-3">
            <span className="text-[10px] font-bold text-[var(--cobalt)] uppercase">
              Submit Structured Proposal
            </span>
            <h4 className="text-base font-extrabold text-[var(--ink)]">
              Bid on: {selectedRfp === 'organicroots' ? 'Organic Roots Farm' : 'AyurCare Clinic'}
            </h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-bold text-[var(--ink-2)]">Proposed Total Fee (₹ - Synthetic)</label>
              <input
                className="w-full panel-inset px-3 py-2 text-xs text-[var(--ink)] outline-none border border-[var(--line-2)] rounded-lg"
                value={proposedFee}
                onChange={(e) => setProposedFee(e.target.value)}
                disabled={isSuspended}
              />
            </div>
            <div>
              <label className="block font-bold text-[var(--ink-2)]">Proposed Timeline</label>
              <input
                className="w-full panel-inset px-3 py-2 text-xs text-[var(--ink)] outline-none border border-[var(--line-2)] rounded-lg"
                value={proposedTimeline}
                onChange={(e) => setProposedTimeline(e.target.value)}
                disabled={isSuspended}
              />
            </div>
          </div>

          {/* Proposed Milestones */}
          <div className="space-y-2 text-xs">
            <label className="block font-bold text-[var(--ink-2)]">Deliverable Milestones (Synthetic Figures)</label>
            <div className="p-2.5 panel-inset rounded-lg space-y-1 font-mono text-[11px]">
              <p>• M1: Wireframes & Palette (30% - ₹5,550)</p>
              <p>• M2: Full Storefront Desktop & Mobile (40% - ₹7,400)</p>
              <p>• M3: Final Tested Product Studio AST (30% - ₹5,550)</p>
            </div>
          </div>

          <div className="p-2.5 bg-[var(--danger-soft)] text-[var(--danger)] rounded-lg text-[10.5px]">
            <strong>Visual proposal only:</strong> Paid bidding and milestone payouts remain subject to founder decisions and HPay security approval.
          </div>

          <button
            type="submit"
            disabled={isSuspended}
            className="btn-cobalt w-full text-xs"
          >
            Submit Proposal to Client (Simulation)
          </button>
        </form>
      </div>
    </div>
  );
}
