# HOWDI Development Rules

## Source of truth
- Read `docs/HOWDI-MASTER-ROOT-MAP.md` before architectural changes.
- Current golden baseline is the checked-in customer `App.jsx` and backend `server.js` synchronized from V16.6K2.
- Preserve existing working functionality. Patch existing branches; do not rewrite large working modules without an explicit reason.

## Stack
- Customer: React + Vite.
- Backend: Node.js CommonJS + PostgreSQL via `pg`.
- Reuse the current HTTP/custom route architecture.
- Do not introduce Prisma, Express, or a parallel backend architecture unless explicitly approved.
- Search existing routes/tables/components before adding new ones.

## Identity
- Public identity is `@public_username`.
- Never expose internal HOWDI ID, database user ID, UUID, master ID, or numeric user IDs in customer-facing UI/API payloads.
- One account may have CUSTOMER, CREATOR, VENDOR, WORKER, LEARNER, TEACHER capabilities.
- CUSTOMER is the permanent base role.
- Internal staff roles must never appear in customer My Roles.

## Pillars
- CONNECT is the default HOWDI Home.
- Main pillars: CONNECT, SHOP, WORKS, LEARN & EARN.
- WORKS stays independent. Worker functionality must not be moved into Connect.
- Storefront belongs inside SHOP.
- Vendor is a role, not another main navigation pillar.

## Authentication and security
- One authenticated session must work across all HOWDI modules.
- Do not trust browser-supplied user IDs when the authenticated session identifies the user.
- After login, return the user to the action they originally attempted.
- Never commit secrets, `.env`, API keys, database passwords, tokens, or certificates.

## Development behavior
- Audit before editing: classify Existing / Partial / Missing / Broken.
- Reuse existing PostgreSQL tables/routes where practical.
- Preserve Role Center, Profile, Learn & Earn, Works, Shop, Vibe and Stories unless the task explicitly changes them.
- Run syntax/build checks after changes.
- Report exact files changed, schema changes/migrations, tests run, and known limitations.
- Do not claim completion unless UI + API + persistence are wired end-to-end.

## HOWDI Visual Authority Rule

### Authority order
1. Approved proof visuals: the visual and UI/UX authority.
2. Latest approved tracker delta: overrides only the element it names.
3. Current code and history: implementation evidence, not design authority.
4. Tests: proof of compliance, not a source of design.

### Source of truth
- Approved HOWDI proof visuals are the UI/UX authority for every screen they cover.
- Approval status lives in the HOWDI Spark Master Tracker (Visual Approval Ledger). A visual is "approved" only when the tracker says so.
- When multiple approved proofs exist, use the latest approved tracker revision/delta for the element it explicitly changes, while preserving the remaining visual composition from the approved proof set.
- Current code, git history, earlier branches and earlier PRs are not visual authority when they conflict with an approved proof visual.
- Reference videos are behavior and flow references only, never visual authority.

### How to build
- Implement approved screens brick by brick, matching the approved composition, hierarchy, spacing intent, controls, labels, icons and navigation.
- Do not redesign, modernize, simplify, reinterpret, restyle or invent UI/UX without explicit approval.
- A later approved tracker delta changes only the element it names. Everything else in the approved composition stays as approved, unless the delta explicitly authorizes a broader redesign.
- Responsive work may adapt size, wrapping, stacking and spacing only as far as needed to preserve the approved design at each required width. It must not add, remove, reorder or restyle approved elements.
- Required visual-approval widths: 390, 768, 1280 and 1440px. Other widths (for example 1024px) may be used as extra regression or test widths. They are not visual-approval gates unless an approved tracker row or proof specifically requires them.

### Allowed without new visual approval
These changes are allowed as long as they do not change the approved visual composition:
- Bug fixes that restore approved behavior or appearance.
- Accessibility fixes are allowed without new visual approval when they preserve the approved composition and visual system, including focus visibility, accessible names, keyboard/screen-reader support, touch-target sizing and contrast adjustments within the approved visual palette. If accessibility compliance requires a visible change outside the approved palette, hierarchy, layout or component treatment, stop and report it as a visual conflict before changing the design.
- Security, privacy and data-correctness fixes (for example, not exposing internal IDs, or ignoring tampered stored values).
- Performance, test, fixture and tooling changes with no visible UI effect.

If one of these fixes would visibly change an approved screen, treat it as a conflict (below).

### Tests
- Tests validate the approved design. Never change the implementation, or the design, just to make a test pass.
- Never loosen an assertion to make the current implementation pass. If a test fails on real clipping, overlap or a missing approved element, the failure stands until the implementation matches the approved design.

### Conflicts
- If an approved requirement conflicts with an approved visual, or cannot physically fit at a required width, stop before changing the visual.
- Report the exact conflict: tree or commit, width, element measurements (positions and sizes), and screenshots.
- Do not resolve the conflict by inventing a layout. Wait for an approved decision or tracker delta.

### Shipping
- Do not push or merge an inferred, unapproved or experimental visual change.
- Every visual change handed off must name its approval (tracker row or delta), its base tree or commit, and its evidence (screenshots at the required widths).
