# ENG-ACT-01 — existing verification

Source: 4c159706588ca5e082a5c1417e4a72c42456af3a.
Three focused tests passed in apps/customer/tests/private-social-activity.test.mjs.
The Chromium component fixture used a synthetic transport and tested data shaping, sessions, abort behavior and native route callbacks. The Customer build passed with the existing bundle size advisory. The source commit remains the head of its own review branch.

The existing session-authenticated GET /api/connect/profile-content scopes own posts by session user. Saved content also uses current visibility checks for blocking, audience and subscribers. The child consumes only safe public routes and clears prior data through session-key remount and abort. Antigravity must bind transport to the authoritative session and route opens through permission-checking native detail. Live authenticated mount acceptance remains pending.

This slice covers recent owned published posts and saves, filtered by the original post creation date. Likes, replies, timestamps of save events and independent history deletion require a verified activity API.
