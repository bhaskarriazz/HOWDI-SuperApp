# HOWDI 10X API and security blockers

Antigravity's React checkpoint is e578440254cffb0eb03c04d752b1d3310957f179. Codex Main's divergent backend reconciliation at 91a04c6f92fca07f39628238e2bc63abed918f15 is the security reference. Antigravity's serving tree still needs reconciliation against it.

| Area | Dependency and next acceptance |
| --- | --- |
| Connect extended Social History | Keep the hard 503. Require authorized account-scope and current visibility, blocks, deletion, event timestamps and typed public routes. Existing Posts/Saves remain their previously bounded slice. |
| Connect Date Search and scheduled visibility | Preserve published-only Home and search behavior from Codex Main. Verify current audience/block/delete checks and two native accounts through cursor pages in approved disposable runtime. |
| Connect Scheduled Publishing | Worker and managed writes gated. Require atomic cancel/reschedule and exactly-once release, current permissions at due time and Story expiry from a confirmed publish. |
| Celebrate Today | Owner service remains held at 503. Leave readiness flags false until storage, versioned owner access and sharing policy are accepted. Wishes and reminders also require dispatch, quiet hours and recipient permissions. |
| Community Events | Contract-only at a4429b62. Require authenticated list/detail and RSVP lifecycle with membership, moderation, attendee consent and server expiry before any RSVP UI. |
| Vibe and calls | Real authenticated byte-range playback with permission/session revocation and provider-backed voice/video calling remain runtime gates. This batch used no private media. |
| Shop, Spark and Work money operations | Preserve MONEY_DISABLED. Payment activation, refunds, paid Boost and payouts stay under their existing authority and provider gates. No prices, benefits or outcomes were invented. |
| Move and Learn | Verify real availability, booking/tracking and authenticated learner/teacher/School role flows in an approved environment. Manual device features retain their existing scope. School PR #137 remains draft. |
