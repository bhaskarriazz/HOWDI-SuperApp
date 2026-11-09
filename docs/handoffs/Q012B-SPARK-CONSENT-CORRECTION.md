# Q-012B — Spark consent account boundary: correction handoff

Status: mandatory pre-integration correction (founder decision, 3 Nov 2026). Prepared by Claude Main (independent reviewer). Not applied to any other agent's branch.

## Defect
`apps/customer/src/v8/zen/spark/states.jsx` stores the R05 "Spark asks first" choice under one device-wide key, `howdi.zen.spark.consent`, with no account.
The key is not in the account cache's cleared list, so it survives sign-out, session expiry and a different account signing in. A guest's choice is stored too.

- Origin: shared Zen V2 commit `b83882e` (2026-10-20, "approved state/result screens R01-R08, R11, R12 (a4)").
- Carriers (identical blob `c4064f983`): `claude/q012a-site-studio` (tip `c1b128a`), Codex Q-012 branches incl. `codex/q012c-org-branches-capability`, `gemini/q012-studio-learn-catalog`, `integration/batch-c-candidate-20261021`. Not in `q012-b/customer-journey-20261102` (B1) and not in `5e14cbb`.
- Impact today: latent. Nothing calls `consentGet` to skip the question, so no permission is bypassed yet. The first feature that reads it would give account B account A's "Always allow".

## Evidence (fixture browser, mocked; not authenticated HTTP or PostgreSQL)
`apps/customer/tests/q012b-regression/run-spark-consent.mjs` mounts the real R05 and the real `claimAccountCaches` / `releaseAccountCaches`.

| Source | Result |
| --- | --- |
| `c1b128a` as is | 2/12 — A->B, B->A, sign-out, expiry, stale value, malformed value and guest all fail |
| `c1b128a` + the patch below | 12/12 |
| `howdi-account-cache.test.mjs` before / after the patch | pass / pass |

Run: `SRC=<checkout> PLAYWRIGHT=<playwright index.mjs> node apps/customer/tests/q012b-regression/run-spark-consent.mjs`

## Minimum fail-closed correction (2 files, 15+/5-)
- Consent stored per account: `howdi.zen.spark.consent:<public_username>`; no account = no read, no write.
- The old device-wide key is never read as a grant; only a plain object counts; only an explicit `"always"` allows (`consentAllows`).
- `howdiAccountCache` clears every key starting with `howdi.zen.spark.consent` at each account boundary.
- R05 passes the signed-in account (`consentAccount(ctx)`).

Owner: to be confirmed by the founder. The fix should land once, on the branch chosen as the integration base, and the regression above must pass there.

## Patch (against `c1b128a`)
```diff
diff --git a/apps/customer/src/howdiAccountCache.js b/apps/customer/src/howdiAccountCache.js
index 6e72857..6f8fa38 100644
--- a/apps/customer/src/howdiAccountCache.js
+++ b/apps/customer/src/howdiAccountCache.js
@@ -31,7 +31,7 @@ export const ACCOUNT_CACHE_KEYS = [
 
 // Keys suffixed with the account handle (howdiOrders_<handle>, …).
 // howdiAddresses_<handle|"account"> holds delivery addresses (handle-less accounts all share "_account"), so it is account data too.
-export const ACCOUNT_CACHE_PREFIXES = ["howdiOrders_", "howdiWishlist_", "howdiSecurityAlerts_", "howdiSecuritySessions_", "howdi_recently_viewed_v1:", "howdiAddresses_"];
+export const ACCOUNT_CACHE_PREFIXES = ["howdi.zen.spark.consent", "howdiOrders_", "howdiWishlist_", "howdiSecurityAlerts_", "howdiSecuritySessions_", "howdi_recently_viewed_v1:", "howdiAddresses_"];
 
 // Zen Shop bag (howdi.zen.shop.bag.v2:<owner>). Already account-scoped by key; removed on sign-out and session expiry so nothing
 // of the departing account (or a guest bag) stays on the device. Not cleared on an account claim: a returning account keeps its bag.
diff --git a/apps/customer/src/v8/zen/spark/states.jsx b/apps/customer/src/v8/zen/spark/states.jsx
index c4064f9..512c548 100644
--- a/apps/customer/src/v8/zen/spark/states.jsx
+++ b/apps/customer/src/v8/zen/spark/states.jsx
@@ -6,9 +6,19 @@ import { ZI, ZBtn, ZCard, ZNote } from "../ZenKit.jsx";
 import { ZrPage, ZrTop, ZrPrev, ZrHead, ZrHelp, ZrGetHelp, ZG, useOnline, ZrOffline } from "../zr/zrKit.jsx";
 import { firstName } from "./common.jsx";
 
-export const CONSENT_KEY = "howdi.zen.spark.consent"; // {<feature>: "always"} — device-local until Spark has a consent API
-export const consentGet = () => { try { return JSON.parse(localStorage.getItem(CONSENT_KEY)) || {}; } catch { return {}; } };
-export const consentSet = (feature, v) => { try { const all = consentGet(); if (v) all[feature] = v; else delete all[feature]; localStorage.setItem(CONSENT_KEY, JSON.stringify(all)); } catch { /* private mode */ } };
+// Spark consent belongs to ONE signed-in account (Q-012B): {<feature>: "once" | "always" | "no"} stored under CONSENT_PREFIX + the account's
+// public username, on this device only, until Spark has a consent API. No account (guest, signed out) = nothing read, nothing written.
+// The old device-wide CONSENT_KEY is never read as a grant. Every key starting with CONSENT_KEY is cleared at each account boundary
+// (sign-out, expiry, a different account signing in) by howdiAccountCache, so one account's "Always allow" never reaches another.
+export const CONSENT_KEY = "howdi.zen.spark.consent";
+export const CONSENT_PREFIX = CONSENT_KEY + ":";
+export const consentAccount = (ctx) => { const u = ctx && ctx.user; const k = u ? (u.public_username || u.username || (u.id != null ? String(u.id) : "")) : ""; return k ? String(k) : ""; };
+const consentStore = (account) => (typeof account === "string" && account ? CONSENT_PREFIX + account : "");
+const plainObject = (v) => !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
+export const consentGet = (account) => { const k = consentStore(account); if (!k) return {}; try { const v = JSON.parse(localStorage.getItem(k)); return plainObject(v) ? v : {}; } catch { return {}; } };
+export const consentSet = (account, feature, v) => { const k = consentStore(account); if (!k || !feature) return; try { const all = consentGet(account); if (v) all[feature] = v; else delete all[feature]; localStorage.setItem(k, JSON.stringify(all)); } catch { /* private mode */ } };
+// Only an explicit "always" for this account and feature allows Spark to skip asking.
+export const consentAllows = (account, feature) => consentGet(account)[feature] === "always";
 // "once" is used up by the feature that reads it (the screens re-mount between R05 and the caller, so it travels through storage).
 
 // ---- R05 · Spark asks first -----------------------------------------------------------------------------------------------------------------
@@ -18,7 +28,7 @@ export function R05({ go, back, ctx, params, say }) {
   const uses = params.uses || [`Interests ${who} chose to share with you`, "Your HOWDI Shop orders from the last 6 months"];
   const wont = params.wontUse || [`Your messages with ${who}`, "HPay balance, payments and location"];
   const [done, setDone] = useState("");
-  const decide = (scope) => { consentSet(feature, scope); setDone(scope); if (params.onAllow && scope !== "no") params.onAllow(scope); back(); };
+  const decide = (scope) => { consentSet(consentAccount(ctx), feature, scope); setDone(scope); if (params.onAllow && scope !== "no") params.onAllow(scope); back(); };
   return (
     <ZrPage id="R05" title="Spark asks first" onBack={back}>
       {!online && <ZrOffline />}
```

## Status after independent verification (3 Nov 2026)
Resolved at isolated-branch source level, not integrated (Q-007 HOLD). Fixture-browser evidence only.

| Commit (`claude/q012a-site-studio`) | Change | Independent result |
| --- | --- | --- |
| `9c8526b` | Account-scoped consent (identical to the patch above) | My regression 12/12 (parent `c1b128a` 2/12) |
| `ca99b8c` | Device-owner guard for stale tabs; unused SparkScreens import removed | Claude Code stale-tab regression 9/9 (parent `9c8526b` 5/9); my regression 12/12; account-cache test passes; customer build passes |

Future correction items (not defects of the closed cross-account issue):

| ID | Severity | Item |
| --- | --- | --- |
| F-1 | P2 | "Allow once" is stored but never consumed. Before any feature reads consent, use a single-use, request-bound hand-off (preferably in memory via `onAllow`), per `docs/handoffs/Q012A-SPARK-CONSENT-FOLLOWUP.md` on `claude/q012a-site-studio`. |
| F-2 | P3 | Fail-closed identity gaps: an account with neither `public_username` nor `username` is claimed as `""`, and a handle created or renamed mid-session is not re-claimed. In both cases "Always allow" is silently not saved until the next sign-in. No cross-account effect. |
| F-3 | P3 | Check-then-write is not atomic across tabs (`localStorage` has no compare-and-set). In the narrow window a stale A-scoped value can be left behind; it is never readable by another account and is cleared at the next claim or release. |
| F-4 | Integration | The fix exists only on `claude/q012a-site-studio`. Codex, Gemini and `integration/batch-c-candidate-20261021` still carry the original file; the chosen base must take `ca99b8c`'s version and pass both regressions. |
