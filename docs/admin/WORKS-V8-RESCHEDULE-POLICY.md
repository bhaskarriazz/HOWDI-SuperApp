# Works v8 reschedule — provisional policy (sandbox only)

Status: **provisional, pending final founder approval before normal-mode activation.** Works v8 itself runs only in preview/sandbox mode.

| Rule | Default | Environment override |
|---|---|---|
| Closest a booking may be to its start time and still be moved (also lapses a waiting request) | 2 hours | `HOWDI_WORKS_RESCHEDULE_CUTOFF_HOURS` (0–72) |
| A request not answered by the worker lapses after | 24 hours | `HOWDI_WORKS_RESCHEDULE_EXPIRY_HOURS` (1–168) |
| Requests allowed per booking (withdrawn ones count) | 3 | `HOWDI_WORKS_RESCHEDULE_MAX_REQUESTS` (1–10) |

Fixed behaviour (not policy): the booking keeps its original time until the worker accepts; one pending request per booking; clash re-check at acceptance; permanent request history; no payment, refund or payout step.

Still pending: worker accept/decline interface, R09 "Reschedule instead" entry point, normal-mode activation.
