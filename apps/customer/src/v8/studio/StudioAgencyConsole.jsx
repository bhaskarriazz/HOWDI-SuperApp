import React from 'react';

/**
 * PS-VIS-10: Agency Multi-Store Management Console
 * Route: /studio/agency
 * Multi-store fleet console for registered agencies managing client stores.
 * Reflects proposed 5-store quota cap (DEC-306 Proposal) with disabled states when reached.
 */
export default function StudioAgencyConsole({
  state = 'normal',
  onNavigate,
  onShowToast
}) {
  const isQuotaFull = state === 'quota_limit';

  const stores = [
    {
      name: 'Organic Roots Farm',
      url: 'howdi.in/shop/@organicroots',
      template: 'Artisan Pottery Pro',
      status: 'Published',
      statusChip: 'chip-ok'
    },
    {
      name: 'Kerala Bakers Co.',
      url: 'howdi.in/shop/@keralabakes',
      template: 'Nordic Minimalist v1',
      status: 'Published',
      statusChip: 'chip-ok'
    },
    {
      name: 'Bliss Ayurvedic Care',
      url: 'howdi.in/shop/@blisscare',
      template: 'Holistic Wellness Clinic',
      status: 'Draft Staging',
      statusChip: 'chip-warn'
    },
    {
      name: 'Urban Clay Works',
      url: 'howdi.in/shop/@urbanclay',
      template: 'Artisan Pottery Pro',
      status: 'Published',
      statusChip: 'chip-ok'
    }
  ];

  const handleProvision = () => {
    if (isQuotaFull) {
      onShowToast && onShowToast({
        title: 'Quota Blocked',
        desc: 'Agency quota limit reached (5/5). Upgrade requires founder authorization.'
      });
      return;
    }
    onShowToast && onShowToast({
      title: 'Provision Simulated',
      desc: 'New client storefront slot provisioned locally.'
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--cobalt-ink)]">
            Business OS / Agency Tier
          </span>
          <h2 className="text-xl font-extrabold text-[var(--ink)]">Agency Multi-Storefront Console</h2>
          <p className="text-xs text-[var(--ink-3)]">
            Manage multiple client storefronts under one registered agency tenant (DEC-306 Proposal)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`chip ${isQuotaFull ? 'chip-danger' : 'chip-ok'}`}>
            {isQuotaFull ? 'Quota Reached: 5/5 Stores' : 'Quota: 4/5 Stores Used'}
          </span>
        </div>
      </div>

      {/* Quota Progress Bar */}
      <div className="card-panel p-4 space-y-2 border border-[var(--line)]">
        <div className="flex justify-between text-xs font-semibold">
          <span className="text-[var(--ink)]">Agency Quota Allocation (DEC-306 Proposal)</span>
          <span className="text-[var(--cobalt-ink)]">{isQuotaFull ? '5 of 5' : '4 of 5'} Managed Stores</span>
        </div>
        <div className="w-full bg-[var(--line-2)] h-2 rounded-full overflow-hidden">
          <div
            className={`${isQuotaFull ? 'bg-[var(--danger)]' : 'bg-[var(--cobalt)]'} h-full transition-all`}
            style={{ width: isQuotaFull ? '100%' : '80%' }}
          ></div>
        </div>
        <p className="text-[11px] text-[var(--ink-3)]">
          Proposal: Registered agencies receive a default quota cap of 5 storefronts. Expansion requires verified enterprise upgrade.
        </p>
      </div>

      {/* Managed Stores Fleet Table */}
      <div className="card-panel overflow-hidden border border-[var(--line)] shadow-sm">
        <div className="p-4 border-b border-[var(--line)] flex justify-between items-center">
          <h3 className="text-xs font-bold text-[var(--ink)] uppercase">Client Storefront Fleet</h3>
          <button
            type="button"
            onClick={handleProvision}
            className={`${
              isQuotaFull ? 'btn-outline opacity-50 cursor-not-allowed' : 'btn-cobalt'
            } text-xs`}
            disabled={isQuotaFull}
          >
            + Provision Client Store
          </button>
        </div>
        <div className="divide-y divide-[var(--line)] text-xs">
          {stores.map((store) => (
            <div key={store.url} className="p-3.5 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-[var(--ink)]">{store.name}</h4>
                <span className="text-[10px] text-[var(--ink-3)] font-mono">
                  {store.url} • Template: {store.template}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className={`chip ${store.statusChip} text-[10px]`}>{store.status}</span>
                <button
                  type="button"
                  onClick={() => onNavigate && onNavigate('PS-VIS-03')}
                  className="btn-outline px-3 py-1 text-xs"
                >
                  Edit Store
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
