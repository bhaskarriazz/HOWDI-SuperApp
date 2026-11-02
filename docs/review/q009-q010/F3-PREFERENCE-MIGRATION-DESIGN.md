# F3: per-account preference migration design

**Founder D5:** direction given. **This document:** design only, not implemented. Q-009 personalization storage activation stays on **HOLD** pending independent review of this contract.

**Prerequisite:** the F2 `local_owner_ref` (see `F2-LOCAL-OWNER-REF-CONTRACT.md`).

## 1. Founder direction mapped to design

| Direction (D5) | Design |
|---|---|
| Theme, dock order and Home layout are account-scoped | Stored only in `howdi.look.v1:<local_owner_ref>` |
| Accessibility may stay device-scoped | `howdi.v8.prefs` keeps `textScale`, `reducedMotion`, `highContrast`, `captions` |
| Spark stays fixed in the centre | Dock validation reused (`components/howdiDockItems.js:28–39`: 6 slots, Spark at index 2, otherwise default) on every read and write |
| A never inherits B's preferences | Applied only when the record's ref equals the **active** account's ref (re-bound on every read and write, like the Shop bag); migration copies only for the same last account (§4) |
| Sign-out clears active context and any cross-account-readable cached state | §3 |
| Saved preferences may stay with the original account for restoration | The record is kept, keyed by the opaque ref, and restored after re-authentication |
| Explicit clear-local-data option | §5 (needs a visual decision) |
| Language policy open | `language` stays in `howdi.v8.prefs` (device) until decided |

## 2. Storage

```text
howdi.look.v1:<ref>  = { v:1, owner:"<ref>", theme:"light"|"dark"|"system",
                         dock:[6 destination keys, "spark" at index 2], home:{ order:[…], off:[…] }, at:<ms> }
howdi.v8.prefs       = { textScale, reducedMotion, highContrast, captions, language }   // device; "theme" removed
```

- **Read path:** `lookStore.get()` returns the record only when `record.owner === activeRef`. Unknown or invalid values fall back to defaults (theme system, default dock, default home).
- **Write path:** `lookStore.set(patch)` is refused when there is no active ref, so signed-out screens never write account state.
- **Active context:** an in-memory `activeRef`, set by `claimAccountCaches` from the signed-in profile and cleared by `releaseAccountCaches`. It is never persisted on its own.

## 3. Session boundaries

| Event | Effect |
|---|---|
| Sign-in / restore | `activeRef` = profile ref, then apply the look record (theme to `data-theme`, dock, home) |
| Sign-out, expiry, missing token, password change, account close | `activeRef` cleared. Theme back to the OS preference (Standard); dock and home back to defaults (Spark centred); in-memory look caches dropped. The **record is kept** (restorable), except on **account close**, which deletes it. |
| Account switch A→B | Release A (as above), then claim B and apply B's record or defaults. A's record is never read. |
| Signed-out screens | Only device accessibility applies. No account look. |

**"Cross-account-readable cached state" removed by this design:**
- **Removed:** the device-wide personal keys `howdi.v8.prefs.theme`, `howdi:dock:v2` and `howdi.zen.homeLayout`. They are deleted at migration (§4) and never written again.
- **Not removed (the saved record, by design):** another person using the same browser could still read the raw localStorage value of a kept record (theme, dock, layout; no personal data). If that's unacceptable, **decision D5a** chooses server-side preference sync with no local copy kept after sign-out. That needs a new authenticated preference endpoint and its own approval.

## 4. One-time migration (idempotent; marker `howdi.look.migrated:v1`)

1. **Signed-out boot after upgrade.** Stop applying the legacy device-wide theme, dock and home values (theme to OS, defaults), but keep them **only** for step 2.
2. **First sign-in after upgrade.**
   - If no record exists for the incoming ref, **and** `howdiCacheOwner` (the last account on this device) equals the incoming handle, copy the legacy theme, validated dock and home layout into `howdi.look.v1:<ref>`.
   - Otherwise (different or unknown last account), discard them, so B never inherits A's values.
3. **Then, always:**
   - delete the `theme` field from `howdi.v8.prefs`;
   - delete `howdi:dock:v2` and `howdi.zen.homeLayout`;
   - set the marker.
4. **Retired keys:** add the legacy keys to the release lists, so any stale copy is removed at the next release even if migration never ran.

## 5. Explicit clear-local-data option

| Scope | When | Removes |
|---|---|---|
| "Remove my preferences from this device" | Signed in | `howdi.look.v1:<activeRef>` and this account's drafts |
| "Clear HOWDI data on this device" | Signed out, with confirmation | Every `howdi.look.v1:*` record, every draft, and the device accessibility preferences |

- Both reuse the N3 deletion helpers. Neither touches server data.
- **Visual decision required (D5b):** these are new UI rows or sheets, for example in G12 Appearance and on the signed-out More or Help screen. Per the visual authority rule they need founder visual approval, and they are kept separate from the R4 register until a decision is made.

## 6. Code touch points (for the later implementation)

| File | Change |
|---|---|
| `apps/customer/src/v8/V8System.jsx:9–26` | Split prefs: device fields stay; `applyV8Prefs` takes the theme from `lookStore` when signed in, else OS |
| `apps/customer/src/App.jsx:1837` | Boot reads device prefs only; theme from the OS until a session is restored |
| `apps/customer/src/howdiAccountCache.js` | Set and clear `activeRef`; add look-record deletion on account close and the clear options; add legacy keys to the release lists |
| `zen/home/HomeSettings.jsx:13` (G10), `:70` (G12); `zen/home/HomeMore.jsx:221`; `zen/home/extra/quick.jsx:52`; dock editor (`components/HowdiDockV2.jsx`, `howdiDockItems.js`) | Write theme, dock and home through `lookStore`; accessibility through `saveV8Prefs` |
| new `apps/customer/src/v8/lookStore.js` (~40 lines) | `get`, `set`, `clear`, validation |

## 7. Tests required

1. **A→B isolation:** A sets dark, a custom dock and a custom home layout; sign out; B signs in and sees the OS theme, the default dock (Spark centred) and the default home.
2. **Restore:** A signs back in and gets A's look.
3. **Signed-out screen** never shows A's theme.
4. **Accessibility** text size persists across sign-out and accounts.
5. **Migration:** copies only when the last account equals the incoming one; legacy keys are always deleted.
6. **Account close** deletes the record.
7. **Clear options** remove exactly their scope.
8. **Dock validation** (6 slots, Spark at index 2) on every read.
9. **Real payloads:** a user object with `local_owner_ref` and no `id`.

## 8. Decisions needed

| # | Decision |
|---|---|
| D5a | Keep a local restorable record after sign-out (proposed) **or** server-sync only with no local copy |
| D5b | Visual approval for the two clear-local-data controls |
| D5c | Retention for kept records (proposed: delete when unused for 180 days) |
| D5d | Language placement (open) |
