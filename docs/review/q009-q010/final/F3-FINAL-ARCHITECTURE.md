# F3: server-side account preferences, final architecture

**Status:**
- **Architecture final for review. NOT IMPLEMENTED, NOT ACTIVATED.** Q-009 storage stays on HOLD.
- This supersedes `F3-PREFERENCE-MIGRATION-DESIGN.md` (`420b7f5`), which assumed local storage.

**Founder directions applied:**
- **D5:** theme, dock order, Home layout and language are account-scoped; accessibility is device-scoped; Spark is fixed; no inheritance; sign-out clears active data.
- **D5a:** server-side persistence preferred.
- **D5d:** language is account-scoped, with the device locale as the initial suggestion.

## 1. What lives where

| Preference | Scope | Authority | Values |
|---|---|---|---|
| Appearance mode | account | **server** | `light` \| `dark` \| `system` |
| Selected theme (Identity Studio) | account | server | theme code; `g1` (HOWDI Standard) until Q-009 R4 visuals are approved and HOLD lifts. Only approved codes accepted. |
| Dock order | account | server | 6 destination keys from `components/howdiDockItems.js` DESTINATIONS, exactly one `spark`, **at index 2** (`howdiDockItems.js:28–39` rules, re-validated server-side) |
| Home section layout (G10) | account | server | `{ order:[section keys], off:[section keys] }` from the approved section list |
| UI language | account | server | one of the supported locales (today the app supports `en`; the list is server-defined) |
| Text size, reduced motion, high contrast, captions | **device** | browser (`howdi.v8.prefs`) | unchanged; applies before sign-in; never paywalled; holds no account data |

## 2. Storage model (new table; reasons for not reusing the existing tables below)

```sql
-- migration NNNN_user_appearance_preferences.up.sql
CREATE TABLE IF NOT EXISTS user_appearance_preferences (
  user_id      BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  appearance   VARCHAR(8)  NOT NULL DEFAULT 'system' CHECK (appearance IN ('light','dark','system')),
  theme_code   VARCHAR(16) NOT NULL DEFAULT 'g1',
  dock         JSONB       NULL,            -- NULL = default dock
  home_layout  JSONB       NULL,            -- NULL = default layout
  ui_language  VARCHAR(16) NULL,            -- NULL = not chosen yet (client suggests device locale)
  version      INTEGER     NOT NULL DEFAULT 1,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- down: DROP TABLE IF EXISTS user_appearance_preferences;
```

**Why not reuse the existing tables:**
- **`user_preferences`** (`server.js:3774`) holds marketing, notification and shopping settings, and its `GET /api/preferences/me` returns `SELECT *`, including the table's internal `id` (only `user_id` is stripped, `server.js:9787`). Mixing appearance into it would widen that response and couple unrelated settings.
- **`user_account_preferences`** and **`user_profile_settings`** have the same problem.

A dedicated one-row-per-account table with an explicit response allow-list is the smaller safe change. `preferred_languages` in `user_preferences` stays as **content** languages, which is distinct from UI language.

**Properties:**
- **No internal id in any response:** `user_id` never leaves the server.
- **Account deletion:** cascades at final deletion (`ON DELETE CASCADE`). Deactivation keeps the row so a cancelled deletion restores it.

## 3. API contract

```text
GET  /api/preferences/appearance/me
  auth : customer session (k5eRequireSelf); 401 without; no id parameter exists
  200  : { status:"success", preferences:{ appearance, theme_code, dock|null, home_layout|null, ui_language|null, version }, defaults:{…} }
         (no row yet → defaults, version 0; row is created lazily on first write)

PUT  /api/preferences/appearance/me
  auth : customer session; ownership = session user only (body ids ignored, never read)
  body : { version, appearance?, theme_code?, dock?, home_layout?, ui_language? }   (partial update)
  rules:
    - unknown keys → 400 VALIDATION (allow-list)
    - dock: length 6, all keys known, exactly one "spark" at index 2, no duplicates → else 400 DOCK_INVALID
    - home_layout: keys from the approved section list only
    - theme_code: approved, entitled codes only (HOWDI+ not connected → g1 only) → else 403 THEME_NOT_AVAILABLE
    - ui_language: server-supported locale list → else 400
    - optimistic concurrency: version must equal stored version → else 409 VERSION_CONFLICT with current preferences
  200  : same shape as GET with version+1
  rate : existing per-user write limiter (vibeRateLimit pattern), e.g. 30 writes / 10 min

DELETE /api/preferences/appearance/me      (user control: "reset my appearance")
  auth : customer session; deletes the row; 200 with defaults
```

- **Audit:** none required (presentation data). Errors carry no internal detail; the 500 body has no `detail`, matching the D3b fix.
- **Payload rule:** no internal ids anywhere. `version` is a per-row counter, not an identifier.

## 4. Client behaviour and session boundaries

| Event | Behaviour |
|---|---|
| Guest (signed out) | Appearance follows the OS (`system`); default dock with Spark centred; default Home; language = device or browser locale suggestion (`navigator.language`, matched to supported locales, else `en`). Never inferred from identity attributes. |
| Sign-in / session restore | `GET /api/preferences/appearance/me` → apply. If `ui_language` is null, show the device-locale suggestion; nothing is saved until the user chooses. |
| User changes a setting | `PUT` with `version`; apply on 200; on 409 re-apply the server value and retry once |
| Sign-out, expiry, missing token, password change, account close | Clear the in-memory preferences and any offline cache for that account. Revert to guest defaults **before** the sign-in screen renders. Server data is kept (restorable after re-authentication), except on deletion (cascade). |
| Account switch A→B | Release A (as above), then GET B. B never sees A's values; nothing device-wide carries them. |
| Language change | An explicit control (existing G12 language row / More language setting) writes `ui_language`. A different account on the device starts from its own saved value or the device suggestion, never the previous account's choice. |
| Account deletion | Final deletion cascades the row. During the 30-day cancellation window the row stays; cancellation restores it. |

## 5. Optional offline cache (D5a implementation detail; off by default)

- **When enabled:** the last server response is cached in memory, and optionally in `howdi.prefs.v1:<local_owner_ref>` (requires F2) for offline start.
  - It holds only the five values above plus `version`, and is used only while the same session is active.
  - It is removed on every release (N3 release lists) and by the clear-local-data option.
  - The server always wins on the next successful GET.
- **When F2 is disabled (fail closed):** no local cache; offline start uses guest defaults.

## 6. Migration (one-time, from today's device-wide keys)

1. Ship the server table and API first. The client keeps reading the old keys until step 2. This is backwards compatible: the new routes are unused.
2. **Client release.** On first sign-in, if the server has **no** row **and** `howdiCacheOwner` equals the signing-in handle (the same account used this device last), `PUT` the legacy `theme`, validated `howdi:dock:v2` and `howdi.zen.homeLayout` values, plus `language` from `howdi.v8.prefs`, as the initial server state.
3. **Always**, after that first sign-in (or for any other account): delete `theme` and `language` from `howdi.v8.prefs`, and delete `howdi:dock:v2` and `howdi.zen.homeLayout`. Add these legacy keys to the release lists so stale copies are removed even if migration never ran.
4. **Never:** copy legacy values to a different account than the last one.

## 7. Rollback

| Layer | Rollback |
|---|---|
| Client | Revert the client commit. The app reads defaults and device accessibility; the server rows stay unused. |
| Server | Revert the route commit (the API disappears). Table drop by the down migration, **only** after the client rollback. |
| Data loss on rollback | Migrated legacy values were already deleted from the device. Before dropping the table, an optional export by user id is possible. Recommendation: keep the table for one release after a client rollback. |

## 8. Test matrix

| # | Test | Layer |
|---|---|---|
| P1 | GET/PUT/DELETE need a session (401); body `user_id`, `id`, `owner` ignored; A cannot read or write B (only session-derived) | Stage 2B |
| P2 | Response contains no `user_id`, `id` or other internal key at any depth; 500 without `detail` | Stage 2B |
| P3 | Dock validation: wrong length, duplicate, unknown key, Spark missing or not at index 2 → 400; valid → 200 | Stage 2B |
| P4 | Theme: non-approved or HOWDI+ code → 403 while HOWDI+ is not connected; `g1` → 200 | Stage 2B |
| P5 | Language: unsupported → 400; account A `hi` (when supported) does not affect account B | Stage 2B |
| P6 | Optimistic concurrency: a stale version → 409 with current values | Stage 2B |
| P7 | Account deletion cascade removes the row; deactivation keeps it | Stage 2B (lifecycle) |
| P8 | Client A→B switch: B shows its own or default values, never A's; signed-out screen shows guest defaults | Customer unit + browser |
| P9 | Migration copies only for the same last account; legacy keys always deleted | Customer unit |
| P10 | Accessibility text size survives sign-out and account switch | Browser |
| P11 | Offline cache (if enabled) is removed on every release; absent when F2 is disabled | Customer unit |

## 9. Pending decisions

| # | Decision |
|---|---|
| D5a-impl | Confirm the new table (vs extending an existing one), rate limit, and whether the offline cache is enabled |
| D5b | Visual approval for the clear-local-data and "reset my appearance" controls |
| D5c | Retention of preferences for deactivated accounts beyond the 30-day window (proposed: until final deletion) |
| D5e | Supported UI-language list and the default fallback (proposed `en`) |
