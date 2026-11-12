# Shop / Learn acceptance matrix

`TESTED` here distinguishes new focused author verification from preserved PR81 evidence. `INTEGRATION PENDING` includes protected patch application and Main's canonical runtime/hosted acceptance. No row means hosted or deployed.

| Feature | Source / functionality | Evidence | Status / dependency |
|---|---|---|---|
| Shop discovery/search | Existing SH01/02 catalogue; legacy q placeholder correction supplied | PR81 catalogue 110; new real HTTP search cases in 24/24 | IMPLEMENTED, TESTED; legacy server patch INTEGRATION PENDING |
| Categories/filtering | Existing catalogue filters + combined legacy q/category/stock | PR81; new combined query | IMPLEMENTED, TESTED |
| Product details/variants | Existing SH03 selectors; variant inventory preserved on ordinary seller edits, including omitted Studio settings | PR81; new Vendor 20/20 | IMPLEMENTED, TESTED; transaction patch INTEGRATION PENDING |
| Wishlist | Existing authenticated SH13 PUT/DELETE + persistence | PR81 source/evidence preserved | IMPLEMENTED, previously TESTED |
| Bag/quantities | Existing owner-scoped local device storage; authoritative cart validation | PR81; no rebuild, no cross-device cart-sync claim | IMPLEMENTED, previously TESTED |
| Address selection | Existing authenticated address list + selection in checkout | PR81; new mounted checkout display | IMPLEMENTED, TESTED |
| Delivery setup | New BZ14 authenticated preferences, readback, no dispatch | New API + four-width mounted checks | IMPLEMENTED, TESTED |
| Checkout preview | Same disclosed totals as bag, no order/payment | Four-width mounted checks; financial gate API assertion | IMPLEMENTED, TESTED; live checkout BLOCKED by financial controls |
| Order history/status | Existing authenticated SH06 and tracking | PR81 existing API coverage, preserved fulfilment source | IMPLEMENTED, previously TESTED; new live orders BLOCKED |
| Ratings/verified reviews | Existing delivered-purchase SH08, public approved reviews, pending approval | PR81 review PG/HTTP and browser evidence preserved | IMPLEMENTED, previously TESTED; Main review ledger provisioning required |
| Product/course reporting | Existing ContentReport → real trust-moderation API | PR81 14 API + mounted reporting evidence | IMPLEMENTED, previously TESTED |
| Review moderation | New Admin UI + actual review decision service, global shop.moderate | New mounted actual Admin; existing real RBAC review evidence | IMPLEMENTED, TESTED; shared Admin patch INTEGRATION PENDING |
| Vendor onboarding | Existing BZ01 actual application save/submit, restored pickup | New four-width draft restoration; PR81 existing API | IMPLEMENTED, TESTED; staff verification operational |
| Seller profile/store | Existing storefront; new BZ13 profile edit/readback, verification status | New real API A/B persistence + mounted four widths | IMPLEMENTED, TESTED |
| Product creation/edit/media | Existing BZ04 plus real media upload, strict inventory form | New media/create/readback API + mounted four widths | IMPLEMENTED, TESTED |
| Inventory/variant mutation | Input validation; omitted matrix preserved, explicit [] clears; transaction rollback | New real PG 20/20 | IMPLEMENTED as exact patch, TESTED; INTEGRATION PENDING |
| Vendor order processing | Existing BZ05 PACKED action; server's atomic transition/evidence enforcement unchanged | PR81; protected fulfilment source not edited | IMPLEMENTED, prior evidence preserved |
| Shipment evidence/webhooks | Existing Main-owned routes and idempotency | Source unchanged; no artificial courier or replay acceptance | INTEGRATION/operational acceptance PENDING |
| Returns/cancellations/refunds | Existing gated preview and backend policy retained | Financial gate remains closed in new API checks | BLOCKED by existing financial/provider policy; no fabricated success |
| Vendor dashboard | Existing BZ02/BZD1 actual orders/products and honest payout placeholders | PR81; new setup links | IMPLEMENTED; payout/provider activation BLOCKED |
| Shop staff/customer/vendor isolation | Real session-derived actors and global MFA staff review gates | New A/B profile/preferences/variants checks; Admin retained callback zero POST | TESTED locally; hosted/RLS acceptance PENDING |
| Student dashboard | Existing L01/L07 actual enrolments/progress | PR81 student 66 | IMPLEMENTED, previously TESTED |
| Course discovery/enrolment | Existing published course detail/free enrolment; paid preview held | PR81 student coverage | IMPLEMENTED, previously TESTED; payments BLOCKED |
| Lessons/quizzes/assessment | Existing lesson completion, practice tools, server-marked quiz | PR81 authoring 87 and student coverage | IMPLEMENTED, previously TESTED |
| Progress/results | Existing persisted progress/attempt readback | PR81 API evidence preserved | IMPLEMENTED, previously TESTED |
| Skill Passport | Existing owner-only evidence, no public certificate sharing | PR81 practice 35/atomic 13 | IMPLEMENTED, previously TESTED |
| Practice approval/audit | Existing atomic approval + revocation correction retained | PR81 failure/recovery proof retained; no unchanged rerun | IMPLEMENTED, previously TESTED |
| Teacher onboarding | Existing Work TA01 entry reused; new Teacher-only atomic submit/role/event and locked state | New audit failure reproduction; 25/25 final actual API | IMPLEMENTED, TESTED |
| Teacher verification | Existing real global roles.review route + legacy profile bridge; no new self-approval | New MFA/org/no-grant/customer denial and staff approval | IMPLEMENTED, TESTED locally; staff provisioning operational |
| Course authoring/publication | Existing LNT/TCH tools and API, approved Teacher role enforced | New create after staff approval; PR81 authoring evidence | IMPLEMENTED, TESTED; paid courses/payouts BLOCKED |
| Teacher/student association | Existing teacher-owned courses, entitlements, batches and learner work | PR81 authoring/practice evidence | IMPLEMENTED, previously TESTED |
| Assignments/feedback | Existing teacher work review/doubt replies and learner practice | PR81 scoped actual UI/API evidence | IMPLEMENTED, previously TESTED |
| Teacher dashboard | Existing TeacherWorkspace + real inbox adapter reused | PR81 Learn 25 mounted cases | IMPLEMENTED, previously TESTED |
| Privileged Teacher approval UI | Existing RoleVerification reused with new session-scoped transport | Four-width actual Admin mounting, stale 0 POST/current 1 | IMPLEMENTED as exact patch, TESTED; INTEGRATION PENDING |
| School/College/Institute | Main baseline already includes Gemini's routes, School account boundary fixes and College screens | Source ancestry / no Education files changed in this delta | IMPLEMENTED by Gemini; combined runtime acceptance PENDING, no duplicate module |
| Loading/empty/error/retry | Existing catalogue/course states; new upload outage/retry, moderation 409, setup/API failure | New mounted results; existing PR81 evidence retained | TESTED for changed paths; not a broad six-pillar acceptance claim |

## Unclosed external gates

- Codex Main applies the three exact protected patches and reviews their compatibility with its then-current source. No concurrent write to protected files occurred here.
- Main provisions/reconciles the existing Shop review ledger/grants via its approved canonical process; this delta assigns no migration number and never executes 0036.
- Runtime staff MFA/roles and private hosting stay with Main. No production or private-beta hosted run occurred here.
- KYC document safety, refund/cancellation money flows, payment-provider activation, real shipment bookings, payouts and approved live/paid learning are not enabled. Founder visual/integration acceptance is not implied.
- Existing Q-004 NO-GO, Q-005 HOLD, Q-007 HOLD, M0.1-C BLOCKED and MONEY_DISABLED=true remain. This is an implementation handoff, not complete operational acceptance.
