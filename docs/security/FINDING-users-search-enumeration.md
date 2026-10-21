# Finding — `/api/users/search` and `/api/users/mention-search` (recorded 21 Oct 2026) — **CORRECTED 21 Oct 2026 (founder P1 direction)**

**Correction:** both routes now require a signed-in session (401 otherwise); match display name or public @handle only (never email, phone or HOWDI ID); need ≥2 characters (wildcards escaped); honour `mention_permission` (only EVERYONE) and profile blocks; exclude the caller; and return only `public_username`, `handle`, `howdi_id` (= the public @handle, kept for the old client) and `full_name` — no internal id, role, email, phone or HOWDI identity id. The legacy Shop-comment @picker now sends the session header. 34 checks in `backend/tests/connect-messaging-pg`. Original finding follows.


**Routes:** `GET /api/users/search`, `GET /api/users/mention-search` (`backend/server.js`, one shared handler, search "Users" block before HEALTH).
**Observed on a disposable database (suite `backend/tests/connect-messaging-pg`):**
- **No login required** — a signed-out request returns HTTP 200.
- The response contains only `id`, `full_name`, `howdi_id`, `role`. It does **not** return email or phone (the earlier report that it returns them is not borne out by the code or the test).
- The **query matches against `email` and `phone`** (and name/howdi_id). So anyone, signed out, can type a full or partial email/phone and learn whether it belongs to a HOWDI account, plus that user's internal `id`, name, HOWDI ID and role — an account-enumeration / contact-confirmation oracle. Up to 20 rows, empty `q` lists users.
- Reachable by ordinary users (and anonymous callers); not admin-gated.
**Severity:** P1 privacy (enumeration of registered emails/phones and internal ids; no credential or message exposure).
**Recommended fix (separate approved task):** require a customer session; drop email/phone from the WHERE clause (match name/@handle only); return public handle instead of internal `id`; rate-limit; keep the messaging people search (`/api/search?type=people`) which already returns no email/phone (verified).
**Not used by this work:** tagging/mentions must not use this route.
