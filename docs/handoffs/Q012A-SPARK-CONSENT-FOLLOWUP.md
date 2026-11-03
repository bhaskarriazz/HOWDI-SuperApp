# Q-012A — Spark R05 consent follow-up (after `9c8526b`)

For: Claude Main. Branch `claude/q012a-site-studio`. Fixture-browser evidence only; no Spark consent API exists.
No integration, merge or deployment. Q-007 remains HOLD.

## 1. Changes

| File | Change |
|---|---|
| `apps/customer/src/v8/zen/spark/SparkScreens.jsx` | Removed the unused `consentGet, consentSet` import and its outdated "device-local" comment (no other consent reference in the file). |
| `apps/customer/src/v8/zen/spark/states.jsx` | Consent is read or written only while the account is the device's current owner (`accountCacheOwner()`, compared in lower case). Corrected the "once is used up" comment: nothing consumes "once" today. |
| `apps/customer/src/howdiAccountCache.js` | Added `accountCacheOwner()`: returns the stored owner (`howdiCacheOwner`) or `""`. Read-only; no change to claim, release or clearing. |
| `apps/customer/tests/browser/spark-consent-q012a/` | New regression: two tabs in one browser context (shared `localStorage`), real R05, real claim/release. |

## 2. Stale-tab regression

A tab still showing account A after another tab signed out (or after B signed in) could write A's "Always allow" back onto the device,
because `localStorage` is shared between tabs and the stale tab's `ctx` still names A.

| Check | `9c8526b` | after |
|---|---|---|
| signed-in A: Always allow stored and allows | pass | pass |
| stale tab after sign-out elsewhere: nothing written | **fail** | pass |
| stale tab after sign-out elsewhere: A holds no grant | **fail** | pass |
| stale A tab after B signed in elsewhere: nothing written for A | **fail** | pass |
| stale A tab after B signed in elsewhere: B holds no grant | pass | pass |
| value for an account that is not the device owner is not a grant | **fail** | pass |
| mixed-case public username still works for the owner | pass | pass |
| Allow once recorded but never allows skipping | pass | pass |
| no page errors | pass | pass |
| **Total** | **5/9** | **9/9** |

Also on the final tree: Claude Main's `run-spark-consent.mjs` (from `5b3dc43`, run from a temporary copy) 12/12;
`howdi-account-cache`, `zen-spark-chat`, `zen-routes`, `zen-smartview-sv01-sv12`, `zen-bridge-client` pass;
`run-scope` 45/45, `run-crm-scope` 23/23; customer `vite build` passes.

## 3. One-time consent ("Allow once"): requirements, not implemented

Today R05 records `"once"` for the signed-in owner, and nothing reads it. `consentAllows` grants only `"always"`, so "once" grants
nothing. Before any feature relies on "once":

1. **Consumed, not reused.** The feature that asked must consume the grant once, before using the data. A second read for the same
   request must find no grant.
2. **Bound to the request.** A "once" answers one question ("this gift idea"). It should carry the asking request's identity (for
   example a request key passed in R05 `params`), so another request or another feature cannot consume it.
3. **Prefer memory over storage.** R05 already calls `params.onAllow(scope)`. Handing a "once" to the caller in memory avoids storing
   it at all and avoids two tabs racing to consume it, since `localStorage` has no atomic read-and-delete. Approved direction: it is never
   stored (section 4).
4. **Same owner only.** It is consumed only by the device's current owner. It is already cleared at sign-out, expiry and a change of
   account, through the `howdi.zen.spark.consent` prefix.
5. **Not a permission system.** Real enforcement belongs to a future server consent API. The frontend value only decides whether to
   show the question again.

## 4. Preferred design (approved planning direction, 3 Nov 2026)

Status: design only. No new consent consumer is implemented or activated; that needs a separately approved feature scope.

| Rule | Design |
|---|---|
| "Allow once" | Request-bound and in memory. R05 hands the grant to the originating request (for example through `params.onAllow(scope)` with that request's key). It is never written to `localStorage` or any shared store. |
| Who can use it | Only the originating request. Another request, feature, tab or account cannot use it; it ends when that request finishes or the screen unmounts. |
| "Always allow" | Stays account-scoped (`howdi.zen.spark.consent:<public_username>`), read and written only while that account is the device owner (`accountCacheOwner()`), cleared at sign-out, expiry and a change of account. |
| Ownership unknown | Fail closed: no account, no owner, or an owner mismatch means nothing is read, written or granted. |
| Sensitive capabilities | A stored or in-memory consent only decides whether to ask again. Access to sensitive data or actions needs separate backend authorization; the frontend value is never the permission. |

When a consumer is approved, two code changes follow from this design:
1. R05 stops storing `"once"` (it passes it to the caller instead).
2. The consumer reads `consentAllows(account, feature)` for "Always allow" and asks the server for the actual permission.
