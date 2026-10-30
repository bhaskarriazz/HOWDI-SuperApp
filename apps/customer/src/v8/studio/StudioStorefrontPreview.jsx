import React, { useState } from 'react';

/**
 * PS-VIS-11: Published Storefront Consumer Preview
 * Route: /studio/preview/@handle
 * Consumer view of a published storefront under a public vanity URL.
 * Demonstrates unified goods + bookable services with Pay After Service notice.
 */
export default function StudioStorefrontPreview({
  state = 'normal',
  onNavigate,
  onShowToast,
  bagCount = 1,
  onUpdateBagCount
}) {
  const [localBag, setLocalBag] = useState(bagCount);

  const handleAddToBag = () => {
    const nextBag = localBag + 1;
    setLocalBag(nextBag);
    onUpdateBagCount && onUpdateBagCount(nextBag);
    onShowToast && onShowToast({
      title: 'Item Added to Bag',
      desc: `Matcha Tea Set added. Bag count: ${nextBag} (Client state simulation only).`
    });
  };

  const handleBookSlot = () => {
    onShowToast && onShowToast({
      title: 'Service Booking Sheet',
      desc: 'PS2-VIS-01 Service booking sheet simulated. Pay After Service proposal active (V2.2-DEC-02). Zero online money flow.'
    });
  };

  return (
    <div className="space-y-4">
      {/* Vanity URL Bar */}
      <div className="panel-inset px-4 py-2 flex items-center justify-between text-xs font-mono">
        <div className="flex items-center gap-2 text-[var(--ink-2)]">
          <span>🔒</span>
          <span>https://howdi.in/shop/@artisancrafts</span>
        </div>
        <span className="chip chip-danger text-[10px]">V2.2-DEC-01 Pending Approval</span>
      </div>

      {/* Customer Store View */}
      <div className="card-panel overflow-hidden border border-[var(--line)] shadow-sm">
        {/* Store Header */}
        <header className="p-4 border-b border-[var(--line)] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-700 flex items-center justify-center text-white font-black text-sm">
              AC
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[var(--ink)]">Artisan Crafts Studio</h2>
              <p className="text-[10px] text-[var(--ink-3)]">
                Handmade stoneware & studio workshops • Bengaluru
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold text-[var(--ink-2)]">
            <span className="cursor-pointer text-[var(--cobalt)]">Shop</span>
            <span className="cursor-pointer">Workshops</span>
            <span className="cursor-pointer">Story</span>
            <span className="panel-inset px-2.5 py-1 rounded-full cursor-pointer">
              Bag ({localBag})
            </span>
          </div>
        </header>

        {/* Hero Section */}
        <div className="h-56 bg-gradient-to-r from-amber-50 to-stone-100 dark:from-stone-900 dark:to-amber-950 p-6 flex flex-col justify-center">
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-amber-800 dark:text-amber-300">
            Winter Collection 2026
          </span>
          <h3 className="text-2xl font-black text-[var(--ink)] mt-1">Earthy Ceramics for Mindful Living</h3>
          <p className="text-xs text-[var(--ink-2)] mt-1 max-w-md">
            Every bowl and vase is wheel-thrown by local artisans using 100% natural red clay.
          </p>
          <button
            type="button"
            onClick={() =>
              onShowToast && onShowToast({
                title: 'Catalog Navigation',
                desc: 'Browsing winter collection items in simulated consumer view.'
              })
            }
            className="btn-cobalt self-start mt-3 text-xs"
          >
            Explore Catalog
          </button>
        </div>

        {/* Unified Physical & Service Offerings */}
        <div className="p-6 space-y-4">
          <h4 className="text-sm font-bold text-[var(--ink)]">Popular Offerings</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {/* Physical Item */}
            <div className="panel-inset p-3 rounded-xl space-y-2">
              <div className="h-28 bg-stone-300 dark:bg-stone-700 rounded-lg"></div>
              <div className="flex justify-between items-baseline">
                <span className="font-bold text-[var(--ink)]">Matcha Tea Set</span>
                <span className="font-extrabold text-[var(--ink)]">
                  ₹1,850 <span className="text-[10px] text-[var(--ink-3)] font-normal">(Synthetic)</span>
                </span>
              </div>
              <button
                type="button"
                onClick={handleAddToBag}
                className="btn-outline w-full py-1 text-xs"
              >
                Add to Bag (Simulation)
              </button>
            </div>

            {/* Bookable Service Slot */}
            <div className="panel-inset p-3 rounded-xl space-y-2 border border-[var(--cobalt)]">
              <div className="h-28 bg-blue-100 dark:bg-blue-950 rounded-lg flex items-center justify-center text-2xl">
                🏺
              </div>
              <div className="flex justify-between items-baseline">
                <span className="font-bold text-[var(--ink)]">Weekend Pottery Workshop</span>
                <span className="font-extrabold text-[var(--cobalt-ink)]">
                  ₹1,200 / slot <span className="text-[10px] text-[var(--ink-3)] font-normal">(Synthetic)</span>
                </span>
              </div>
              <button
                type="button"
                onClick={handleBookSlot}
                className="btn-cobalt w-full py-1 text-xs"
              >
                Book Time Slot (Simulation)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
