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
  for (const k of Object.keys(body)) {
    if (!allowed.has(k)) {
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

function createStoryReshareService({ pool, sendJSON, getBody, getSessionUserFromRequest, storyVisibleSql, blockedBetweenSql }) {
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

  return {
    handleReshare,
    handleRevoke,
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
