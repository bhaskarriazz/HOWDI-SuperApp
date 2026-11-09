# Q-012-B R2 — exact-file release requests (10 Nov 2026)

Requested by: Claude Main (session `session_017vFyPNmWCmV37bt8h3AhKo`), Q-012-B customer frontend.
Branch: `q012-b/customer-journey-20261102`, base for these requests `d7cb09acd5414174de1df529dd1008653fead6ac` (numbers re-run with the final journey runner, which adds J11).
Nothing below is applied to a protected file on any branch. Each change was proved only in a local scratch worktree
(`scratch/q012b-release-verify`, not pushed). Fixture browser evidence only, not authenticated HTTP or PostgreSQL evidence.
No merge, deployment, migration or payment change. Q-004 NO-GO · Q-005 HOLD · Q-007 HOLD · M0.1-C BLOCKED · MONEY_DISABLED=true.

## Summary

| ID | File and lines | Owner gate | Defect | Change | Evidence |
|---|---|---|---|---|---|
| R-1 | `apps/customer/src/App.jsx` line 10284 | Protected (App.jsx) | Q012B-D2: a guest asks to sign in from a Zen screen, then leaves through navigation. The destination survives, and a later sign-in, possibly by another person, is taken there. | 1 line | J6 at 1280 px: KNOWN → FIXED |
| R-2 | `apps/customer/src/v8/zen/ZenHost.jsx` lines 5–6 and 18 | Protected (ZenHost; Q-005 B3) | The R1 account boundary never fires with real sign-in responses, which carry no `id`. On a switch without reload, a module keeps the previous account's forms and stack, and its stale context still sends requests. | 2 lines | R1 harness with server-shaped accounts: 8/11 → 11/11 |
| R-3 | Verbatim cherry-pick of `404b5b950ea1c121a3fbfd05485064b52da69cdd`: `howdiAccountCache.js`, `v8/zen/shop/bag.js`, two tests | Q-005 D1 correction (held) | Q012B-D3: the delivery-address cache and the device-wide Zen Shop bag (`howdi.zen.shop.bag.v1`) survive sign-out. The next account on the device sees the previous account's bag. | No new code; existing commit by the same session | J10 and storage checks in J4/J8/J9: KNOWN → FIXED |

Combined result in the scratch worktree with R-1, R-2 and R-3 applied:

| Suite | Before (branch `d7cb09a`) | After (R-1 + R-2 + R-3) |
|---|---|---|
| `tests/q012b-regression/run-journeys.mjs` (390 + 1280 px) | 201/201, known defects 9 open | 201/201, known defects 0 open, 9 fixed |
| `tests/zen-harness/account_switch_test.py` (harness ids) | 11/11 | 11/11 |
| `tests/zen-harness/account_switch_test.py` `SHAPE=server` (no id, as the server sends) | 8/11 | 11/11 |
| `tests/zen-harness/app_return_test.py` | 24/24 | 24/24 |
| `tests/q012b-regression/run_zen_default.py` | 61/61 | 61/61 |
| `tests/q012b-regression/run-connect-stale.mjs` | 7/7 | 7/7 |
| `tests/howdi-account-cache.test.mjs` | 6/6 | 8/8 (two cases added by 404b5b9) |
| `tests/zen-shop-bag-isolation.test.mjs` | not on branch | 8/8 |
| `tests/zen-session-ended.test.mjs`, `tests/zen-routes.test.mjs` | 18/18, 23/23 | 18/18, 23/23 |

## R-1 · App.jsx line 10284 (Q012B-D2)

`openNavigationOSArea` closes the sign-in screen when the person navigates (logo, dock, header) but does not forget the pending
destination. `closeAuth` (App.jsx ~10476) already forgets it. Phone and tablet widths show a close button that goes through
`closeAuth`. At desktop width the first sign-in step has no close button, so the person leaves through navigation and the
destination stays in `authReturnRef`. The next sign-in opens it, for example from the header and possibly for another person on
the same device. Zen params can carry identifiers (up to 8 primitive values, for example a booking code on WBK).

```diff
-    if(showLogin&&!loginLoading){setShowLogin(false);setLoginMessage("");}
+    if(showLogin&&!loginLoading){setShowLogin(false);setLoginMessage("");if(!currentUser)authReturnRef.current=null;} // Q-012B D2: leaving sign-in unsigned forgets its destination
```

Why this is safe: the return completion effect (App.jsx ~2742) runs only once `currentUser` is set and the sign-in screen is
closed, and sign-in success never closes the screen through `openNavigationOSArea`. Sign-up and the code flow's optional steps
close through their own handlers with `currentUser` already set, so the destination is kept for them. Verified: J1, J1b, J2
and `app_return_test.py` still return to the original screen.

## R-2 · ZenHost.jsx lines 5–6 and 18 (R1 boundary key)

```diff
 import { zenGuardLeave, zenForgetStacks } from "./ZenKit.jsx";
+import { accountKeyOf } from "./sessionEnded.js";
 ...
-  const accountKey = user?.id ? String(user.id) : "";
+  const accountKey = accountKeyOf(user); // Q-012B: sign-in responses carry no id, so a key on user.id never changed between accounts
```

`backend/server.js` sends no internal user id on login, registration or OTP (STAGE 2B security fix, server.js ~33390). So
`accountKey` is `""` for every signed-in member. The module never remounts on a switch, `zenForgetStacks()` never runs, and the
stale-context write guard never refuses. The R1 harness passed only because its fixture users carry `id: "u-a"` and
`id: "u-b"`. With `SHAPE=server`, the harness accounts carry no id, exactly like the server's response, and R1 fails:

- T4: a dirty address form, and B does not see B's addresses.
- T5: A's teacher-form draft stays on screen after the switch.
- T5: **A's draft is sent to the server under B** (`PUT /api/teacher/profile` with `display_name: "A-edit-in-progress"` and B's credentials).

`accountKeyOf` (new, `v8/zen/sessionEnded.js`, already on the branch) returns `id`, then `public_username`, `username`, `email`
or `phone` as an in-memory key, and is never written to storage. Since the G16 fix below, the Zen app no longer offers a sign-in
on top of an open account. The remaining switches without a reload are the legacy wishlist 401 path (App.jsx ~10641,
`openLogin()` while signed in) and a start-up expiry followed by a new sign-in. R-2 restores the boundary for those.

## R-3 · cherry-pick `404b5b9` (Q-005 D1, Zen Shop bag and address cache)

`404b5b9` ("customer: isolate the Zen Shop bag per account (D1)", 30 Oct 2026, this session) is on the Q-005 candidate
`ad99ec7` and on `claude/q012a-site-studio`, not on this branch. On this branch:

- J10: A adds a product (SH01 → SH03 → Add to bag, price checked with A's token). A signs out and B signs in. **B's bag shows
  A's item** (`Bag, 1 items`).
- J4, J8 and J9: after sign-out or an ended session, `howdiAddresses_asha_a` (A's delivery addresses: name, phone, address)
  stays on the device.

Requested: either release `howdiAccountCache.js`, `v8/zen/shop/bag.js` and the two tests for a verbatim
`git cherry-pick -x 404b5b9` onto this branch (it applies cleanly onto `d7cb09a`, with no reimplementation), or confirm that the
integration base will carry `404b5b9`. Until then the journeys report Q012B-D3 as KNOWN.

## Observations (no patch requested now)

1. **Legacy wishlist 401** (App.jsx ~10641): a refused wishlist request opens sign-in while the member stays signed in.
   Signing in as another account from there switches accounts without a reload, and `handleOtpSuccess` does not call
   `resetAccountMemory`. Suggested direction for the App.jsx owner: open sign-in only for guests, or confirm the session first
   (`v8/zen/sessionEnded.js` does this for Zen reads).
2. **Deep-link host** (`ZenHashHost`, App.jsx ~21549) receives no `signOut`, so "Sign out" on G06 and G16 does nothing through
   `#zenmod=` (the review and test host only). This is the same mount as Q-005 B2. The product path, the pillar host, works (J9).
3. **Ended-session copy**: after `sessionEnded.js` signs a member out, the App shows its existing post-logout state
   ("Logged out successfully · You've been signed out."). A "Your session ended. Sign in again." variant needs App.jsx.

## Verification commands (scratch worktree)

```
git worktree add -b scratch/q012b-release-verify /tmp/q012b-rel d7cb09a
# apply R-1 and R-2 (diff above), then:
git cherry-pick -x 404b5b9
cd apps/customer && npx vite build --outDir /tmp/q012b-rel-dist
PLAYWRIGHT=<playwright index.mjs> DIST=/tmp/q012b-rel-dist node tests/q012b-regression/run-journeys.mjs
npx vite --host 127.0.0.1 --port 5175 --strictPort &
SHAPE=server ZEN_BASE=http://127.0.0.1:5175 python3 tests/zen-harness/account_switch_test.py
```

Patch file (R-1 + R-2) SHA-256: `64fa46d1d754726e9d1a1356f9c3500ab0c8c2b914d3bf4ffea8f75e9d5ec707`.
