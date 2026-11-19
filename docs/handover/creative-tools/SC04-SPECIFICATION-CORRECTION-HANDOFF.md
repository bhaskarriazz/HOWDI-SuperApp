# SC04 specification-correction handoff

**For:** Gemini Antigravity, specification owner.

**Source:** [HOWDI Creative Tools Founder Spec, commit `4ebcb59c46c08f72644c8609c84a94615ca3e432`](https://github.com/bhaskarriazz/HOWDI-SuperApp/blob/4ebcb59c46c08f72644c8609c84a94615ca3e432/docs/handover/creative-tools/HOWDI-CREATIVE-TOOLS-FOUNDER-SPEC.md).

**Purpose:** Request correction of the specification; this handoff does not itself edit the specification or update the tracker.

## Corrections

1. **Visual approval:** [Section 6.1, lines 162–167](https://github.com/bhaskarriazz/HOWDI-SuperApp/blob/4ebcb59c46c08f72644c8609c84a94615ca3e432/docs/handover/creative-tools/HOWDI-CREATIVE-TOOLS-FOUNDER-SPEC.md#L162-L167) incorrectly calls SC04 an approved school screen and proposes a new composer there. Per the founder-provided **Visual Approval Ledger Row 32**, SC04 is **FOUNDER VISUAL APPROVAL PENDING**. Per **Visual Approval Ledger Row 34**, existing **CA04–CA09/CAD1 are FOUNDER APPROVED (proof)**. CA04's existing “Send notice” entry point is approved; the new SC04 composer is not. Approval of the entry point does not approve the composer. The authoritative tracker rows have not been independently inspected or updated for this handoff; [school PRD lines 142–150](https://github.com/bhaskarriazz/HOWDI-SuperApp/blob/aa2d5cbe3859aa23202138f4983971a8739e3ada/docs/school/SCHOOL-OS-PRD.md#L142-L150) and [launch readiness line 73](https://github.com/bhaskarriazz/HOWDI-SuperApp/blob/aa2d5cbe3859aa23202138f4983971a8739e3ada/docs/school/LAUNCH-READINESS.md#L70-L73) independently corroborate the distinction.

2. **Persistence contract:** [Section 6.3, lines 179–211](https://github.com/bhaskarriazz/HOWDI-SuperApp/blob/4ebcb59c46c08f72644c8609c84a94615ca3e432/docs/handover/creative-tools/HOWDI-CREATIVE-TOOLS-FOUNDER-SPEC.md#L179-L211) proposes passing `mediaData` and `circularMeta` to the existing endpoint without backend changes. It does not explicitly say these fields are persisted, but that contract must not be interpreted as providing persistence. At baseline `aa2d5cbe3859aa23202138f4983971a8739e3ada`, the [notice route](https://github.com/bhaskarriazz/HOWDI-SuperApp/blob/aa2d5cbe3859aa23202138f4983971a8739e3ada/backend/school/school-routes-v8.cjs#L98) calls [`createNotice`](https://github.com/bhaskarriazz/HOWDI-SuperApp/blob/aa2d5cbe3859aa23202138f4983971a8739e3ada/backend/school/school-academics.cjs#L118-L150), which does not read or insert either field; listing notices does not return them. Existing plain-text notice draft/publish behavior is separate from circular media storage. Do not describe circular persistence, publishing, or tenant-authorized media storage as implemented without an independently verified end-to-end contract.

## Delivered scope and handoff status

[Draft PR #85](https://github.com/bhaskarriazz/HOWDI-SuperApp/pull/85), head `a08e8551cd35e035fcc719d5e1caa3ffa6b5ba3a`, is open and unmerged. It delivers only the isolated `apps/customer/src/v8/zen/learn/circularNoticeCore.js` headless core and `apps/customer/tests/circular-notice-studio.test.mjs`; it is not a mounted or visually approved composer, nor an integrated or persisted workflow. Reconcile the specification and obtain the required visual approval before treating the proposed UI as approved.

Publication of this handoff on GitHub is not direct delivery to, or acknowledgement by, a Gemini Antigravity session. No such acknowledgement has been verified.
