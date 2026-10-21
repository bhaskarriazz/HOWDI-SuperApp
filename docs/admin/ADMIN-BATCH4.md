# Admin Batch 4 — `apps/admin` wired to real, permissioned operations (local, unpushed)

Source: the preserved AD00–AD06 frontend (recovery branch `recovery/admin-ad00-ad06-20261021`, 17 source files; 110 screenshots left out). Fixture layer, fixture sign-in, "view as role" and all synthetic data **removed**. Layout/CSS of the approved boards kept; AJ stepper added per the AJ proofs.

| Screen | Data | Permission (platform scope) | States shown |
|---|---|---|---|
| Sign-in | real staff login → MFA verify / recovery code / first-time enrolment (+ recovery codes shown once) / invite activation | — | wrong details, unreachable, expired session |
| Overview (AD00) | 3 live counts (role apps, campaigns, disputes); others "No Admin service yet" | per card | no access, unavailable, money disabled |
| Campaigns (AD02) | `GET /api/v1/vibes/admin/commerce/campaign-dashboard` (read-only) | `vibes.admin.read` | denied / unavailable / empty |
| Disputes AD04 + AJ01–AJ07 | `GET /api/shop/v162d/admin/queues` (real dispute rows) | `finance.read` | denied / unavailable / money-disabled / empty |
| Role verification (AD05) | `/api/admin/v8/roles/applications` list + decide (approve / reject / ask for info) | `roles.review` | all |
| Boost (AD01), Subscriptions (AD03), SmartView (AD06) | **no Admin API exists** → "Not connected" state, no sample data | — | not connected |

AJ04 (decision) is rendered but **disabled**: outcome options inactive, "Submit for approval" disabled, no amounts — money movement is off and no disputes decision API exists. AJ05/AJ06 show "No decision has been submitted". AJ07 shows only real case events. Nothing financial is simulated.

Backend changes in this batch: `/api/admin/v8/roles/*` is now routed (previously unrouted) **only while the V8 preview is on**, otherwise 404 as before, and only after the central guard (session + `roles.review`); `req.howdiAdminSession` is now set for v8 admin handlers so decisions are attributed to the individual (`staff:<STF>#<sid>`) instead of `admin-token` (Rides still refuses shared sessions).

Test: `backend/tests/admin-ui-pg/run.cjs` — real server + disposable DB + Chromium at 1280 and 390 (60 checks): activation → MFA enrolment → recovery codes through the UI, live data, individual attribution of a role decision, org-scoped staff denied, revoked session returns to sign-in, unreachable/money-disabled states, sign-out revokes server-side, no overflow, no page errors.

Not done / needs founder: Admin hosting path (no deployment), Boost/Subscriptions/SmartView backends, disputes decision API (money), organisation-scoped screens for org-scoped roles (they see Access denied on platform screens by design).
