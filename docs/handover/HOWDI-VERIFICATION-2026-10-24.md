# HOWDI verification addendum (24 Oct 2026, read-only, HEAD 824764f)

## Signed-in Zen V2 colour palette (browser, Chromium, real session via OTP sign-in)
| Surface | html | body / #root | header |
|---|---|---|---|
| Home, 390 px | #f5f0e5 (cream) | #f6f9ff (blue-white) | rgba(255,255,255,.98) |
| Home, 1440 px | #f5f0e5 | #f6f9ff | #fffefa |

Finding: the cream/green palette from App.css is set on `<html>` only. Every signed-in screen content area renders on #f6f9ff. The cream value is not visible on the Zen V2 surfaces. No Zen V2 surface uses the cream palette in this build.

## Six legacy keys
- Static route table (`v8/zen/zenRoutes.js`, `routeAccountTab`): `settings` -> Zen G12 (renders "Appearance & accessibility"). `connect`, `communities`, `subscriptions`, `requests`, `classic` have no explicit Zen case and fall back to G06 (Overview). Other routes are explicit (see below).
- Browser: a cold load of `#zen=<ID>` did not reach the requested screen (all IDs landed on Connect). In-page hash navigation shows stale content (screens repeat the prior heading). Deep-link routing is therefore NOT verified by browser in this session.
- Legacy UI (`?legacy=1`): sign-in screen renders. The My HOWDI legacy panel was not reached in this session; the legacy nav list is static evidence only.

## Legacy My HOWDI nav keys
All 15 keys in the legacy workspace nav (overview, roles, addresses, payments, shopping, orders, wishlist, shopping-cart, wallet, rewards, cashback, subscription, settings, security, support) have an explicit `routeAccountTab` case. Routing is verified statically; rendered parity is not.

## Legacy names with no Zen route
referrals, membership, messages, offers, gifts, feedback, communities, connect, requests, subscriptions, classic. Zen V2 has partial traces (for example "Membership requests" in ORG009, "Offers didn't load" in an offers component, "Feedback for Asha" in a row) but no dedicated route. Treat as LEGACY-ONLY or UNRESOLVED, not as Zen functionality.

## Not verified
- Runtime rendering of the six legacy keys in legacy and Zen modes.
- Full-page visual parity of the palette on the signed-in Zen Home beyond the two measured viewports.
- Any functionality, since no feature test was run in this addendum.
