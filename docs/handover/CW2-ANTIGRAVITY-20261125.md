# CW2 handoff to Antigravity — November 25

## Verified source

| Scope | Private branch | Full SHA |
| --- | --- | --- |
| Walking | cw2/eng-health-01-20261125 | cd2a99a4f796782d24ee0969db137e1e6960696d |
| Walking evidence | cw2/eng-health-01-evidence-20261125 | 0e86c48f9f524ded6d1a3eb55cc1c9e656242e70 |
| Scheduled Publishing | cw2/eng-sched-01-20261125 | 909a5cff6a78486a3404d3762a362cf638e41276 |
| Learn Course Practice | cw2/learn-quiz-step-20261125 | 18b6192040787fe01dde6d0dc95c342128005302 |

The Scheduling and Learn branches are siblings of the same Walking base. For scoped integration take their individual changes, rather than replacing the integration baseline. School PR #137 remains draft at 1928e25b7122743e7d755014d190652527f078c5.

## Scheduling

- In the existing Connect composer use PublishingFields with mode, localTime, onModeChange, onTimeChange and disabled. Prepare each POST with preparePublishingRequest(payload, mode, localTime, operationKey). Keep the returned request on uncertain transport failure so the body and idempotency key stay stable. Use the existing authenticated connectApi transport.
- Mount ManagedPostActions in the existing owner Post Manager entry with post, api, isCurrentSession and onChanged. Key by session epoch and post. Refresh the owner list on confirmed mutation.
- Delete post and Delete draft are destructive and require explicit confirmation. The endpoint can delete even after a post becomes visible. Keep this operation separate from scheduling. Cancel Schedule and Reschedule require a new atomic scheduler-aware owner API and must remain unavailable.
- The verified source persists scheduled_for. Exactly-once automatic publication, due-time authorization, and scheduled Story expiry still depend on the verified backend worker and Story contract.
- Receipt: 4/4 Node tests passed in scheduled-publishing.test.mjs. Chromium fixture verified date input, past-date rejection and draft mode. Live backend and mounted-app acceptance are pending.

## Learn quiz

- Apply the CourseTools.jsx change within the existing LNX01 route. LNX01 continues to receive back, ctx and params.code. It uses ctx.user for signed-in display, ctx.api for the existing course quiz GET and authenticated attempt POST, and the existing response review.
- Receipt: Chromium fixture verified question-by-question steps, retention going forward and back, one answers POST, and the server-shaped review. Customer build passed with the existing bundle size advisory. No real authenticated attempt was performed as part of this fixture check.

## Walking

Mount the Move child with accountKey, sessionEpoch and isCurrentSession as documented in ENG-HEALTH-01-CW2-20261125.md. Its evidence is from a local component fixture. Chromium exercised Web Locks at the target widths. Native Safari runtime acceptance remains pending. The device-only log reads as read-only where Web Locks are unavailable.
