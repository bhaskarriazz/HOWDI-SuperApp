import React from 'react';

/**
 * PS-VIS-09: Designer Ratings, Reviews & History
 * Route: /studio/designer/@handle/reviews
 * Verified client reviews and milestone delivery ratings for designers.
 * Demonstrates trust and reputation without live transactional ties.
 */
export default function StudioDesignerReviews({
  state = 'normal',
  onNavigate,
  onShowToast
}) {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-[var(--line)] pb-4">
        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
          Work / Trust & Reputation
        </span>
        <h2 className="text-xl font-extrabold text-[var(--ink)]">Verified Project History & Reviews</h2>
        <p className="text-xs text-[var(--ink-3)]">
          Portfolio credentials for <strong>@arjun_ux</strong> backed by real client store deliveries (Synthetic Data)
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Granular Trust KPI Breakdown (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="card-panel p-5 space-y-3 border border-[var(--line)] text-center">
            <span className="text-xs text-[var(--ink-3)] font-bold uppercase">Overall Client Rating</span>
            <div className="text-3xl font-black text-amber-500">★ 4.96</div>
            <p className="text-xs text-[var(--ink-2)] font-semibold">
              100% On-Time Delivery • 96% Repeat Rate (Synthetic)
            </p>
          </div>

          <div className="card-panel p-4 space-y-2.5 text-xs">
            <span className="font-bold text-[var(--ink)]">Category Ratings</span>
            <div>
              <div className="flex justify-between text-[11px]">
                <span>Visual Creativity</span>
                <span className="font-bold">4.98</span>
              </div>
              <div className="w-full bg-[var(--line-2)] h-1.5 rounded-full overflow-hidden mt-1">
                <div className="bg-[var(--cobalt)] h-full w-[99%]"></div>
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[11px]">
                <span>Product Studio AST Compliance</span>
                <span className="font-bold">5.00</span>
              </div>
              <div className="w-full bg-[var(--line-2)] h-1.5 rounded-full overflow-hidden mt-1">
                <div className="bg-[var(--ok)] h-full w-[100%]"></div>
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[11px]">
                <span>Communication & Speed</span>
                <span className="font-bold">4.92</span>
              </div>
              <div className="w-full bg-[var(--line-2)] h-1.5 rounded-full overflow-hidden mt-1">
                <div className="bg-[var(--cobalt)] h-full w-[98%]"></div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Verified Review Cards (8 cols) */}
        <div className="lg:col-span-8 space-y-3">
          <div className="card-panel p-4 space-y-2 border border-[var(--line)]">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[var(--ink)]">Ramesh Nair</span>
                <span className="chip chip-ok text-[10px]">Verified Store: @keralabakes</span>
              </div>
              <span className="text-amber-500 font-bold">★★★★★</span>
            </div>
            <p className="text-xs text-[var(--ink-2)]">
              "Arjun designed our artisanal bakery storefront from scratch. The mobile layout at 390px is exceptionally fast, and our customers love the quick-order pastry basket."
            </p>
            <p className="text-[10px] text-[var(--ink-3)] font-mono">
              Delivered on 24 Oct 2026 • Full Storefront Redesign (Synthetic Review)
            </p>
          </div>

          <div className="card-panel p-4 space-y-2 border border-[var(--line)]">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[var(--ink)]">Dr. Sunita Rao</span>
                <span className="chip chip-ok text-[10px]">Verified Store: @ayurcare</span>
              </div>
              <span className="text-amber-500 font-bold">★★★★★</span>
            </div>
            <p className="text-xs text-[var(--ink-2)]">
              "Flawless execution of our dual-action clinic store. Patients can easily buy herbal formulations or book clinical consultations in one seamless flow."
            </p>
            <p className="text-[10px] text-[var(--ink-3)] font-mono">
              Delivered on 18 Oct 2026 • Custom Clinic Workflow (Synthetic Review)
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
