# Q-004 F5-R4 Referral Corrections

Status: isolated correction complete; independent retest required. Q-004 remains NO-GO.

## Provenance

- R3 source baseline: `9b4b0172c07a04e0afae4c37d83b8daeb6ca0bbd`
- R3 implementation parent: `6687facfcf9f4171859f0c373227509da5ff2d96`
- R4 branch: `codex/q004-f5-r4-referral-corrections`
- Final commit: recorded in handoff manifest

CW2's pre-fix reproductions (Issue #74 comment `6727687066`) were used as the
defect contract: invalid legacy values were committed as NULL before NOT NULL
failure; later status DDL could leave earlier conversion committed; `pool.connect()`
failures escaped as raw 500s; and four first-use `/api/referrals/invites` requests
returned `[503,201,503,503]`.

## Corrections

1. The complete referral compatibility migration now runs on one acquired client
   inside `BEGIN`/`COMMIT`; every validation or DDL failure rolls back the whole
   migration. Invalid legacy values are rejected before coercion, preserving the
   original value.
2. Existing profile counters and reward fields are checked for type, NOT NULL,
   default and numeric contracts. Referral `status` is checked for bounded text,
   default, nullability and the allowed domain; an absent domain is installed in
   the same transaction. Unsupported schemas fail closed before serving.
3. Both invite handlers acquire the pool client inside their generic `try/catch`,
   return bounded generic 503 responses on acquisition failures, and release only
   when a client was acquired.
4. First-use plural invite creation uses `ON CONFLICT (user_id) DO UPDATE` while
   retaining row locking, removing avoidable unique-conflict 503s.
5. A readiness latch prevents the HTTP listener from opening when referral schema
   compatibility has not committed successfully.

## Tests

Disposable PG16 target only:

- Host `127.0.0.1`, port `55433`
- Data directory `C:\Users\Temp\AppData\Local\Temp\howdi-b0-pg16-0f321db5c71e49ca8ce1cc17a7bf20f6`
- System identifier `7705692563323162328`
- Synthetic role `howdi_b0_dba`
- Cluster stopped after execution; no production/shared database access.

Results:

- Contract and R4 regression tests: **6/6 PASS**
- Fresh-schema SR02 suite: **143/143 PASS**
- Legacy/incompatible-schema suite: **10/10 PASS**
- Syntax checks and `git diff --check`: PASS

Raw logs: `f5-r4-sr02-final.log` and `f5-r4-legacy-final.log`.

Remaining independent gates: source review, restricted-serving/bootstrap grants,
production migration approval and broader Q-004 acceptance.
