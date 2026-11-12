# Q004 Home orders panel runtime ACL

The authenticated Home desktop/tablet panel reads `/api/v8/activity/timeline?limit=8`. `HomeWide` uses the endpoint's status to distinguish a successful empty list from an unavailable request. The timeline performs independent, read-only reads for orders, refunds, bookings, rides, learning, roles, and sign-ins; each domain query is scoped to the session-derived user ID.

The runtime audit on `howdi_b0_preview` found missing column-level SELECT on `orders`, `order_items`, `order_shipments`, `payment_refunds`, and the public-reference columns in `howdi_v8_refs2`. Live read-only probing with `howdi_b0_runtime` and synthetic id `0` returned HTTP 200 with `partial: true`; `orders`, `refunds`, and `bookings` sources logged PostgreSQL `42501`, while rides, learning, roles, and logins succeeded. This probe reads no real user's rows.

`backend/schema/preview/q004-home-orders-timeline-acl.up.sql` grants only the referenced read columns and is reversible through its paired `.down.sql`. It performs no DDL or data changes and does not alter RLS, schema permissions, ownership, roles, or migration ledgers. Migration `0036` remains HOLD; `MONEY_DISABLED=true` and private Cloudflare Access are unchanged.
