# Q-010 REV3 freeze: preserved corrections and separate findings (author record, not acceptance)

## Frozen correction commits (unchanged)

| Correction | Branch | Commit | Parent | Before (original code) | After |
|---|---|---|---|---|---|
| A | claude/q010-rev2-a-windows-fail-closed | 7a7100c875b06b148e7296b8db796752a98919d6 | 1a22d25 | private-dir-windows-failclosed 3 pass / 8 fail | 11/11 |
| C | claude/q010-rev2-c-teacher-kyc-staff-only | 5b3a89c3631191d7031c74042c9bd378016a145f | 5fddc1b | teacher-kyc-staff-only 17 / 27; adm-actor 25 / 4 | 44/44; 29/29 |

- B (fe8c199) is unchanged.
- Evidence logs are in `evidence/`:
  - A before/after: `rev2a-before.log`, `rev2a-private-dir-*.log`, `rev2a-nonroot-*.log`, regression logs
  - C before/after: `rev2c-before.log`, `rev2c-after.log`, `rev2c-actor-before.log`, `rev2c-adm-actor.log`, regression logs

Line numbers below are at commit 5b3a89c, in `backend/`.

## F-P1: case-variant teacher payout bypass (priority; NOT fixed; reasoning from code, not an HTTP test)

**Location:**
- `admin-route-policy.cjs:18` matches the payout family case-sensitively:
  `R(/^\/api\/admin\/learn-earn\/teachers\/[^/]+\/payout(\/|$)/, { kind: "money" })`.
- `admin-route-policy.cjs:25`, the generic money-verb rule, is also case-sensitive.
- `server.js:36458` matches the handler case-insensitively:
  `/^\/api\/admin\/learn-earn\/teachers\/([0-9a-f-]+)\/(kyc|payout)\/(verify|fail|ready|hold)\/?$/i`.
- `server.js:36479-36483` sets `payout_status` READY/HOLD and writes a PAYOUT_* event.

**Reasoning:**
1. `POST .../teachers/<id>/PAYOUT/ready` misses lines 18 and 25.
2. It then matches the generic `/^\/api\/admin\/learn-earn(\/|$)/` rule: kind action, `learn.manage`, not staffOnly.
3. `routeGate` (`admin-staff.cjs:642`) lets a shared session through on a non-staffOnly, non-platformOnly action. Staff holding `learn.manage` also pass.
4. The handler lowercases `area` and changes `payout_status`.
5. Result: MONEY_DISABLED is bypassed.

**Probe:** `classify("POST", ".../PAYOUT/ready")` returns `action learn.manage` (not `money`). I did not send an HTTP request.

**Proposed minimal correction (not implemented):** match money rules case-insensitively, or classify on a lowercased path. Then add an HTTP test with shared and `learn.manage` sessions on case-variant payout paths, expecting 403 MONEY_DISABLED and no `payout_status` change.

## F-2: compliance handler 500 leaks error detail (not fixed)

- **Location:** `server.js:36484`, which returns `detail:error.message`.
- **Impact:** database or internal error text can reach the admin client.
- **Proposed fix:** drop `detail`, as the D3b list handler does, and log server-side.

## F-3: excessive KYC/payout response fields (not fixed)

- **Location:** `server.js:36477` (KYC) and `36483` (payout) return `teacher:row`, built from `UPDATE ... RETURNING *`. That row includes `user_id`, references, notes and approval metadata.
- **Proposed fix:** return an allow-listed status view (`id`, `kyc_status` / `payout_status`, `updated_at`) or the D3b grant-aware view.

## F-4: audit attribution fallback (not fixed; no impersonation found)

- **Locations:**
  - `server.js:36464`: `actor=clean(body.actor)||'HOWDI Admin'`
  - `server.js:9550-9551`: `admNormaliseBody` returns the body unchanged when it is null, not an object, or an array.
- **Impact:** for a non-object JSON body from an authenticated admin, `body.actor` is undefined, so the event records the generic `HOWDI Admin`. Attribution is lost, but no one else is named.
- A spoofed object `body.actor` is replaced by ADM-ACTOR-001. The C tests assert this.
- **Proposed fix:** derive the actor in the handler from `req.adminSession` (`admServerActor`), never from the body.

## F-5: remaining shared-session Admin route exposure (not changed)

- **Location:** `admin-staff.cjs:642`. A shared session passes every classified action route that is not staffOnly or platformOnly, for example users, categories, vendors, works and the generic learn-earn routes.
- **Relation to Q-004:** the approved Q-004 allowlist (staff/me, categories, self logout) would narrow this. That is not in this candidate.
- **Not proposed here:** this is Q-004 integration scope.
