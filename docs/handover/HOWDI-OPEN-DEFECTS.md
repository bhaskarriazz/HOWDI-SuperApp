# HOWDI open defects (24 Oct 2026)

## Resolved locally (not released)
- B1-01: returning user lands on the last Zen screen (Security & recovery) after re-login. Fixed at `824764f` (areas "howdihome" to "home" at three reset sites). Verified; see `docs/acceptance/B1-01-defect-record.md`. Locally fixed; release closure PENDING founder review (not closed).

## Open
- Legacy migration requirements (not to be retired): referrals, membership, messages, offers, gifts, feedback have no Zen V2 route.
- Legacy keys without a Zen destination: `connect`, `communities`, `subscriptions`, `requests`, `classic` (My HOWDI keys fall back to Overview). Not runtime-checked.
- Cream palette: applies only to `<html>`; `<body>` and app root render blue-white. Needs a decision on whether the cream palette is intended for the shell.
- Register: IMPLEMENTED-UNVERIFIED 149 rows and PARTIAL 47 rows lack runtime evidence in the register; 125 register rows list no source file; 12 list a missing source file.
- Register rows labelled "approved by global authorisation" (406) are not visual approvals; the register should be relabelled.
- Known failing suites from the register (not part of B1-01): shop-s2-pg, shop-s3-closure-pg, learn-passport-pg, admin-moderation-pg, old howdi-auth.browser.
- Tracker link and ID conflicts: 20 HIGH ID matches with conflicting titles (e.g. SV-01 "Secure in-app browser" vs SV01 "SmartView home").
- Scheduled placeholder task `trig_018McvMWjqAznUZdmvvUGypE` still exists; deletion was denied and must be done by the founder.
