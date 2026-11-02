import React, { useState, useRef, useEffect } from 'react';
import { ZBtn, ZPill } from './studio-shared.jsx';

/**
 * PS-VIS-11: Published Storefront Consumer Preview
 * Route: /studio/preview/@handle
 * Consumer view of a published storefront under a public vanity URL.
 * Demonstrates unified goods + bookable services with Pay After Service notice,
 * and an interactive slide-out cart drawer with focus management and containment.
 * 
 * INVARIANT: MONEY_DISABLED is strictly enforced.
 * Cart drawer simulates local item summary, counters, and explicit non-payment lockout.
 */
export default function StudioStorefrontPreview({
  state = 'normal',
  onNavigate,
  onShowToast,
  selectedTemplate,
  bagCount = 1,
  onUpdateBagCount
}) {
  const [localBag, setLocalBag] = useState(bagCount);
  const [isCartOpen, setIsCartOpen] = useState(false);

  const drawerRef = useRef(null);
  const closeBtnRef = useRef(null);
  const lastFocusedRef = useRef(null);
  const mainContentRef = useRef(null);

  // Background accessibility isolation & focus management (E3-F3 & P1-02)
  useEffect(() => {
    if (isCartOpen) {
      lastFocusedRef.current = document.activeElement;
      if (mainContentRef.current) {
        mainContentRef.current.setAttribute('aria-hidden', 'true');
        mainContentRef.current.setAttribute('inert', '');
      }
      const timer = setTimeout(() => {
        if (closeBtnRef.current) {
          closeBtnRef.current.focus({ preventScroll: true });
        }
      }, 50);
      return () => clearTimeout(timer);
    } else {
      if (mainContentRef.current) {
        mainContentRef.current.removeAttribute('aria-hidden');
        mainContentRef.current.removeAttribute('inert');
      }
      if (lastFocusedRef.current && typeof lastFocusedRef.current.focus === 'function') {
        lastFocusedRef.current.focus({ preventScroll: true });
      }
    }
  }, [isCartOpen]);

  // Cleanup background inertness on unmount
  useEffect(() => {
    return () => {
      if (mainContentRef.current) {
        mainContentRef.current.removeAttribute('aria-hidden');
        mainContentRef.current.removeAttribute('inert');
      }
    };
  }, []);

  // Keyboard focus trap containment (Tab / Shift+Tab) and Escape key close (P1-02)
  const handleDrawerKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setIsCartOpen(false);
      return;
    }
    if (e.key === 'Tab') {
      const panel = drawerRef.current;
      if (!panel) return;
      const focusables = [
        ...panel.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ].filter((el) => el.tabIndex >= 0 && el.offsetParent !== null);

      if (!focusables.length) {
        e.preventDefault();
        return;
      }
      const firstEl = focusables[0];
      const lastEl = focusables[focusables.length - 1];

      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    }
  };

  const handleAddToBag = () => {
    const nextBag = localBag + 1;
    setLocalBag(nextBag);
    onUpdateBagCount && onUpdateBagCount(nextBag);
    setIsCartOpen(true);
    onShowToast && onShowToast({
      title: 'Item Added to Bag',
      desc: `Matcha Tea Set added. Bag count: ${nextBag} (Client state simulation only).`
    });
  };

  const handleUpdateQty = (delta) => {
    const nextBag = Math.max(1, localBag + delta);
    setLocalBag(nextBag);
    onUpdateBagCount && onUpdateBagCount(nextBag);
  };

  const handleBookSlot = () => {
    onShowToast && onShowToast({
      title: 'Service Booking Sheet',
      desc: 'PS2-VIS-01 Service booking sheet simulated. Pay After Service proposal active (V2.2-DEC-02). Zero online money flow.'
    });
  };

  const itemUnitPrice = 1850;
  const subtotal = itemUnitPrice * localBag;

  return (
    <div className="space-y-4 relative">
      {/* Background Storefront Content — Isolated when Cart Drawer is Open (E3-F3) */}
      <div ref={mainContentRef} className="space-y-4">
        {/* Vanity URL Bar */}
      <div className="panel-inset px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <div className="flex items-center gap-2 text-[var(--ink-2)] min-w-0">
          <span>🔒</span>
          <span className="truncate">https://howdi.in/shop/@artisancrafts</span>
        </div>
        <ZPill kind="danger" className="text-[10px] shrink-0">V2.2-DEC-01 Pending Approval</ZPill>
      </div>

      {/* Customer Store View */}
      <div className="card-panel overflow-hidden border border-[var(--line)] shadow-sm">
        {/* Store Header */}
        <header className="p-4 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-700 flex items-center justify-center text-white font-black text-sm shrink-0">
              AC
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[var(--ink)] leading-snug">Artisan Crafts Studio</h2>
              <p className="text-[10px] text-[var(--ink-3)] truncate">
                Handmade stoneware & studio workshops • Bengaluru
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs font-semibold text-[var(--ink-2)] flex-wrap">
            <div className="flex items-center gap-3">
              <span className="cursor-pointer text-[var(--cobalt)]">Shop</span>
              <span className="cursor-pointer">Workshops</span>
              <span className="cursor-pointer">Story</span>
            </div>
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              aria-label={`Open Shopping Bag (${localBag} items)`}
              aria-haspopup="dialog"
              aria-expanded={isCartOpen}
              className="panel-inset px-3 py-1 rounded-full cursor-pointer hover:border-[var(--cobalt)] flex items-center gap-1.5 transition text-xs font-bold text-[var(--ink)] focus-visible:ring-2 focus-visible:ring-[var(--cobalt)] focus:outline-none shrink-0"
            >
              <span>🛍️</span>
              <span>Bag ({localBag})</span>
            </button>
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
          <ZBtn
            kind="pri"
            onClick={() =>
              onShowToast && onShowToast({
                title: 'Catalog Navigation',
                desc: 'Browsing winter collection items in simulated consumer view.'
              })
            }
            className="self-start mt-3 text-xs min-h-[36px]"
          >
            Explore Catalog
          </ZBtn>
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
              <ZBtn
                kind="sec"
                onClick={handleAddToBag}
                className="w-full text-xs min-h-[36px]"
              >
                Add to Bag (Simulation)
              </ZBtn>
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
              <ZBtn
                kind="pri"
                onClick={handleBookSlot}
                className="w-full text-xs min-h-[36px]"
              >
                Book Time Slot (Simulation)
              </ZBtn>
            </div>
          </div>
        </div>
      </div>
      </div>

      {/* Slide-Out Cart Drawer (ZenKit Pattern) */}
      {isCartOpen && (
        <div
          className="studio-drawer-backdrop"
          onClick={() => setIsCartOpen(false)}
          onKeyDown={handleDrawerKeyDown}
        >
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-cart-title"
            className="studio-drawer-panel p-6 overflow-y-auto space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-4">
              <div>
                <h3 id="studio-cart-title" className="text-base font-extrabold text-[var(--ink)]">
                  Shopping Bag ({localBag})
                </h3>
                <p className="text-[11px] text-[var(--ink-3)]">
                  Client-side simulation preview
                </p>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => setIsCartOpen(false)}
                aria-label="Close Shopping Bag"
                className="w-8 h-8 rounded-full panel-inset flex items-center justify-center text-sm font-bold text-[var(--ink-2)] hover:border-[var(--cobalt)] transition focus-visible:ring-2 focus-visible:ring-[var(--cobalt)] focus:outline-none"
              >
                ✕
              </button>
            </div>

            {/* Cart Items List */}
            <div className="space-y-4">
              <div className="panel-inset p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-extrabold text-[var(--ink)]">Matcha Tea Set</h4>
                    <p className="text-[10px] text-[var(--ink-3)]">Earthy Red Stoneware • Hand-glazed</p>
                  </div>
                  <span className="font-bold text-xs text-[var(--ink)]">
                    ₹{itemUnitPrice.toLocaleString()}
                  </span>
                </div>

                {/* Quantity and Line Total */}
                <div className="flex items-center justify-between pt-2 border-t border-[var(--line)] text-xs">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleUpdateQty(-1)}
                      disabled={localBag <= 1}
                      aria-label="Decrease quantity"
                      className="w-7 h-7 rounded-lg panel-inset flex items-center justify-center font-bold disabled:opacity-30 disabled:cursor-not-allowed hover:border-[var(--cobalt)] focus-visible:ring-2 focus-visible:ring-[var(--cobalt)] focus:outline-none"
                    >
                      −
                    </button>
                    <span className="font-mono font-bold px-2">{localBag}</span>
                    <button
                      type="button"
                      onClick={() => handleUpdateQty(1)}
                      aria-label="Increase quantity"
                      className="w-7 h-7 rounded-lg panel-inset flex items-center justify-center font-bold hover:border-[var(--cobalt)] focus-visible:ring-2 focus-visible:ring-[var(--cobalt)] focus:outline-none"
                    >
                      +
                    </button>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold text-sm text-[var(--cobalt-ink)]">
                      ₹{subtotal.toLocaleString()}
                    </span>
                    <span className="block text-[9px] text-[var(--ink-3)] font-normal">
                      (Synthetic Total)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Order Summary */}
            <div className="panel-inset p-4 rounded-xl space-y-2 text-xs">
              <div className="flex justify-between text-[var(--ink-2)]">
                <span>Items Subtotal ({localBag} items)</span>
                <span className="font-bold text-[var(--ink)]">₹{subtotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-[var(--ink-2)]">
                <span>Estimated Delivery</span>
                <span className="font-bold text-[var(--ok)]">FREE (Wave 1)</span>
              </div>
              <div className="border-t border-[var(--line)] pt-2 flex justify-between font-extrabold text-sm text-[var(--ink)]">
                <span>Estimated Total</span>
                <span className="text-[var(--cobalt-ink)]">₹{subtotal.toLocaleString()}</span>
              </div>
            </div>

            {/* MONEY_DISABLED Safeguard Banner */}
            <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl space-y-1">
              <div className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-bold text-xs">
                <span>⚠️</span>
                <span>MONEY_DISABLED Invariant Active</span>
              </div>
              <p className="text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                Payments and live checkout are strictly disabled under the HOWDI financial safety invariant.
                This cart drawer demonstrates client-side summary calculation only. No monetary charges will occur.
              </p>
            </div>

            {/* Actions */}
            <div className="space-y-2 pt-2">
              <ZBtn
                kind="pri"
                full
                disabled
                className="opacity-50 cursor-not-allowed text-xs font-bold py-3"
              >
                🔒 Live Checkout Disabled (Simulation Only)
              </ZBtn>
              <ZBtn
                kind="sec"
                full
                onClick={() => setIsCartOpen(false)}
                className="text-xs font-bold py-2.5"
              >
                Continue Browsing Storefront
              </ZBtn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
