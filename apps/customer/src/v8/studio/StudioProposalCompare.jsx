import React from 'react';

/**
 * PS-VIS-07: Proposal Comparison & Selection Matrix
 * Route: /studio/rfp/compare
 * Multi-proposal side-by-side comparison matrix for client merchants to evaluate
 * candidate proposals, ratings, milestone schedules, and select a designer.
 */
export default function StudioProposalCompare({
  state = 'normal',
  onNavigate,
  onShowToast,
  onSelectCandidate
}) {
  const candidates = [
    {
      id: 'cand-arjun',
      name: 'Arjun Mehta',
      handle: '@arjun_ux',
      avatar: 'AM',
      avatarBg: 'bg-blue-600',
      rating: '4.96',
      jobs: '48 jobs',
      fee: '18,500',
      timeline: '6 Days',
      milestones: '3 Stages',
      quote:
        'Specialized in agri-food storefronts. Will deliver custom palette, farm story block, and verified responsive AST...',
      isTopPick: true
    },
    {
      id: 'cand-sneha',
      name: 'Sneha Kulkarni',
      handle: '@sneha_ui',
      avatar: 'SK',
      avatarBg: 'bg-purple-600',
      rating: '4.89',
      jobs: '22 jobs',
      fee: '16,000',
      timeline: '8 Days',
      milestones: '2 Stages',
      quote:
        'UI designer with strong Figma backgrounds. Will deliver full layout and export clean JSON tokens.',
      isTopPick: false
    },
    {
      id: 'cand-vikas',
      name: 'Vikas Rao',
      handle: '@vikas_design',
      avatar: 'VR',
      avatarBg: 'bg-stone-600',
      rating: '4.82',
      jobs: '14 jobs',
      fee: '14,500',
      timeline: '10 Days',
      milestones: '3 Stages',
      quote:
        'Fast turnaround, minimalist design approach. Portfolio includes organic honey and spices stores.',
      isTopPick: false
    }
  ];

  const handleSelect = (candName) => {
    onSelectCandidate && onSelectCandidate(candName);
    onShowToast && onShowToast({
      title: 'Candidate Selected (Local)',
      desc: `Simulated candidate selection: ${candName}. Opens milestone workspace.`
    });
    onNavigate && onNavigate('PS-VIS-08');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
            Work / Project Management
          </span>
          <h2 className="text-xl font-extrabold text-[var(--ink)]">Compare Freelancer Proposals</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Project: <strong>Organic Roots Farm Storefront Redesign</strong> (3 Proposals Received - Synthetic)
          </p>
        </div>
        <span className="chip chip-ok">Selection Phase</span>
      </div>

      {/* 3-Way Comparison Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {candidates.map((cand) => (
          <div
            key={cand.id}
            className={`card-panel p-5 space-y-4 shadow-sm relative transition ${
              cand.isTopPick
                ? 'border-2 border-[var(--cobalt)] shadow-md'
                : 'border border-[var(--line)] hover:border-[var(--cobalt)]'
            }`}
          >
            {cand.isTopPick && (
              <span className="absolute -top-3 right-4 chip chip-cobalt text-[10px]">
                Top Rated Pick
              </span>
            )}
            <div className="flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-xl ${cand.avatarBg} flex items-center justify-center text-white font-bold text-sm`}
              >
                {cand.avatar}
              </div>
              <div>
                <h4 className="text-sm font-bold text-[var(--ink)]">{cand.name}</h4>
                <span className="text-xs text-amber-500 font-bold">
                  ★ {cand.rating} <span className="text-[var(--ink-3)] font-normal">({cand.jobs})</span>
                </span>
              </div>
            </div>

            <div className="panel-inset p-3 rounded-xl space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--ink-3)]">Total Fee:</span>
                <span className="font-bold text-[var(--ink)]">
                  ₹{cand.fee} <span className="text-[10px] font-normal text-[var(--ink-3)]">(Synthetic)</span>
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-3)]">Timeline:</span>
                <span className="font-bold text-[var(--ink)]">{cand.timeline}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-3)]">Milestones:</span>
                <span className="font-bold text-[var(--ink)]">{cand.milestones}</span>
              </div>
            </div>

            <p className="text-xs text-[var(--ink-2)] line-clamp-3">
              "{cand.quote}"
            </p>

            <button
              type="button"
              onClick={() => handleSelect(cand.name)}
              className={`${cand.isTopPick ? 'btn-cobalt' : 'btn-outline'} w-full text-xs`}
            >
              Select {cand.name}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
