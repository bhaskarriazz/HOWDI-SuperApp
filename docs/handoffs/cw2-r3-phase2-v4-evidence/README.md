# R3 Phase 2 V4 — corrected full-page review evidence

**Status:** The previous centered-popup submission was rejected. The corrected full-page Customer React implementation is **awaiting Founder review**, not accepted.

All captures and recordings use the same synthetic Account A (`Sam Rivera`, `@sample.a`) through the three journey states. The browser intercepts API responses; this is not authenticated backend acceptance.

- [Open the visual gallery](./review-gallery.html)
- [Corrected browser JSON](./corrected/browser-results.json)
- [Phase 1 privacy regression JSON](./phase1-regression-results.json)
- [SHA-256 for all corrected captures and videos](./corrected-checksums.sha256)

## Rejected popup vs full-page correction

| Previous rejected centered popup | Corrected full-page page with actual shared shell |
| --- | --- |
| [390px dark](./after/dark-390-select.png) | [390px dark](./corrected/dark-390-step-01-role-selected.png) |
| [1440px dark](./after/dark-1440-select.png) | [1440px dark](./corrected/dark-1440-step-01-role-selected.png) |

## Same-account journey screenshots

Each current screen capture is from the mounted Customer React application. The `approved-shell` image is captured after fixture Account A is signed in and before entering onboarding; the following three page states keep the same name, handle, avatar and theme. The selected Teacher/Student screen uses the existing secondary choice. Teacher details are entered before the API request.

| Viewport | Theme | Shell/header/dock | Role selected | Teacher details | Workspace after matching persona response | Continuous video |
| --- | --- | --- | --- | --- | --- | --- |
| 390×844 | Dark | [Shell](./corrected/dark-390-approved-shell.png) | [Step 1](./corrected/dark-390-step-01-role-selected.png) | [Step 2](./corrected/dark-390-step-02-teacher-details.png) | [Step 3](./corrected/dark-390-step-03-ready.png) | [Video](./corrected/walkthroughs/dark-390-same-account-onboarding.webm) |
| 390×844 | Light | [Shell](./corrected/light-390-approved-shell.png) | [Step 1](./corrected/light-390-step-01-role-selected.png) | [Step 2](./corrected/light-390-step-02-teacher-details.png) | [Step 3](./corrected/light-390-step-03-ready.png) | [Video](./corrected/walkthroughs/light-390-same-account-onboarding.webm) |
| 768×1024 | Dark | [Shell](./corrected/dark-768-approved-shell.png) | [Step 1](./corrected/dark-768-step-01-role-selected.png) | [Step 2](./corrected/dark-768-step-02-teacher-details.png) | [Step 3](./corrected/dark-768-step-03-ready.png) | [Video](./corrected/walkthroughs/dark-768-same-account-onboarding.webm) |
| 768×1024 | Light | [Shell](./corrected/light-768-approved-shell.png) | [Step 1](./corrected/light-768-step-01-role-selected.png) | [Step 2](./corrected/light-768-step-02-teacher-details.png) | [Step 3](./corrected/light-768-step-03-ready.png) | [Video](./corrected/walkthroughs/light-768-same-account-onboarding.webm) |
| 1280×800 | Dark | [Shell](./corrected/dark-1280-approved-shell.png) | [Step 1](./corrected/dark-1280-step-01-role-selected.png) | [Step 2](./corrected/dark-1280-step-02-teacher-details.png) | [Step 3](./corrected/dark-1280-step-03-ready.png) | [Video](./corrected/walkthroughs/dark-1280-same-account-onboarding.webm) |
| 1280×800 | Light | [Shell](./corrected/light-1280-approved-shell.png) | [Step 1](./corrected/light-1280-step-01-role-selected.png) | [Step 2](./corrected/light-1280-step-02-teacher-details.png) | [Step 3](./corrected/light-1280-step-03-ready.png) | [Video](./corrected/walkthroughs/light-1280-same-account-onboarding.webm) |
| 1440×900 | Dark | [Shell](./corrected/dark-1440-approved-shell.png) | [Step 1](./corrected/dark-1440-step-01-role-selected.png) | [Step 2](./corrected/dark-1440-step-02-teacher-details.png) | [Step 3](./corrected/dark-1440-step-03-ready.png) | [Video](./corrected/walkthroughs/dark-1440-same-account-onboarding.webm) |
| 1440×900 | Light | [Shell](./corrected/light-1440-approved-shell.png) | [Step 1](./corrected/light-1440-step-01-role-selected.png) | [Step 2](./corrected/light-1440-step-02-teacher-details.png) | [Step 3](./corrected/light-1440-step-03-ready.png) | [Video](./corrected/walkthroughs/light-1440-same-account-onboarding.webm) |

At 390px the role-details view is scrolled so every filled field and Continue action are visible above the dock. The dock remains fixed and its hit targets are not overlapped by the action button.

## Approved component comparisons

The first image in each row is the actual shell with authenticated fixture Account A, then the corrected onboarding page shows that same header, six-item nav and identity treatment in context. The crop is taken directly from the shared Identity Card component rendered on the page.

| Viewport/theme | Actual shell | Role page | Reused Identity Card crop |
| --- | --- | --- | --- |
| 390 dark | [Header and dock](./corrected/dark-390-approved-shell.png) | [Page](./corrected/dark-390-step-01-role-selected.png) | [Identity](./corrected/dark-390-approved-identity-card.png) |
| 768 light | [Header and dock](./corrected/light-768-approved-shell.png) | [Page](./corrected/light-768-step-01-role-selected.png) | [Identity](./corrected/light-768-approved-identity-card.png) |
| 1280 dark | [Header and rail](./corrected/dark-1280-approved-shell.png) | [Page](./corrected/dark-1280-step-01-role-selected.png) | [Identity](./corrected/dark-1280-approved-identity-card.png) |
| 1440 light | [Header and rail](./corrected/light-1440-approved-shell.png) | [Page](./corrected/light-1440-step-01-role-selected.png) | [Identity](./corrected/light-1440-approved-identity-card.png) |

The mounted dock is the actual six-button `FounderPillarDock` component. Browser assertions check order `Connect · Shop · Spark · Move · Work · Learn`, six source icons, a single active state at most, and the existing Home logo link. On desktop the existing sidebar is used.

## Regression results

The privacy suite passes 9 checks at each of 390×844, 768×1024, 1280×800 and 1440×900: **36/36**. The checks cover encrypted same-session restore, role/subrole clearing, A/B isolation, logout, stale response cancellation, accessible labels and keyboard radios, Kisan's language/location path, and Organisation's existing registration path.

The V4 visual runner passes **8/8** width/theme cases and the mismatched-persona guard. It confirms no horizontal overflow or role-tile overlap, accessible named navigation, no dialog/scrim or blurred workspace behind onboarding, one Identity Card, actual six-pillar navigation, conditional details for all six roles, and mobile action clearance above the dock.

All browser API results are synthetic/intercepted. The screenshots and videos prove local mounted React behavior, not live authentication or backend persistence. Final Founder visual acceptance is pending.
