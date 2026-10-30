import React from 'react';

/**
 * PS-VIS-04: Designer Profile & Portfolio Desk
 * Route: /studio/designer/@handle
 * Public portfolio and packaged design services desk for freelance designers
 * offering storefront AST customizations and turnkey design services.
 */
export default function StudioDesignerProfile({
  state = 'normal',
  onNavigate,
  onShowToast
}) {
  return (
    <div className="space-y-6">
      {/* Profile Hero */}
      <div className="card-panel p-6 flex flex-wrap items-center justify-between gap-4 border border-[var(--line)]">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white text-2xl font-black">
            AM
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-extrabold text-[var(--ink)]">Arjun Mehta</h2>
              <span className="chip chip-ok text-[10px]">Verified Pro Designer</span>
            </div>
            <p className="text-xs font-mono text-[var(--cobalt-ink)]">
              @arjun_ux • Bengaluru, IN (Synthetic Profile)
            </p>
            <p className="text-xs text-[var(--ink-2)] mt-1">
              E-commerce storefront specialist, UI/UX systems & Product Studio AST author
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-center">
          <div className="panel-inset p-3 rounded-xl min-w-[90px]">
            <span className="text-xs text-[var(--ink-3)] block font-bold">Rating</span>
            <span className="text-lg font-black text-amber-500">★ 4.96</span>
          </div>
          <div className="panel-inset p-3 rounded-xl min-w-[90px]">
            <span className="text-xs text-[var(--ink-3)] block font-bold">Projects</span>
            <span className="text-lg font-black text-[var(--ink)]">48 Done</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('PS-VIS-05')}
            className="btn-cobalt text-xs"
          >
            Hire for Custom Project
          </button>
        </div>
      </div>

      {/* Packaged Service Offerings */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[var(--ink)] uppercase tracking-wider">
            Packaged Storefront Design Services
          </h3>
          <span className="chip chip-hold text-[10px]">All Prices Synthetic Examples</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="card-panel p-4 space-y-3 border border-[var(--line)]">
            <span className="chip chip-cobalt text-[10px]">Turnkey Storefront</span>
            <h4 className="text-sm font-bold text-[var(--ink)]">Full Brand Storefront Design</h4>
            <p className="text-xs text-[var(--ink-3)]">
              Complete 4-page responsive storefront, custom palette & typography, catalog styling
            </p>
            <div className="flex items-baseline justify-between pt-2 border-t border-[var(--line)] text-xs">
              <span className="font-bold text-sm text-[var(--ink)]">
                Est. ₹18,000 <span className="text-[10px] text-[var(--ink-3)] font-normal">(Synthetic)</span>
              </span>
              <span className="text-[var(--ink-3)]">5 Days Delivery</span>
            </div>
          </div>

          <div className="card-panel p-4 space-y-3 border border-[var(--line)]">
            <span className="chip chip-cobalt text-[10px]">UX Module</span>
            <h4 className="text-sm font-bold text-[var(--ink)]">Signup & Onboarding Redesign</h4>
            <p className="text-xs text-[var(--ink-3)]">
              Conversion-optimized custom merchant welcome desk, mobile touch targets
            </p>
            <div className="flex items-baseline justify-between pt-2 border-t border-[var(--line)] text-xs">
              <span className="font-bold text-sm text-[var(--ink)]">
                Est. ₹12,000 <span className="text-[10px] text-[var(--ink-3)] font-normal">(Synthetic)</span>
              </span>
              <span className="text-[var(--ink-3)]">3 Days Delivery</span>
            </div>
          </div>

          <div className="card-panel p-4 space-y-3 border border-[var(--line)]">
            <span className="chip chip-cobalt text-[10px]">Single Page</span>
            <h4 className="text-sm font-bold text-[var(--ink)]">Landing Page & Story Redesign</h4>
            <p className="text-xs text-[var(--ink-3)]">
              Bespoke artisan narrative section, video embed styling and review layout
            </p>
            <div className="flex items-baseline justify-between pt-2 border-t border-[var(--line)] text-xs">
              <span className="font-bold text-sm text-[var(--ink)]">
                Est. ₹7,500 <span className="text-[10px] text-[var(--ink-3)] font-normal">(Synthetic)</span>
              </span>
              <span className="text-[var(--ink-3)]">2 Days Delivery</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
