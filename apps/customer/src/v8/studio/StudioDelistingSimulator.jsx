import React from 'react';

/**
 * PS-VIS-12: Template Delisting & Grandfathering Simulator
 * Route: /studio/delisting-simulator
 * Interactive proof showing that template removal or creator withdrawal from the marketplace
 * immediately hides the template from new merchants while preserving 100% runtime integrity
 * for existing merchants who already deployed snapshot ASTs (DEC-304 Proposal).
 */
export default function StudioDelistingSimulator({
  state = 'normal',
  onNavigate,
  onShowToast
}) {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--danger)]">
            DEC-304 Lifecycle Governance
          </span>
          <h2 className="text-xl font-extrabold text-[var(--ink)]">
            Template Delisting & Grandfathering Simulator
          </h2>
          <p className="text-xs text-[var(--ink-3)]">
            Visual proof of the Runtime Grandfathering invariant: Deleting a template never breaks installed merchant stores
          </p>
        </div>
        <span className="chip chip-hold">DEC-304 Pending Approval</span>
      </div>

      {/* Scenario Simulation Box */}
      <div className="p-4 bg-[var(--danger-soft)] border border-[var(--danger)] rounded-2xl text-xs text-[var(--danger)] space-y-1">
        <strong>SIMULATED EVENT:</strong> Creator <em>@designpro</em> deletes or withdraws{' '}
        <strong>"Nordic Minimalist v1"</strong> from the HOWDI Marketplace.
      </div>

      {/* Side-by-Side Impact Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left: Public Template Marketplace (DELISTED) */}
        <div className="card-panel p-5 space-y-3 border-2 border-[var(--danger)] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--ink)]">1. Public Template Catalog</span>
            <span className="chip chip-danger text-[10px]">DELISTED / REMOVED</span>
          </div>
          <div className="p-3 panel-inset rounded-xl text-center space-y-2 opacity-60">
            <span className="text-2xl">🚫</span>
            <h4 className="text-xs font-bold text-[var(--ink)]">"Nordic Minimalist v1"</h4>
            <p className="text-[11px] text-[var(--ink-3)]">No longer visible in search or categories</p>
          </div>
          <ul className="text-xs text-[var(--ink-2)] space-y-1 list-disc pl-4">
            <li>Hidden from Shop template catalog immediately.</li>
            <li>New merchants CANNOT clone, install, or buy.</li>
            <li>Direct marketplace URL returns 404/Delisted status.</li>
          </ul>
        </div>

        {/* Right: Existing Merchant Store (GRANDFATHERED) */}
        <div className="card-panel p-5 space-y-3 border-2 border-[var(--ok)] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--ink)]">
              2. Existing Merchant Store (@keralabakes)
            </span>
            <span className="chip chip-ok text-[10px]">100% OPERATIONAL</span>
          </div>
          <div className="p-3 bg-[var(--ok-soft)] rounded-xl space-y-1 text-xs">
            <h4 className="font-bold text-[var(--ok)]">Kerala Bakers Co. (Online)</h4>
            <p className="text-[11px] text-[var(--ink-2)]">
              Storefront runs undisturbed from deployed snapshot AST.
            </p>
          </div>
          <ul className="text-xs text-[var(--ink-2)] space-y-1 list-disc pl-4">
            <li>Existing merchant storefront stays LIVE and functional.</li>
            <li>Zero downtime, zero layout breakage, zero 404s.</li>
            <li>Merchant retains full rights to edit their page content.</li>
            <li>Creator attribution preserved in footer metadata.</li>
          </ul>
        </div>
      </div>

      <div className="card-panel p-4 text-xs text-[var(--ink-2)] space-y-1 border border-[var(--line)]">
        <span className="font-bold text-[var(--ink)]">Why Runtime Grandfathering is Essential:</span>
        <p>
          Cascading hard deletion would instantly destroy real business storefronts who trusted the marketplace. Grandfathering isolates merchant uptime from creator churn.
        </p>
      </div>
    </div>
  );
}
