# Q-012-E validation and review limits

3 November 2026 (Asia/Calcutta). Seven isolated public content screens implemented under the Founder directive; functional preview and handoff, not production integration acceptance.

| Check | Result |
| --- | --- |
| Isolated Vite production preview build | PASS, using the inspected manifest’s React/React DOM 19.2.8, Vite 8.2.2 and React plugin 6.1.0 in an external test prefix |
| Node content/validation tests | 10/10 PASS |
| Browser interaction groups | 14/14 PASS |
| Responsive/theme matrix | 7 screens × 390/768/1280/1440 × light/dark = 56 PASS |
| Automated accessibility | Zero reported axe WCAG 2 A/AA and 2.1 AA violations in the 56 component audits |
| Horizontal overflow | No document/content horizontal overflow at the four required widths |
| Runtime errors / external requests | 0 / 0 during the browser run |
| Guest access | All seven routes rendered in a fresh browser context with no login or user fixtures |
| Screenshots | 63 PNGs: 56 screen/theme/width captures + 3 loading/empty/error fixtures + 4 interaction-state captures; filenames and hashes in evidence/SHA256SUMS |
| Manual visual samples inspected | Help Center mobile dark + desktop light, Contact mobile dark, FAQ tablet light and Privacy desktop dark |

The browser interaction groups cover Help search and filters, FAQ expansion/deep links/related articles and page-local feedback, Back navigation, deterministic assistant source links and unmatched questions, private-code refusal, conversation clearing/reload, contact invalid and valid local checks, field-focus error links, disabled sending, private-message validation, no-vacancies Careers, draft policy anchors, offline guidance and connection retry, knowledge loading/empty/error/retry, and keyboard skip-to-content.

Evidence JSON contains the exact interaction group names and each accessibility matrix result. Automated accessibility checks do not establish complete accessibility conformance; assistive-technology user testing, full keyboard traversal and host-shell audits remain acceptance work. Screenshot checks assert horizontal bounds and include the complete visual captures; they do not prove pixel parity against a separate approved proof for these new pages.

Visual inspection found the shared notice icon could shrink alongside long text; the public module now preserves its existing icon width without changing the shared kit. Capture preparation clears incidental focus and scroll before full-page images. Both changes were followed by the matrix run. No fixture was presented as a production API response.

The default knowledge base is bundled. Offline testing proves usability of already-loaded content; cold offline loading is not claimed. Retry is local guidance/connection rechecking, not a support submission retry. The error fixture intentionally remains failed after Retry so the UI cannot falsely report recovery.

## Still awaiting acceptance

- Founder visual/editorial review of these seven new pages and the curated FAQ wording.
- Claude Main integration into the real approved shell, guest routing, fragment/Back behavior and host accessibility checks. Only standalone component proof is supplied here.
- Codex Main’s secure Contact Us API contract, operational destination and approved form privacy notice (issue #73). No contact requests are sent.
- Founder/legal approval of the privacy draft: legal entity, applicable requirements, data inventory, providers, retention, deletion/rights process, children’s safeguards, contacts, version/effective date and publication authorization.
- Verified vacancies and recruitment process before Careers may advertise positions.
- Separate approval before any genuine AI integration. Spark remains untouched and mock-only.

Q-007 merge HOLD remains. No deployment, paid AI calls, hosting purchase, support email, fabricated contact submission, migration or public legal-policy publication occurred. The full product application build/API/persistence were not tested in this partial source checkout; the isolated preview build and component tests are the verified scope.

Final assistant refinement: the selected FAQ answer is displayed verbatim with source links. Node tests and the preview build passed after this change; two additional light/dark populated-assistant axe checks reported zero violations. Four supplemental captures document the answer, contact errors and offline FAQ. See supplemental-results.json.
