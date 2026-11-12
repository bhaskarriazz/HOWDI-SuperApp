# Q004 Home, Shop wishlist and Offers runtime ACL correction

`backend/schema/preview/q004-home-shop-offers-acl.up.sql` applies additive, column-limited privileges to the existing `howdi_b0_preview` objects, guarded for `howdi_b0_dba` and `howdi_b0_runtime`. It changes no table, data, owner, row-security policy, schema permission, or migration ledger. `0036` remains HOLD. The paired `.down.sql` revokes exactly these grants.

The wishlist routes derive the user ID from the authenticated customer session and predicate every list/add/remove query on that ID. The correction grants only the columns used by those queries, including `updated_at` for the idempotent upsert; it does not allow changing `user_id` on existing rows. Cross-account protection continues to be enforced by the session guard and SQL predicates because the existing table has no RLS policy.

Offers are read-only catalog records to customers. The runtime receives only the selected offer and targeting columns, SELECT on the target-rule columns used by the personalized query, and INSERT on the impression event fields plus sequence USAGE for the existing tracking endpoint. It receives no write access to offer definitions or targeting rules.

Home reads the daily quote ID/text/author and Vibes block-list IDs. Those read-only columns are granted so the module can return its intended section states. `MONEY_DISABLED=true`, private Cloudflare Access, and the non-superuser runtime role are unchanged.
