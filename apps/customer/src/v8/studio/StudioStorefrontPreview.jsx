import React, { useState, useRef, useEffect } from 'react';
import { ZBtn, ZPill } from './studio-shared.jsx';
import ThemeStorefrontRenderer from './ThemeStorefrontRenderer.jsx';
import { FIFTEEN_FREE_TEMPLATES } from './studio-template-catalog-data.js';

/**
 * PS-VIS-11: Published Storefront Consumer Preview
 * Route: /studio/preview/@handle
 * Consumer view of a published storefront under a public vanity URL.
 * Demonstrates unified goods + bookable services with Pay After Service notice,
 * 15 renderable starter themes with canonical IDs (ST-FREE-001..015),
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
  const [activeTmpl, setActiveTmpl] = useState(() => selectedTemplate || FIFTEEN_FREE_TEMPLATES[0]);
  const [localBag, setLocalBag] = useState(bagCount);
  const [isCartOpen, setIsCartOpen] = useState(false);

  const drawerRef = useRef(null);
  const closeBtnRef = useRef(null);
  const lastFocusedRef = useRef(null);
  const mainContentRef = useRef(null);

  useEffect(() => {
    if (selectedTemplate) {
      setActiveTmpl(selectedTemplate);
    }
  }, [selectedTemplate]);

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

  const handleAddToBag = (item) => {
    const nextBag = localBag + 1;
    setLocalBag(nextBag);
    onUpdateBagCount && onUpdateBagCount(nextBag);
    setIsCartOpen(true);
    onShowToast && onShowToast({
      title: 'Item Added to Bag',
      desc: `${item?.name || 'Item'} added. Bag count: ${nextBag} (Client state simulation only).`
    });
  };

  const handleUpdateQty = (delta) => {
    const nextBag = Math.max(1, localBag + delta);
    setLocalBag(nextBag);
    onUpdateBagCount && onUpdateBagCount(nextBag);
  };

  const handleBookSlot = (item) => {
    onShowToast && onShowToast({
      title: 'Service Booking Sheet',
      desc: `${item?.name || 'Service'} booking simulated. Pay After Service proposal active (V2.2-DEC-02). Zero online money flow.`
    });
  };

  const itemUnitPrice = 1850;
  const subtotal = itemUnitPrice * localBag;

  return (
    <div className="space-y-4 relative">
      {/* Background Storefront Content — Isolated when Cart Drawer is Open (E3-F3) */}
      <div ref={mainContentRef} className="space-y-4">
        {/* Vanity URL Bar & 15-Theme Switcher */}
        <div className="panel-inset px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs overflow-hidden">
          <div className="flex items-center gap-2 text-[var(--ink-2)] min-w-0 font-mono">
            <span>🔒</span>
            <span className="truncate">https://howdi.in/shop/{activeTmpl.creator || '@howdistudio'}</span>
          </div>

          {/* Quick 15 Starter Theme Selector */}
          <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto">
            <label htmlFor="theme-select-preview" className="text-[11px] font-bold text-[var(--ink-2)] shrink-0">
              Theme:
            </label>
            <select
              id="theme-select-preview"
              value={activeTmpl.id}
              onChange={(e) => {
                const found = FIFTEEN_FREE_TEMPLATES.find((t) => t.id === e.target.value);
                if (found) {
                  setActiveTmpl(found);
                  if (onShowToast) {
                    onShowToast({
                      title: 'Theme Switched',
                      desc: `Now rendering ${found.title} (${found.canonicalId})`,
                    });
                  }
                }
              }}
              className="px-2 py-1 text-xs font-semibold rounded-lg border border-[var(--line)] bg-[var(--panel)] text-[var(--ink)] cursor-pointer focus:outline-none focus:ring-1 focus:ring-[var(--cobalt)] min-w-0 w-full sm:w-auto max-w-[190px] sm:max-w-xs truncate"
            >
              {FIFTEEN_FREE_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.canonicalId}: {t.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Real Rendered Theme Storefront */}
        <ThemeStorefrontRenderer
          template={activeTmpl}
          onAddToBag={handleAddToBag}
          onBookSlot={handleBookSlot}
          onShowToast={onShowToast}
          bagCount={localBag}
          setIsCartOpen={setIsCartOpen}
        />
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
                className="w-8 h-8 rounded-full panel-inset flex items-center justify-center text-sm font-bold text-[var(--ink-2)] hover:border-[var(--cobalt)] transition focus-visible:ring-2 focus-visible:ring-[var(--cobalt)] focus:outline-none cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Cart Items List */}
            <div className="space-y-4">
              <div className="panel-inset p-4 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-extrabold text-[var(--ink)]">
                      {activeTmpl.title} Specimen
                    </h4>
                    <p className="text-[10px] text-[var(--ink-3)]">
                      Archetype: {activeTmpl.archetype} • Verified Safe
                    </p>
                  </div>
                  <span className="font-bold text-xs text-[var(--ink)]">
                    ₹{itemUnitPrice.toLocaleString('en-IN')}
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
                      className="w-7 h-7 rounded-lg panel-inset flex items-center justify-center font-bold disabled:opacity-30 disabled:cursor-not-allowed hover:border-[var(--cobalt)] focus-visible:ring-2 focus-visible:ring-[var(--cobalt)] focus:outline-none cursor-pointer"
                    >
                      −
                    </button>
                    <span className="font-mono font-bold px-2">{localBag}</span>
                    <button
                      type="button"
                      onClick={() => handleUpdateQty(1)}
                      aria-label="Increase quantity"
                      className="w-7 h-7 rounded-lg panel-inset flex items-center justify-center font-bold hover:border-[var(--cobalt)] focus-visible:ring-2 focus-visible:ring-[var(--cobalt)] focus:outline-none cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                  <div className="text-right">
                    <span className="font-extrabold text-sm text-[var(--cobalt-ink)]">
                      ₹{subtotal.toLocaleString('en-IN')}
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
                <span className="font-bold text-[var(--ink)]">₹{subtotal.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-[var(--ink-2)]">
                <span>Estimated Delivery</span>
                <span className="font-bold text-[var(--ok)]">FREE (Wave 1)</span>
              </div>
              <div className="border-t border-[var(--line)] pt-2 flex justify-between font-extrabold text-sm text-[var(--ink)]">
                <span>Estimated Total</span>
                <span className="text-[var(--cobalt-ink)]">₹{subtotal.toLocaleString('en-IN')}</span>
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
