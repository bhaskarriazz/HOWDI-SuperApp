# Q-004-F3 security verification report

## Candidate

- Branch: `codex/q004-f2-hpay-adapter-security`
- F2 source commit: `36f8cab9be6fb13bcb6af618e5aef40afb0894bb`
- F2 parent: `4079595b3a3be2abbfa211414aef11bae9db8628`
- Verification mode: offline source and inert stream fixtures only

## Source review

The F2 source diff is limited to `backend/server.js`,
`backend/tests/security-batch1.test.cjs` and the F2 contract report. The HPay
webhook and generic adapter responses no longer serialize exception messages or
driver details. Diagnostics are fixed categories only. Signature verification,
provider matching, transaction locking and provider-event idempotency SQL are
unchanged by the diff.

The route-specific limit is 256 KiB for:

- `/api/hpay/v164b/webhooks/:provider`
- `/api/payments/adapter/events`
- `/api/orders/payment-provider-event`

The existing parser destroys the request when the limit is exceeded, but it
appends the incoming chunk before checking its size. A single oversized chunk
can therefore be buffered in full before rejection; this is bounded by the
chunk size, not the configured limit. The source also contains no slow-stream
deadline, so a client that never emits `end` or `error` can remain pending.
These are remaining runtime hardening blockers, not silently accepted as fixed
by F2.

## Inert stream evidence

Using the extracted `getBodyRaw` function with synthetic EventEmitter requests:

| Fixture | Result |
|---|---|
| 65-byte body with 64-byte limit | Rejected `Request too large`; `destroy()` called |
| Malformed JSON | Rejected `Invalid JSON`; no response data exposed |
| Truncated stream/socket error | Rejected with the transport error; no response data exposed |
| Never-ending/slow stream | `Promise.race` remained `pending-after-50ms`; no timeout is present in source |

## Offline test evidence

- `node --test backend/tests/security-batch1.test.cjs`: 14/14 PASS
- `node --test backend/tests/security-sr01.test.cjs backend/tests/security-batch1.test.cjs backend/tests/shop-s1-catalogue.test.cjs`: 65/65 PASS
- `node --check backend/server.js`: PASS
- `node --check backend/tests/security-batch1.test.cjs`: PASS
- `git diff --check`: PASS

No PostgreSQL, backend server, authenticated HTTP, provider call or payment
operation was performed.

## Cashfree provenance

`backend/hpay-cashfree-v8.cjs` is absent from the F2 tree, all local worktrees,
local Git objects and the inspected remote branch-name inventory. No Cashfree
specific branch, commit or blob could be identified without fetching every
remote branch's tree. The generic adapter must not be described as
Cashfree-native verification. Provider-native signature, timestamp tolerance
and replay rules remain NOT VERIFIED.

## Release disposition

**F2 source: CONDITIONAL SOURCE PASS.** Error redaction and bounded-size routing
are covered offline. **Runtime: NOT RUN.** PostgreSQL, authenticated HTTP,
provider contract and slow-stream timeout acceptance remain blocked.
