# W28-11 — My HOWDI role status handoff

**Branch:** `cw2/w28-11-myhowdi-roles-20261128`

**Base:** reconciled Customer/Admin checkpoint `863183064824c3e0f366a4a42d0bc581c2b5db37`

**Source owner:** CW2

**Final integration:** Gemini Antigravity

## Scope delivered

This isolated Customer component change updates My HOWDI G06, My Roles G07, and role detail G09. It preserves the existing Zen routes, role activation/application handlers, session-scoped request adapter, approved navigation, shared header, dock, and global theme engine.

- G06 lists only roles whose existing API response has `publicBadge: true` under **Active public capabilities**. Active roles without a public badge are shown separately; a source with no badge metadata is not claimed as public.
- G06 and G07 distinguish active roles from changes requested, in-review, approved-but-not-active, rejected, and suspended/expired/revoked states.
- G07 includes server-provided description, reviewer note, requested/decision dates, and active role destinations. Active role selection opens its existing destination. Pending roles remain review-only.
- G09 routes a correction request or rejection through that role's existing application flow. It does not enable a route for a role with no supported application destination. An approved but unverified role remains blocked from its workspace.
- Application references are rendered only if a valid public reference is actually present in a response. The current My HOWDI status endpoint does not return one, so G07 says so explicitly.
- The existing session-bound API loader continues to discard delayed results after an account or session boundary changes.

No backend, schema, authentication, App shell, shared navigation, or theme-engine files were changed.

## Existing API contracts used

| Request | Use | Limits observed in source |
| --- | --- | --- |
| `GET /api/my-howdi/roles` | Read signed-in account roles and status | Returns `code`, `label`, `description`, `mode`, `status`, `isPrimary`, `publicBadge`, `requestedAt`, `decidedAt`, `rejectionReason`, `onboardingState`, and `next`. No application reference, attachment list, pagination, or explicit assignment status. |
| `GET /api/v8/rides` | Existing separate rider application status source | If unavailable/gated, the screen keeps Rider status unavailable instead of converting it into an empty result. This source does not currently provide My HOWDI public-badge metadata. |
| Existing role-specific routes | Creator/Learner activation and Vendor/Worker/Teacher application continuation | Preserved. No new endpoint or role grant was added. Approval/activation remains server-controlled. |

## Backend and integration blockers

1. Codex must decide whether the role-status response can include a **public application reference** (domain public code only; never a database identifier) for each role application.
2. The current response flattens some correction/review states into `PENDING`; only a returned `onboardingState` such as `CHANGES_REQUIRED` is presented as a correction request. Vendor, Worker, Teacher, and Rider status normalization still needs authenticated source verification per domain.
3. Assigned, needs-information, active, suspended, and expired review-queue semantics are not a general customer application-history contract. The UI does not invent them.
4. The full-app regression `apps/customer/tests/howdi-myhowdi.browser.mjs` did not reach G07 at 1280px: after returning from HPay, the mounted browser showed the Profile screen and the test could not find the My HOWDI `.zh-minibtn` Roles shortcut. The G06/G07 component fixture passes; the 1280px header/route handoff needs Antigravity's mounted-shell investigation. The observed failing capture is `evidence/w28-11-full-app/myhowdi-1280.png`.
5. All browser fixture runs are synthetic. No authenticated role application, server persistence, role authorization, or beta acceptance is claimed.

## Verification

- Pure role-status contract tests: **5/5 passed**.
- Mounted React G06/G07/G09 browser scenarios: **12/12 passed** with synthetic responses; public badge classification, active route selection, corrections/rejection routes, approved-but-unverified gating, suspended state, session switching, and no horizontal overflow were exercised.
- Existing My HOWDI session/privacy regression: **24/24 passed**, including its role-separation and Account A/B cases.
- Customer production build: **passed** (463 modules). Vite reports existing oversized chunks (>500 kB); no chunk splitting or unrelated build changes were made.
- Full application `howdi-myhowdi.browser.mjs`: **blocked/failed at 1280px** on the header-to-My-HOWDI return path described above; it is not counted as passing evidence.

## Screenshots and checksums

`evidence/w28-11/` contains Light/Dark captures of G06 and G07 at 390, 768, 1280, and 1440 CSS pixels, plus the result JSON. The mounted React fixture follows the existing Zen design tokens. Responses are synthetic and the gallery is not authenticated acceptance.

Run `sha256sum -c evidence/w28-11/SHA256SUMS` to verify the screenshots and test receipt.

## Antigravity integration

Apply this branch's component and helper changes individually to the canonical candidate. Keep the current shared navigation and header. Ensure the My HOWDI header action opens the actual G06 route at desktop widths, then run a real authenticated session test for G06/G07 and domain application continuation. Do not present application references, correction actions, or active workspaces that the corresponding API response and role-specific workflow do not support.
