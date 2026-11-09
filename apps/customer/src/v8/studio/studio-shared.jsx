import React, { createContext, useContext, useState } from 'react';

// ==========================================
// CONSTANTS & FOUNDER GOVERNANCE
// ==========================================
export const PS_GOVERNANCE = {
  WATERMARK_TITLE: 'Zen V2 Review Draft — Status: FOUNDER VISUAL APPROVED — TECHNICAL REVIEW PASSED — Synthetic Data Only',
  WATERMARK_SUB: 'All six architecture decisions (V2.2-DEC-01, V2.2-DEC-02, DEC-304, DEC-305, DEC-306, V2.2-DEC-04) are strictly PENDING. No code, migration, hosting, or HPay financial activation authorized.',
  FINANCIAL_BANNER_WARNING: 'FINANCIAL SYSTEM FROZEN: No live payments, escrows, charges, payouts, or banking activations. All monetary figures shown are synthetic prototype simulations only.',
};

// ==========================================
// INITIAL SYNTHETIC DATA
// ==========================================
export const INITIAL_TEMPLATES = [
  {
    id: 'tmpl-01',
    name: 'Nordic Minimalist v1',
    creator: '@elena_nordic',
    verified: true,
    price: 49,
    category: 'Minimalist',
    rating: 4.95,
    installs: 412,
    badge: 'Popular',
    desc: 'Clean typography, ample negative space, and optimized catalog grid for lifestyle and artisan brands.',
    delisted: false,
    pages: ['Home', 'Catalog', 'Product Detail', 'Story', 'Cart']
  },
  {
    id: 'tmpl-02',
    name: 'Artisan Pottery Studio',
    creator: '@craft_studios',
    verified: true,
    price: 39,
    category: 'Crafts',
    rating: 4.88,
    installs: 184,
    badge: 'Verified Creator',
    desc: 'Warm earthy tones, rich storytelling sections, and responsive lookbook carousels.',
    delisted: false,
    pages: ['Home', 'Shop', 'Workshop', 'About']
  },
  {
    id: 'tmpl-03',
    name: 'Tokyo Streetwear Grid',
    creator: '@kenji_style',
    verified: false,
    price: 59,
    category: 'Fashion',
    rating: 4.79,
    installs: 92,
    badge: 'Trending',
    desc: 'High-contrast brutalist aesthetic, bold type headers, and instant drop-countdown banner.',
    delisted: false,
    pages: ['Home', 'Drops', 'Lookbook', 'Archive']
  }
];

export const INITIAL_SECTIONS = [
  { id: 'sec-announcement', name: 'Announcement Bar', on: true, type: 'header' },
  { id: 'sec-hero', name: 'Hero Banner & Video', on: true, type: 'hero' },
  { id: 'sec-grid', name: 'Featured Products Grid', on: true, type: 'catalog' },
  { id: 'sec-story', name: 'Brand Story & Origin', on: true, type: 'story' },
  { id: 'sec-footer', name: 'Footer Navigation & Trust', on: true, type: 'footer' }
];

export const INITIAL_PALETTES = [
  { id: 'nordic', name: 'Nordic Slate', primary: '#1E56F5', bg: '#F3F6FC', panel: '#FFFFFF' },
  { id: 'terracotta', name: 'Warm Terracotta', primary: '#C85A32', bg: '#FBF6F2', panel: '#FFFDFB' },
  { id: 'cobalt', name: 'Cobalt Electric', primary: '#0D38B0', bg: '#F0F4FF', panel: '#FFFFFF' },
  { id: 'sage', name: 'Forest Sage', primary: '#2D6A4F', bg: '#F2F7F4', panel: '#FFFFFF' }
];

export const INITIAL_PAGES = [
  'Home',
  'Shop / Catalog',
  'Product Detail',
  'About & Origin',
  'Cart & Checkout'
];

export const INITIAL_DESIGNER = {
  handle: '@arjun_ux',
  name: 'Arjun Mehta',
  title: 'Senior E-Commerce UX & Storefront Specialist',
  rating: 4.98,
  reviewsCount: 46,
  completedProjects: 52,
  onTimeRate: '99%',
  hourlyRate: 65,
  verified: true,
  bio: 'Specializing in hyper-converting storefront experiences, custom checkout flows, and accessible Zen V2 design systems.',
  packages: [
    { id: 'pkg-page', name: 'Single Page Customization', price: 149, turn: '3 Days', desc: 'Custom hero, product showcase, or checkout revamp.' },
    { id: 'pkg-full', name: 'Complete Storefront Architecture', price: 499, turn: '10 Days', desc: 'Full custom design, mobile-first responsiveness, and AST packaging.' }
  ]
};

export const INITIAL_PROPOSALS = [
  {
    id: 'prop-01',
    designer: '@arjun_ux',
    name: 'Arjun Mehta',
    rating: 4.98,
    reviews: 46,
    bid: 450,
    timeline: '8 Days',
    cover: 'Specialist in organic e-commerce. I will craft a high-converting rustic storefront matching your harvest schedule.',
    milestones: ['M1: Wireframes ($150)', 'M2: Visual Canvas ($200)', 'M3: Delivery ($100)']
  },
  {
    id: 'prop-02',
    designer: '@elena_nordic',
    name: 'Elena Rostova',
    rating: 4.95,
    reviews: 38,
    bid: 520,
    timeline: '7 Days',
    cover: 'Author of Nordic Minimalist v1. Direct AST architectural implementation with instant mobile performance.',
    milestones: ['M1: Identity ($170)', 'M2: Layout AST ($200)', 'M3: Final Handoff ($150)']
  },
  {
    id: 'prop-03',
    designer: '@priya_ux',
    name: 'Priya Patel',
    rating: 4.89,
    reviews: 24,
    bid: 380,
    timeline: '10 Days',
    cover: 'Emphasis on local farm-to-table imagery, quick checkout conversion, and accessibility compliance.',
    milestones: ['M1: Design Mockup ($120)', 'M2: Component Pack ($160)', 'M3: Deployment ($100)']
  }
];

// Initial Revision Pins for PS-VIS-08 (Milestone Review)
export const INITIAL_PINS = [
  { id: 1, text: 'Increase contrast on hero title text', top: '24%', left: '36%' },
  { id: 2, text: 'Ensure footer links have 44px touch targets', top: '65%', left: '70%' }
];

export const INITIAL_AGENCY_STORES = [
  { id: 'store-1', name: 'Urban Green Apothecary', handle: '@urbangreen', status: 'Live Snapshot', traffic: '14.2k/mo' },
  { id: 'store-2', name: 'Komorebi Crafts', handle: '@komorebi', status: 'Live Snapshot', traffic: '8.4k/mo' },
  { id: 'store-3', name: 'Summit Roast Coffee', handle: '@summitcoffee', status: 'Live Snapshot', traffic: '21.5k/mo' },
  { id: 'store-4', name: 'Nordic Woolens Co.', handle: '@nordicwool', status: 'Drafting AST', traffic: 'Pre-launch' },
  { id: 'store-5', name: 'Atelier Minimal', handle: '@atelierminimal', status: 'Reviewing Proof', traffic: 'Pre-launch' }
];

// ==========================================
// SHARED PRESENTATION COMPONENTS
// ==========================================

export function WatermarkBanner() {
  return (
    <div className="watermark-banner p-3 rounded-2xl mb-4 text-center">
      <p className="text-xs font-bold text-[var(--danger)] uppercase tracking-wider">
        {PS_GOVERNANCE.WATERMARK_TITLE}
      </p>
      <p className="text-[11px] text-[var(--ink-3)] mt-0.5">
        {PS_GOVERNANCE.WATERMARK_SUB}
      </p>
    </div>
  );
}

export function StateNoticeBanner({ state }) {
  if (state === 'quota_limit') {
    return (
      <div className="p-3 bg-[var(--warn-soft)] text-[var(--warn-ink)] rounded-xl border border-[var(--warn-ink)]/30 text-xs flex items-center justify-between mb-4">
        <span><strong>SIMULATED STATE: Agency Quota Reached (5/5).</strong> Agency tenant has allocated all 5 free storefront slots. Provisioning new client stores is disabled until enterprise quota authorization (DEC-306).</span>
        <span className="chip chip-warn text-[10px]">5/5 Quota Full</span>
      </div>
    );
  }
  if (state === 'suspended_role') {
    return (
      <div className="p-3 bg-[var(--danger-soft)] text-[var(--danger)] rounded-xl border border-[var(--danger)] text-xs flex items-center justify-between mb-4">
        <span><strong>SIMULATED STATE: Role Suspended.</strong> The current user's role (CREATOR / VENDOR / DESIGNER) has been placed on administrative hold. Storefront publishing and proposal submissions are locked. Base CUSTOMER identity and personal CONNECT messaging remain active.</span>
        <span className="chip chip-danger text-[10px]">Role Suspended</span>
      </div>
    );
  }
  if (state === 'delisted_sim') {
    return (
      <div className="p-3 bg-[var(--ok-soft)] text-[var(--ok)] rounded-xl border border-[var(--ok)] text-xs flex items-center justify-between mb-4">
        <span><strong>SIMULATED STATE: Template Delisted (Grandfathered).</strong> Creator has withdrawn "Nordic Minimalist v1". Marketplace catalog delists the item for new buyers; existing installed merchant storefronts remain 100% active on their deployed snapshot AST (DEC-304).</span>
        <span className="chip chip-ok text-[10px]">Runtime Grandfathered</span>
      </div>
    );
  }
  return null;
}

export function HowdiSixPillarDock({ activePillar = 'SHOP', onSelectPillar }) {
  // FOUNDER-NAV-FREEZE-001: Exactly six pillars: Connect · Shop · Spark · Move · Work · Learn.
  // Spark fixed in the center, elevated. NO Home in dock.
  const pillars = [
    { id: 'CONNECT', label: 'Connect', icon: '💬' },
    { id: 'SHOP', label: 'Shop', icon: '🛍️' },
    { id: 'SPARK', label: 'Spark', icon: '✨', isSpark: true },
    { id: 'MOVE', label: 'Move', icon: '⚡' },
    { id: 'WORK', label: 'Work', icon: '💼' },
    { id: 'LEARN', label: 'Learn', icon: '📚' }
  ];

  return (
    <nav className="howdi-dock-fixed" aria-label="HOWDI Primary Navigation">
      {pillars.map(p => {
        const isActive = activePillar === p.id;
        const classes = [
          'dock-item',
          p.isSpark ? 'is-spark' : '',
          isActive ? 'active' : ''
        ].filter(Boolean).join(' ');

        return (
          <button
            key={p.id}
            type="button"
            className={classes}
            onClick={() => onSelectPillar && onSelectPillar(p.id)}
            aria-label={p.label}
          >
            <div className="dock-icon">{p.icon}</div>
            <span>{p.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

// Toast notification helper for simulated interactions
export function StudioToast({ message, onClose }) {
  if (!message) return null;
  return (
    <div className="fixed bottom-24 right-6 z-50 p-3 bg-[var(--panel)] border border-[var(--cobalt)] shadow-xl rounded-xl max-w-sm flex items-start gap-3 animate-fade-in">
      <div className="text-[var(--cobalt)] font-bold text-sm">ℹ️</div>
      <div className="flex-1">
        <h4 className="text-xs font-bold text-[var(--ink)]">{message.title}</h4>
        <p className="text-[11px] text-[var(--ink-2)] mt-0.5">{message.desc}</p>
      </div>
      <button onClick={onClose} className="text-xs text-[var(--ink-3)] hover:text-[var(--ink)]">✕</button>
    </div>
  );
}

// ZenKit component bridges for approved screens (ZBtn, ZPill)
export function ZBtn({ kind = "pri", children, icon, full = false, className = "", ...props }) {
  const kindClass = kind === "pri" ? "pri" : kind === "sec" ? "sec" : kind === "ghost" ? "ghost" : kind;
  const fullClass = full ? "full" : "";
  return (
    <button
      type="button"
      className={`zk-btn ${kindClass} ${fullClass} ${className}`.trim()}
      {...props}
    >
      {icon && <span className="zk-icon">{icon}</span>}
      {children}
    </button>
  );
}

export function ZPill({ kind = "cobalt", children, className = "" }) {
  return (
    <span className={`zk-pill ${kind} ${className}`.trim()}>
      {children}
    </span>
  );
}
