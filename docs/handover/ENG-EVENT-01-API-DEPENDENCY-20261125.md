# ENG-EVENT-01 — Connect Community Events dependency

Status: blocked on the authenticated Connect Community Events contract. Reviewed Antigravity's Monday integration at 8a48ce9013bed1427ec148b1823fd84c34d54526 and the Codex backend follow-up at 4a8c01133797c56a477c35489cf4c08daa6f5b6a. The existing Connect Spaces Events tab reports unavailable. No authenticated Connect Community event list/detail and RSVP lifecycle contract was found on those refs.

The organisation event lookup/join/leave routes operate on organisation event codes and permission checks. The Vibe commerce Live RSVP applies to Live rooms. It supplies a GOING write with Live access checks, rather than a Community event RSVP lifecycle. The creator community event table declaration has no verified Connect Community HTTP handlers on these refs. None of these is a suitable replacement for Connect Community Events.

## Required Codex Main contract

- Authenticated, community-scoped event list and detail. Define opaque public event references, pagination, event status and server time, and recheck active membership, community visibility, moderation and block permissions on every read.
- Authenticated create/change/withdraw RSVP with the active session as the actor. Define allowed transitions, cutoff and cancellation behavior, and a durable owner-scoped response with retry semantics. Read back the viewer's own response and explicit permission flags. Specify any consented attendee visibility separately and expose only authorized public data.
- Specify authoritative start/end/cancellation and expiry behavior. Album access additionally needs separate attendee/media authorization, invite visibility, moderation, and server enforcement of the documented 30-day expiry policy. Reminder dispatch and calendar integration need their own accepted contracts.

Antigravity retains the current Events tab and shared routing. Before implementation, supply the exact methods, parameters, response/error fields, and an accepted authenticated test target for membership changes, revoked access, privacy, moderation, cancellation and expiry. No runtime or functional tests apply to this dependency record.
