# Q-012E — R1/R2 targeted correction

3 November 2026 (Asia/Calcutta). Authority: Founder directive “TARGETED CORRECTION APPROVED — FINAL VISUAL ACCEPTANCE PENDING”. Base: fc415e20c95841b8eb8902ce66352d6de02943d4. Branch: cw2/q012e-help-trust-20261103.

## R1 — Contact control boundaries

Only the four Contact fields (category select, name input, reply-email input, inquiry textarea) receive stronger default boundaries. The selector requires `.qe-public[data-screen="EXT-0121"] .qe-field`. It reuses the existing `--z-muted` token: #5A6784 light / #93A3C8 dark. An equally scoped invalid-field rule preserves the existing `--z-rtext` error colors. Border width, radii, layout, labels, control structure, focus outline and shared tokens are unchanged. Checkbox behavior is unchanged.

| State | Before colors: border / adjacent surface | Before ratio | After colors: border / adjacent surface | After ratio |
| --- | --- | --- | --- | --- |
| Default light | #D3DDEF / #FFFFFF | 1.37:1 | #5A6784 / #FFFFFF | 5.66:1 |
| Default dark | #2D4070 / #121D3D | 1.64:1 | #93A3C8 / #121D3D | 6.55:1 |
| Error light | #C62828 / #FFFFFF | 5.62:1 | unchanged | 5.62:1 |
| Error dark | #FF9A9A / #121D3D | 8.15:1 | unchanged | 8.15:1 |
| Focus light | #1A55E8 / #FFFFFF | 5.99:1 | unchanged | 5.99:1 |
| Focus dark | #8FB0FF / #121D3D | 7.74:1 | unchanged | 7.74:1 |

Ratios are rounded for reporting; tests assert unrounded ratios >=3. Before ratios are calculated from the preserved base styles/tokens. After ratios are calculated from browser-computed styles against both inner fill and outer card surface for all four fields, every requested width and both themes. Focus is checked after keyboard Tab, with the existing solid 3px outline and 3px offset.

## R2 — FAQ loading capture

Production PublicInformation.jsx and its loading logic are unchanged. The local review harness’s existing `fixture=loading` now uses a manually released Promise instead of a 1.2-second timer. Its release hook exists only in q012e-preview/main.jsx. Both browser.mjs and the targeted runner assert the loading indicator is visible and article rows are absent before capturing; they assert loading remains visible after capture, release the fixture, then verify loaded guidance. The general runner retains all prior interaction and matrix checks.

Corrected screenshot: `r1-evidence/screenshots/state-loading-390-light.png`. It supersedes the visual loading claim for the original file of the same basename. The original image and its hash are preserved as historical evidence, not relabelled as successful loading proof.

## Targeted validation

- Isolated Vite preview production build: PASS.
- Existing knowledge/validation unit suite: 10/10 PASS.
- Contact: 390 / 768 / 1280 / 1440, light/dark, default and invalid states: 16 captures and axe audits, zero reported violations.
- All four fields have >=3:1 inner/outer boundary contrast in each state and width/theme combination.
- Eight keyboard focus checks passed; error-summary focus, error-link focus and local validation remain functional.
- Valid inquiry still yields only local-check confirmation. Send remains disabled. No support request or provider call was attempted.
- FAQ loading presence during capture, release to 18 questions, empty state, error state and Retry: PASS.
- No horizontal overflow or browser runtime errors; no external requests or non-GET requests in the targeted run.
- Four representative corrected captures manually inspected: Contact mobile light/dark, Contact invalid tablet dark, FAQ loading mobile light. No new clipping, overlap or typography regression observed in these samples.
- Original 63 screenshot hashes rechecked unchanged. No full matrix recapture was performed.

Run `apps/customer/tests/q012e/r1.mjs` with the same external Playwright/axe/Chromium module environment variables documented in INTEGRATION.md. It writes only to `docs/q012e/r1-evidence` by default. The new gallery/evidence archive contains 17 targeted captures, results.json and SHA256SUMS. Original 56-screen matrix results remain historical evidence; this patch’s verification is the targeted scope above.

## Exact changed-file boundary

1. apps/customer/src/v8/zen/public/public-information.css — Contact-only border correction.
2. apps/customer/q012e-preview/main.jsx — controlled test-only loading fixture.
3. apps/customer/tests/q012e/browser.mjs — capture loading before releasing it, preserving existing coverage.
4. apps/customer/tests/q012e/r1.mjs — new targeted contrast/focus/state regression runner.
5. docs/q012e/R1-R2-REVIEW.md — this report.
6. docs/q012e/r1-evidence/results.json — computed measurements and test outcomes.
7. docs/q012e/r1-evidence/SHA256SUMS — hashes for the 17 corrected captures supplied separately.

No App.jsx, ZenHost, ZenKit, global tokens, navigation, other agents’ source, backend, schema, package manifest or lockfile changed. All seven screens and their structure remain preserved. The Help Assistant remains deterministic; Careers remains no-verified-openings; Contact submission remains disabled pending Issue #73; PrivacyPolicyDraft remains unpublished.

## Remaining acceptance gates

R1/R2 are ready for Founder visual review, not final acceptance. No additional Atlas discrepancy was identified in the targeted samples. Exact approved Atlas composition parity, real-shell six-pillar dock inheritance and complete integrated keyboard traversal remain outside this isolated proof. Founder visual/editorial approval, backend contract #73 and privacy/legal approval remain pending. Q-007 HOLD: no merge, integration, publication, deployment or hosting action.
