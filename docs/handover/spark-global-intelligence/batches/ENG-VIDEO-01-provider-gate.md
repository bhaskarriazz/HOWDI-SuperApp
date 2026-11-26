# ENG-VIDEO-01 — Trending Videos provider gate

**Status: BLOCKED — no provider-backed implementation in this branch.**

The Spark internal **Videos** entry remains disabled. No synthetic thumbnails, headlines, creator names, view counts or provider-success states are shown.

## Source review

- `docs/HOWDI-MASTER-ROOT-MAP.md:413` says a video provider is infrastructure work and the feature is not complete until one is connected.
- `apps/customer/src/v8/learn/LessonPlayer.jsx` has course lesson embeds. It is not an official Spark discovery/search API and does not supply a regional trending feed.
- This branch has no verified official provider client, authenticated provider contract, or approved commercial-terms/caching/quota record for Spark Videos.

## Required dependency before implementation

Antigravity/provider owner must supply the approved official API and embed contract, managed credentials/configuration, permitted metadata and thumbnail fields, country/language filters, attribution requirements, quota and billing limits, caching/retention rules, and an embed-only URL policy. Provider results must be permission/age/moderation safe. Playback must use the provider's official embedded player; HOWDI must not proxy, download, or rehost third-party streams.

Once that contract is available, CW2 can implement the thumbnail-first discovery consumer without changing the main dock or enabling Music. Until then, the accurate state is **unavailable**, not a sample video page.
