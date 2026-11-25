# SHIST-01 private social activity handoff

The read-only backend module is wired to the Customer dispatcher with a hard serving hold. The exact path returns 503 without resolving sessions or querying history while held. No new table, migration, history writer or view tracker is required for this slice.

## Source coverage

| Activity | Source | Scope |
| --- | --- | --- |
| Authored | `howdi_community_posts.user_id` and `created_at` | Currently published plain Posts and Articles |
| Liked | `howdi_community_reactions` scoped to the viewer and `reaction='LIKE'` | Current Like disappears after the normal unlike action |
| Saved | `howdi_connect_post_saves` scoped to the viewer | Current Save disappears after the normal unsave action |
| Comments and replies | `howdi_community_comments` and its lifecycle checks | Held while comment schema availability, parent visibility and exact safe thread navigation are verified |
| Reposts and quotes | `howdi_connect_reposts`, legacy `howdi_connect_quotes`, and `howdi_community_posts.parent_post_id` | Held until wrapper/source mapping and independent source visibility are reconciled |
| Watched Vibes | Existing playback records | Excluded. An activity projection requires separate explicit consent and privacy controls. |

The three implemented rows describe actions that still exist and whose targets still pass the normal Connect audience, private-profile and block rules. They exclude unpublished, deleted, inactive-author and subscriber-only content, wrappers, and records without an existing typed public key. The query reads the supported rows from their original tables and records no access history.

## API contract

When approved and mounted, `GET /api/v8/me/social-activity?limit=15&cursor=...` accepts only `limit` (1–30) and a previously returned cursor. Send the active Customer Bearer session. The server derives the actor. Direct account selectors are rejected.

Success `200` returns `{status:"success",items:[{action,occurredAt,targetType,targetRef}],nextCursor,historyWindowDays:30}`. Actions are `authored`, `liked` and `saved`. Targets are `post` or `article` with a corresponding `PST-` or `ART-` key. There are no user IDs, raw row IDs, text excerpts, media URLs or author fields. The encrypted cursor binds to the active account, native Customer session and original page window. A new session, including same-account reauthentication, starts at page one. It expires after 30 minutes.

Open an item through the existing `GET /api/connect/posts/by-code/:targetRef` using the current session. That handler performs fresh authorization. Treat its `404` as unavailable and refresh the list. Add no media fallback or copied post data. Discard old responses, items and cursor synchronously on account switch or logout and cancel pending browser requests where supported.

| Status | Error |
| --- | --- |
| 401 | `SIGN_IN_REQUIRED` |
| 400 | `INVALID_SOCIAL_HISTORY_PARAMETER`, `INVALID_SOCIAL_HISTORY_CURSOR` |
| 405 | `METHOD_NOT_ALLOWED` |
| 410 | `SOCIAL_HISTORY_CURSOR_EXPIRED` |
| 503 | `SOCIAL_HISTORY_UNAVAILABLE` |

Serving dispatch uses the existing Customer Bearer resolver in lookup-only mode, so these reads skip last-seen writes and compatibility hash upgrades. It rechecks the same account and native session before responding. Eligibility uses the current Connect audience, bilateral block and private-profile predicate with no draft access. The configured protected HOWDI_HOME_CURSOR_KEY supplies cursor material in a separate cryptographic domain. There is no generated development fallback. The history query uses a read-only transaction with a fixed search path, bounded locks and bounded statement time. Keep the literal serving hold in place. For authorized disposable acceptance only, a separate locally bound test host may instantiate the same module with an attested disposable enable predicate and its own protected cursor key. Environment settings alone cannot lift the serving hold.

## Retention and deletion gate

The proposed 30-day display window only bounds this query. It deletes no existing records. Normal post deletion, unlike and unsave change the actual Connect objects or actions and remove those rows from the projection. There is no independent clear-history operation. Product and privacy owners must define whether clearing should hide actions independently of their original post, Like or Save, and how long to retain any suppression record. That decision needs its own data contract and approval before implementing a separate ledger or deletion behavior. Keep the UI unavailable where it promises history clearing or broader action coverage.

## Verification gate

Before mounting, use an explicitly authorized disposable database and restricted runtime identity. Verify the refs and all source table permissions read-only. Review query plans for the three owner and date range selections on representative counts. Existing indexes may need a separately reviewed owner/date proposal. Verify native Account A/B listing, source access revocation by block/unfollow or privacy change, deletion/unlike/unsave, independent typed-link denial, logout or revocation while a request is in flight, same-account reauthentication, and old-cursor rejection. Independently verify the serving hold returns 503 without a session- or history-table probe. Capture results through the real Customer HTTP routes and record the disposable identity before any fixtures. Source and isolated unit verification use `node --test --test-timeout=30000 backend/tests/private-social-history.test.cjs`.
