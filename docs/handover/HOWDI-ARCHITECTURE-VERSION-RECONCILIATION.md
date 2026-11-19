# HOWDI — Architecture Version Reconciliation

**Document ID:** `HOWDI-ARCHITECTURE-VERSION-RECONCILIATION-20261108`  
**Date:** 8 November 2026  
**Auditor:** Gemini Antigravity  
**Status:** RECONCILED & FROZEN  

---

## 1. Architectural Lineage & Evolution

HOWDI's architectural specifications have evolved across three primary epochs:

```
Epoch 1: V8 Build Handoff & Flow 318 (27 Sep 2026 PDF)
   ├── 5-item dock (Home, Connect, Shop, Works, Learn & Earn)
   ├── Primary focus: Crochet / handmade artisan e-commerce
   └── Connect as a secondary toggle inside Shop
          │
          ▼
Epoch 2: 75 Capabilities Discovery & Gap Audit (HOWDI-FEATURE-DISCOVERY-001)
   ├── 6-Pillar Dock conceptualized; Zen V2 Gallery 180 + Amendment 210
   ├── Identified GAP-01..GAP-06 (Deep linking, OTP length, Shop grid vs hero)
   └── Missing design items: Biometric A05, Real-time Canvas B05, Live Streaming C06
          │
          ▼
Epoch 3: Current Founder Invariants (8 Nov 2026 — FROZEN CANONICAL)
   ├── 6-Pillar Dock: Connect · Shop · Spark · Move · Work · Learn (FOUNDER-NAV-FREEZE-001)
   ├── Spark fixed at dock center; Home opens strictly via Logo/Name (NO 7th dock item)
   ├── Single shared identity with public @handle, private internal IDs, and RBAC
   ├── PostgreSQL authoritative storage with 10-minute disconnection offline grace
   └── Controlled multi-sided Khammam pilot; MONEY_DISABLED = true
```

---

## 2. Definitive Reconciliation of Historical Discrepancies

### 2.1 The Navigation Dock Conflict
- **Historical Requirement (V8 PDF):** Home was an explicit dock item alongside Connect, Shop, Works, and Learn & Earn.
- **Current Canonical Invariant:** **SUPERSEDED**. Home opens via the HOWDI logo/name. Dock contains strictly: `Connect · Shop · Spark · Move · Work · Learn`. Spark is the central anchor. Works is independent. Storefront belongs in Shop.

### 2.2 GAP-04: OTP Length Mismatch
- **Discrepancy:** Auth API contract specified 6-digit OTP, while early UI mocks showed 4 digits.
- **Reconciliation:** Standardized on **6-digit OTP** across customer `HowdiAuthV2.jsx` and backend `server.js`.

### 2.3 GAP-03: Shop Landing Layout
- **Discrepancy:** Zen V2 Screen #065 (Multi-column grid) vs. Amendment 210 (Hero banner feed).
- **Reconciliation:** Pinned Hero Banner with catalog multi-column grid below, verified in `apps/customer/src/v8/shop/`.

### 2.4 GAP-05: The Proposed 602-Screen Atlas
- **Discrepancy:** A proposed extended atlas of 602 screens was circulating.
- **Reconciliation:** Founder formally ruled this **PROPOSED, NOT APPROVED**. The canonical reference remains the approved Zen V2 180-screen set plus approved visual approval ledger boards.

---

## 3. Pillar-by-Pillar Implementation Ground Truth

1. **Connect:** Feeds, messaging, and creator tools implemented. Spaces locked awaiting `SpacesV2.jsx` baseline resolution and C08/C09 accessibility fixes.
2. **Shop:** Catalog and guest bag verified. Orders fail-closed; live payments blocked.
3. **Spark:** Central dock anchor verified (`howdi-nav-freeze.test.mjs`). Route dispatcher to Work/Shop/Learn requires unified wiring.
4. **Move:** Driver earnings M12 PostgreSQL suite verified (`5755f0e`). Rider dispatch and ambulance emergency flows remain design-only.
5. **Work:** Work R3 mock accepted (70/70, 90/90). Work R4 draft privacy boundary requires verification once published.
6. **Learn:** PR #57 frontend imported; lifecycle timeouts verified (38/38 tests). School OS live API client built.
7. **Product Studio:** 12 screens implemented in 22 greenfield files (77/77 tests PASS). 6 policy proposals held.
