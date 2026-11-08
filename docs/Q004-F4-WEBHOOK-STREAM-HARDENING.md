# Q-004-F4 webhook stream hardening

## Provenance

- F2 source: `36f8cab9be6fb13bcb6af618e5aef40afb0894bb`
- F3 evidence HEAD: `3683da011782a81f1475ec86ccd956940a69566d`
- F3 intervening commits: `1a36652002a6ce7885ab3d8f9d64f65b238921ac`,
  `b76ebc5967f0d110577a857a07ac58e9914b64ba`,
  `55eb00f39de7ffb9811fe130c61e1a69f1f8a316`,
  `3683da011782a81f1475ec86ccd956940a69566d`
- F3 intervening changes were documentation-only (`docs/Q004-F3-SECURITY-VERIFICATION.md`).
  No payment, authorization or integration source changed between F2 and F3.

## F4 implementation

`backend/server.js` now:

1. Checks `bodyBytes + incomingChunk.length` before appending a chunk.
2. Destroys and rejects oversized streams with `REQUEST_TOO_LARGE`.
3. Applies a route-specific, clamped body-read deadline (default 10 seconds,
   minimum 1 second, maximum 30 seconds) to HPay and generic payment webhook
   routes.
4. Cleans timers and stream listeners on success, malformed JSON, transport
   error, abort, timeout and size rejection.
5. Maps oversized requests to HTTP 413, body timeouts to HTTP 408 and malformed
   or truncated requests to HTTP 400.
6. Ignores duplicate completion signals after settlement.

The default 12 MiB body behavior remains for non-payment routes. Signature,
transaction and event-idempotency code was not changed.

## Tests

- `node --test backend/tests/q004-f4-webhook-stream.test.cjs`: 7/7 PASS
- Combined F4, security-batch, SR-01 and Shop offline suites: 72/72 PASS
- `node --check backend/server.js`: PASS
- `node --check backend/tests/q004-f4-webhook-stream.test.cjs`: PASS
- `git diff --check`: PASS

Fixtures cover normal payloads, single- and multi-chunk overflow, malformed
JSON, truncated streams, timeout, aborted connections, timer/listener cleanup
and duplicate completion.

## Remaining blockers

PostgreSQL transaction/idempotency acceptance, authenticated HTTP/RBAC tests,
provider calls and Cashfree-native contract verification remain NOT RUN. No
production database, server, provider credential or money operation was used.
