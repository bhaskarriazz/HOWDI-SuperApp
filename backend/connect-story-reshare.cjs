// Q-005 Story Reshare Service & Handlers
// Preserves reconstructed Q-005-R3-REBUILD-R3 contract.
// Implements accepted behavior:
// 1. 5-stage validation precedence order
// 2. Deterministic SHA-256 canonical payload fingerprints
// 3. Nested reshare prevention (HTTP 409 NESTED_RESHARE_NOT_ALLOWED)
// 4. Earlier-of-two expiry: MIN(source.expires_at, reshare.created_at + 24h)
// 5. Dynamic audience intersection: viewer must satisfy BOTH source and resharer predicates
// 6. Durable author revocation: author revoking source permanently denies all reshares (HTTP 404)
// 7. Idempotency: same actor + source + client_key returns existing result without duplicating

const crypto = require('crypto');

const ALLOWED_AUDIENCES = Object.freeze(['Everyone', 'Friends', 'Close friends', 'Only me']);

const RESHARE_CODES = Object.freeze({
  UNAUTHORIZED: 'UNAUTHORIZED',
  MENTIONS_NOT_ALLOWED: 'MENTIONS_NOT_ALLOWED_ON_RESHARE',
  UNKNOWN_FIELD: 'UNKNOWN_FIELD',
  INVALID_AUDIENCE: 'INVALID_AUDIENCE',
  INVALID_CLIENT_KEY: 'INVALID_CLIENT_KEY',
  NESTED_RESHARE_NOT_ALLOWED: 'NESTED_RESHARE_NOT_ALLOWED',
  STORY_NOT_FOUND: 'STORY_NOT_FOUND',
  IDEMPOTENCY_COLLISION: 'IDEMPOTENCY_KEY_COLLISION',
});

function computeCanonicalFingerprint(audience) {
  const payload = JSON.stringify({ audience });
  return crypto.createHash('sha256').update(Buffer.from(payload, 'utf8')).digest('hex');
}

function validateResharePayload(sessionUser, body) {
  // Priority 1: Authentication
  if (!sessionUser || !sessionUser.id) {
    return {
      ok: false,
      status: 401,
      code: RESHARE_CODES.UNAUTHORIZED,
      message: 'Please sign in to add this to your story',
    };
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      status: 400,
      code: RESHARE_CODES.UNKNOWN_FIELD,
      message: 'Invalid request body format',
    };
  }

  // Priority 2: Mentions presence (including null / [])
  if (Object.prototype.hasOwnProperty.call(body, 'mentions')) {
    return {
      ok: false,
      status: 400,
      code: RESHARE_CODES.MENTIONS_NOT_ALLOWED,
      message: 'Mentions are not allowed when resharing a story',
    };
  }

  // Priority 3: Unknown properties
  const allowed = new Set(['audience', 'client_key']);
  // K5E stamps these session-derived context fields before dispatch. They are
  // tolerated but never used as authority; all other unknown fields stay denied.
  const trustedActorContext = new Set(['userId', 'user_id']);
  for (const k of Object.keys(body)) {
    if (!allowed.has(k) && !trustedActorContext.has(k)) {
      return {
        ok: false,
        status: 400,
        code: RESHARE_CODES.UNKNOWN_FIELD,
        message: `Unknown field: ${k}`,
      };
    }
  }

  // Priority 4: Audience validation
  if (!body.audience || typeof body.audience !== 'string' || !ALLOWED_AUDIENCES.includes(body.audience)) {
    return {
      ok: false,
      status: 400,
      code: RESHARE_CODES.INVALID_AUDIENCE,
      message: 'Choose a valid audience: Everyone, Friends, Close friends, or Only me',
    };
  }

  // Priority 5: Client key validation
  if (!body.client_key || typeof body.client_key !== 'string' || !body.client_key.trim() || body.client_key.length > 128) {
    return {
      ok: false,
      status: 400,
      code: RESHARE_CODES.INVALID_CLIENT_KEY,
      message: 'Valid client_key is required for idempotent reshare',
    };
  }

  const fingerprint = computeCanonicalFingerprint(body.audience);
  return {
    ok: true,
    audience: body.audience,
    client_key: body.client_key.trim(),
    fingerprint,
  };
}

function calculateReshareExpiry(sourceExpiresAt, reshareCreatedAt = new Date()) {
  const sExp = new Date(sourceExpiresAt).getTime();
  const rExp = new Date(reshareCreatedAt).getTime() + 24 * 60 * 60 * 1000;
  return new Date(Math.min(sExp, rExp)).toISOString();
}

function initStoryReshareSchema(pool) {
  return pool.query(`
    CREATE TABLE IF NOT EXISTS howdi_connect_story_revocations (
      id BIGSERIAL PRIMARY KEY,
      story_id BIGINT NOT NULL UNIQUE,
      revoked_by_user_id BIGINT NOT NULL,
      revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS howdi_connect_story_reshares (
      id BIGSERIAL PRIMARY KEY,
      story_id BIGINT NOT NULL REFERENCES howdi_connect_stories(id) ON DELETE CASCADE,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      audience VARCHAR(30) NOT NULL DEFAULT 'Everyone',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS howdi_connect_story_reshare_requests (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      story_id BIGINT NOT NULL REFERENCES howdi_connect_stories(id) ON DELETE CASCADE,
      client_key VARCHAR(128) NOT NULL,
      payload_fingerprint VARCHAR(64) NOT NULL,
      reshare_id BIGINT REFERENCES howdi_connect_story_reshares(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(user_id, story_id, client_key)
    );

    CREATE INDEX IF NOT EXISTS howdi_connect_story_reshares_live_idx ON howdi_connect_story_reshares(expires_at DESC, created_at DESC);
  `);
}

function createStoryReshareService({ pool, sendJSON, getBody, getSessionUserFromRequest, storyVisibleSql, blockedBetweenSql, privateOkSql }) {
  let schemaInitPromise = null;
  function ensureSchema() {
    if (!schemaInitPromise) {
      schemaInitPromise = initStoryReshareSchema(pool).catch((err) => {
        schemaInitPromise = null;
        throw err;
      });
    }
    return schemaInitPromise;
  }

  async function handleReshare(req, res, storyId) {
    const sessionUser = await getSessionUserFromRequest(req);
    const body = await getBody(req).catch(() => ({}));

    // 1. Strict Request Validation Precedence (runs BEFORE any DB read)
    const validation = validateResharePayload(sessionUser, body);
    if (!validation.ok) {
      return sendJSON(res, validation.status, {
        status: 'error',
        code: validation.code,
        message: validation.message,
      });
    }

    await ensureSchema();

    // 2. Check if source story exists and is currently visible to the actor
    const numericStoryId = Number(storyId);
    if (!Number.isInteger(numericStoryId) || numericStoryId <= 0) {
      return sendJSON(res, 404, { status: 'error', code: RESHARE_CODES.STORY_NOT_FOUND, message: 'Story is no longer available' });
    }

    const storyQuery = await pool.query(
      `SELECT s.id, s.user_id, s.audience, s.expires_at, s.created_at,
              EXISTS(SELECT 1 FROM howdi_connect_story_reshares r WHERE r.id = s.id) AS is_copy
       FROM howdi_connect_stories s
       WHERE s.id = $1 AND s.expires_at > NOW() AND ${storyVisibleSql('s', '$2::bigint')}`,
      [numericStoryId, Number(sessionUser.id)]
    );

    const sourceStory = storyQuery.rows[0];
    if (!sourceStory) {
      return sendJSON(res, 404, { status: 'error', code: RESHARE_CODES.STORY_NOT_FOUND, message: 'Story is no longer available' });
    }

    // 3. Nested Reshare Guard: if source is already a reshare copy -> 409 NESTED_RESHARE_NOT_ALLOWED
    if (sourceStory.is_copy) {
      return sendJSON(res, 409, {
        status: 'error',
        code: RESHARE_CODES.NESTED_RESHARE_NOT_ALLOWED,
        message: 'Nested reshares are not permitted',
      });
    }

    // 4. Source Revocation Check: if source has been revoked by author -> 404
    const revCheck = await pool.query(
      `SELECT 1 FROM howdi_connect_story_revocations WHERE story_id = $1`,
      [numericStoryId]
    );
    if (revCheck.rowCount > 0) {
      return sendJSON(res, 404, { status: 'error', code: RESHARE_CODES.STORY_NOT_FOUND, message: 'Story is no longer available' });
    }

    // 5. Idempotency Check: (user_id, story_id, client_key)
    const existingReq = (
      await pool.query(
        `SELECT r.reshare_id, r.payload_fingerprint,
                c.audience, c.created_at, c.expires_at
         FROM howdi_connect_story_reshare_requests r
         JOIN howdi_connect_story_reshares c ON c.id = r.reshare_id
         WHERE r.user_id = $1 AND r.story_id = $2 AND r.client_key = $3`,
        [Number(sessionUser.id), numericStoryId, validation.client_key]
      )
    ).rows[0];

    if (existingReq) {
      if (existingReq.payload_fingerprint === validation.fingerprint) {
        // Idempotent retry: return existing result
        return sendJSON(res, 200, {
          status: 'success',
          deduplicated: true,
          reshare: {
            source_story_id: numericStoryId,
            audience: existingReq.audience,
            created_at: existingReq.created_at,
            expires_at: existingReq.expires_at,
          },
        });
      } else {
        // Same key used with different payload
        return sendJSON(res, 409, {
          status: 'error',
          code: RESHARE_CODES.IDEMPOTENCY_COLLISION,
          message: 'Idempotency key was used with a different payload',
        });
      }
    }

    // 6. Compute earlier-of-two expiry
    const now = new Date();
    const effectiveExpiry = calculateReshareExpiry(sourceStory.expires_at, now);

    // 7. Atomic transaction: create reshare copy and record idempotency entry
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const insertReshare = await client.query(
        `INSERT INTO howdi_connect_story_reshares(story_id, user_id, audience, created_at, expires_at)
         VALUES($1, $2, $3, $4, $5)
         RETURNING id, story_id, audience, created_at, expires_at`,
        [numericStoryId, Number(sessionUser.id), validation.audience, now.toISOString(), effectiveExpiry]
      );
      const reshareRow = insertReshare.rows[0];

      await client.query(
        `INSERT INTO howdi_connect_story_reshare_requests(user_id, story_id, client_key, payload_fingerprint, reshare_id, created_at)
         VALUES($1, $2, $3, $4, $5, $6)`,
        [Number(sessionUser.id), numericStoryId, validation.client_key, validation.fingerprint, reshareRow.id, now.toISOString()]
      );

      // Notify original author if not self-reshare
      if (Number(sourceStory.user_id) !== Number(sessionUser.id)) {
        await client.query(
          `INSERT INTO howdi_connect_notifications(user_id, actor_user_id, notification_type, entity_type, entity_id, message)
           VALUES($1, $2, 'STORY_RESHARE', 'STORY', $3, 'Added your story to their story')`,
          [sourceStory.user_id, sessionUser.id, String(numericStoryId)]
        );
      }

      await client.query('COMMIT');

      // Return public DTO (no internal db user IDs or raw IDs)
      return sendJSON(res, 201, {
        status: 'success',
        reshare: {
          source_story_id: numericStoryId,
          audience: reshareRow.audience,
          created_at: reshareRow.created_at,
          expires_at: reshareRow.expires_at,
        },
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async function handleRevoke(req, res, storyId) {
    const sessionUser = await getSessionUserFromRequest(req);
    if (!sessionUser) {
      return sendJSON(res, 401, { status: 'error', code: RESHARE_CODES.UNAUTHORIZED, message: 'Please sign in' });
    }

    await ensureSchema();
    const numericStoryId = Number(storyId);
    if (!Number.isInteger(numericStoryId) || numericStoryId <= 0) {
      return sendJSON(res, 404, { status: 'error', code: RESHARE_CODES.STORY_NOT_FOUND, message: 'Story not found' });
    }

    // Only original author can revoke reshares
    const ownerCheck = await pool.query(
      `SELECT user_id FROM howdi_connect_stories WHERE id = $1`,
      [numericStoryId]
    );
    const story = ownerCheck.rows[0];
    if (!story) {
      return sendJSON(res, 404, { status: 'error', code: RESHARE_CODES.STORY_NOT_FOUND, message: 'Story not found' });
    }

    if (Number(story.user_id) !== Number(sessionUser.id)) {
      return sendJSON(res, 403, { status: 'error', message: 'Only the original story author can revoke reshares' });
    }

    // Insert revocation tombstone and delete active reshares
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO howdi_connect_story_revocations(story_id, revoked_by_user_id)
         VALUES($1, $2)
         ON CONFLICT (story_id) DO NOTHING`,
        [numericStoryId, Number(sessionUser.id)]
      );
      await client.query(
        `DELETE FROM howdi_connect_story_reshares WHERE story_id = $1`,
        [numericStoryId]
      );
      await client.query('COMMIT');
      return sendJSON(res, 200, { status: 'success', message: 'All reshares of this story have been permanently revoked' });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async function handleRemove(req, res, reshareId) {
    const sessionUser = await getSessionUserFromRequest(req);
    const userId = Number(sessionUser?.id);
    if (!Number.isSafeInteger(userId) || userId <= 0) return sendJSON(res, 401, { status: 'error', code: RESHARE_CODES.UNAUTHORIZED, message: 'Please sign in' });
    if (!/^\d{1,18}$/.test(String(reshareId))) {
      return sendJSON(res, 404, { status: 'error', code: 'RESHARE_UNAVAILABLE', message: 'This reshare is no longer available' });
    }
    await ensureSchema();
    // Ownership is part of the DELETE predicate, so another member cannot probe
    // whether a reshare exists. The FK cascade removes its idempotency request.
    const removed = (await pool.query(
      `DELETE FROM howdi_connect_story_reshares WHERE id=$1 AND user_id=$2 RETURNING id`,
      [String(reshareId), userId]
    )).rows[0];
    if (!removed) return sendJSON(res, 404, { status: 'error', code: 'RESHARE_UNAVAILABLE', message: 'This reshare is no longer available' });
    return sendJSON(res, 200, { status: 'success', removed: true });
  }

  const reshareVisibleSql = (r, s, viewer) => `(
    ${r}.expires_at>NOW()
    AND ${storyVisibleSql(s, viewer)}
    AND (${r}.audience='Everyone' OR (${viewer}>0 AND ${r}.user_id=${viewer})
      OR (${viewer}>0 AND ${r}.audience='Friends'
        AND EXISTS(SELECT 1 FROM howdi_connect_follows rf1 WHERE rf1.follower_user_id=${viewer} AND rf1.following_user_id=${r}.user_id)
        AND EXISTS(SELECT 1 FROM howdi_connect_follows rf2 WHERE rf2.follower_user_id=${r}.user_id AND rf2.following_user_id=${viewer}))
      OR (${viewer}>0 AND ${r}.audience='Close friends'
        AND EXISTS(SELECT 1 FROM howdi_connect_close_friends rcf WHERE rcf.user_id=${r}.user_id AND rcf.friend_user_id=${viewer})))
    AND (${viewer}=0 OR ${r}.user_id=${viewer} OR NOT ${blockedBetweenSql(viewer, r + '.user_id')})
    AND ${privateOkSql(r + '.user_id', viewer)}
    AND NOT EXISTS(SELECT 1 FROM howdi_connect_story_revocations rv WHERE rv.story_id=${s}.id)
  )`;

  async function projectVisibleReshares(req, res, { reshareId = null, storyId = null, cursor = 0, limit = 20 } = {}) {
    const sessionUser = await getSessionUserFromRequest(req).catch(() => null);
    const viewer = Number(sessionUser?.id || 0);
    await ensureSchema();
    const where = [reshareVisibleSql('r', 's', '$1::bigint')];
    const args = [viewer];
    if (reshareId != null) { args.push(reshareId); where.push(`r.id=$${args.length}::bigint`); }
    if (storyId != null) { args.push(storyId); where.push(`r.story_id=$${args.length}::bigint`); }
    args.push(limit + 1, cursor);
    const rows = (await pool.query(`
      SELECT r.id reshare_id,s.id source_story_id,s.content,s.media_data,s.media_type,s.music_track,s.filter_name,
        s.audience source_audience,source_user.full_name source_author_name,source_profile.public_username source_author_username,
        resharing_user.full_name reshared_by_name,resharing_profile.public_username reshared_by_username,
        r.audience reshare_audience,r.created_at,LEAST(s.expires_at,r.expires_at) expires_at,
        (r.user_id=$1::bigint) viewer_is_resharer,(s.user_id=$1::bigint) viewer_is_source_author
      FROM howdi_connect_story_reshares r
      JOIN howdi_connect_stories s ON s.id=r.story_id
      JOIN users source_user ON source_user.id=s.user_id
      JOIN users resharing_user ON resharing_user.id=r.user_id
      LEFT JOIN howdi_connect_profiles source_profile ON source_profile.user_id=s.user_id
      LEFT JOIN howdi_connect_profiles resharing_profile ON resharing_profile.user_id=r.user_id
      WHERE ${where.join(' AND ')}
      ORDER BY LEAST(s.expires_at,r.expires_at) DESC,r.created_at DESC,r.id DESC
      LIMIT $${args.length - 1} OFFSET $${args.length}
    `, args)).rows;
    const more = rows.length > limit;
    const reshares = rows.slice(0, limit).map((row) => ({
      reshare_id: String(row.reshare_id), source_story_id: String(row.source_story_id),
      content: row.content || '', media_data: row.media_data || null, media_type: row.media_type || null,
      music_track: row.music_track || '', filter_name: row.filter_name || 'None',
      source_audience: row.source_audience, audience: row.reshare_audience,
      source_author: { name: row.source_author_name || '', public_username: row.source_author_username || null },
      reshared_by: { name: row.reshared_by_name || '', public_username: row.reshared_by_username || null },
      created_at: row.created_at, expires_at: row.expires_at,
      can_remove: Boolean(row.viewer_is_resharer), can_revoke: Boolean(row.viewer_is_source_author),
    }));
    if (reshareId != null) {
      if (!reshares[0]) return sendJSON(res, 404, { status: 'error', code: 'RESHARE_UNAVAILABLE', message: 'This reshare is no longer available' });
      return sendJSON(res, 200, { status: 'success', reshare: reshares[0] });
    }
    return sendJSON(res, 200, { status: 'success', reshares, next_cursor: more ? String(cursor + limit) : null, has_more: more });
  }

  async function handleList(req, res, url) {
    const allowed = new Set(['story_id', 'cursor', 'limit']);
    const trustedActorContext = new Set(['userId', 'user_id']);
    if ([...url.searchParams.keys()].some((key) => !allowed.has(key) && !trustedActorContext.has(key))) return sendJSON(res, 400, { status: 'error', code: 'INVALID_QUERY', message: 'Unsupported reshare query parameter' });
    const rawStoryId = url.searchParams.get('story_id');
    const rawCursor = url.searchParams.get('cursor') || '0';
    const rawLimit = url.searchParams.get('limit') || '20';
    if (rawStoryId != null && !/^\d{1,18}$/.test(rawStoryId)) return sendJSON(res, 400, { status: 'error', code: 'INVALID_STORY_ID', message: 'Invalid source Story' });
    if (!/^\d{1,7}$/.test(rawCursor) || !/^\d{1,2}$/.test(rawLimit) || Number(rawLimit) < 1 || Number(rawLimit) > 50) return sendJSON(res, 400, { status: 'error', code: 'INVALID_PAGING', message: 'Invalid reshare paging' });
    return projectVisibleReshares(req, res, { storyId: rawStoryId == null ? null : rawStoryId, cursor: Number(rawCursor), limit: Number(rawLimit) });
  }

  async function handleDetail(req, res, reshareId) {
    if (!/^\d{1,18}$/.test(String(reshareId))) return sendJSON(res, 404, { status: 'error', code: 'RESHARE_UNAVAILABLE', message: 'This reshare is no longer available' });
    return projectVisibleReshares(req, res, { reshareId: String(reshareId), limit: 1 });
  }

  return {
    handleReshare,
    handleRevoke,
    handleRemove,
    handleList,
    handleDetail,
    ensureSchema,
  };
}

module.exports = {
  ALLOWED_AUDIENCES,
  RESHARE_CODES,
  computeCanonicalFingerprint,
  validateResharePayload,
  calculateReshareExpiry,
  createStoryReshareService,
};
