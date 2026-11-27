"use strict";

const GOOGLE_PROVIDER = "google";
const GOOGLE_ISSUER = "https://accounts.google.com";
const IDENTITY_TABLE = "customer_auth_identities";

function identityError(code, statusCode, message) {
  return Object.assign(new Error(message), { code, statusCode });
}

function validSubject(subject) {
  return typeof subject === "string" && subject.length > 0 && subject.length <= 255 && !/[\u0000-\u001f\u007f]/.test(subject);
}

function validSessionId(sessionId) {
  return typeof sessionId === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sessionId);
}

function validUserId(userId) {
  if (typeof userId === "number") return Number.isSafeInteger(userId) && userId > 0;
  if (typeof userId !== "string" || !/^[1-9][0-9]*$/.test(userId)) return false;
  try { return BigInt(userId) <= 9223372036854775807n; } catch { return false; }
}

async function hasGoogleIdentitySchema(pool) {
  if (!pool || typeof pool.query !== "function") return false;
  try {
    const result = await pool.query("SELECT to_regclass('public.customer_auth_identities') AS relation");
    return Boolean(result.rows?.[0]?.relation);
  } catch {
    return false;
  }
}

async function findGoogleIdentity(queryable, subject) {
  if (!validSubject(subject)) throw identityError("GOOGLE_IDENTITY_INVALID", 401, "Google identity is invalid.");
  const result = await queryable.query(
    `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.account_status,
            u.account_type_id, UPPER(TRIM(COALESCE(at.code, ''))) AS account_type_code,
            u.howdi_id, u.master_id
       FROM customer_auth_identities i
       JOIN users u ON u.id = i.user_id
       LEFT JOIN account_types at ON at.id = u.account_type_id
      WHERE i.provider = $1 AND i.issuer = $2 AND i.subject = $3
      LIMIT 1`,
    [GOOGLE_PROVIDER, GOOGLE_ISSUER, subject]
  );
  return result.rows?.[0] || null;
}

async function insertGoogleIdentity(client, userId, subject) {
  if (!validSubject(subject)) throw identityError("GOOGLE_IDENTITY_INVALID", 401, "Google identity is invalid.");
  const result = await client.query(
    `INSERT INTO customer_auth_identities (user_id, provider, issuer, subject)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING
     RETURNING user_id`,
    [userId, GOOGLE_PROVIDER, GOOGLE_ISSUER, subject]
  );
  if (result.rows?.length !== 1) {
    throw identityError("GOOGLE_IDENTITY_CONFLICT", 409, "This Google account is already linked.");
  }
}

async function linkGoogleIdentity(pool, { userId, sessionId, subject }) {
  if (!validUserId(userId) || !validSessionId(sessionId) || !validSubject(subject)) {
    throw identityError("GOOGLE_LINK_INVALID", 400, "Google account linking request is invalid.");
  }
  if (!(await hasGoogleIdentitySchema(pool))) {
    throw identityError("GOOGLE_IDENTITY_STORAGE_UNAVAILABLE", 503, "Google account linking is not initialized.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const session = await client.query(
      `SELECT s.id, UPPER(TRIM(COALESCE(at.code, ''))) AS account_type_code
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN account_types at ON at.id = u.account_type_id
        WHERE s.id = $1 AND s.user_id = $2 AND s.is_active = TRUE AND s.expires_at > NOW()
          AND u.is_active IS TRUE AND UPPER(TRIM(COALESCE(u.account_status, ''))) = 'ACTIVE'
        FOR UPDATE OF s, u`,
      [sessionId, userId]
    );
    if (!session.rows?.length) {
      throw identityError("GOOGLE_LINK_SESSION_EXPIRED", 401, "Sign in again before linking Google.");
    }
    if (String(session.rows[0].account_type_code || "").trim().toUpperCase() !== "CUSTOMER") {
      throw identityError("CUSTOMER_ACCOUNT_REQUIRED", 403, "Google linking is available only for Customer accounts.");
    }

    const bySubject = await client.query(
      `SELECT user_id FROM customer_auth_identities
        WHERE provider = $1 AND issuer = $2 AND subject = $3 FOR UPDATE`,
      [GOOGLE_PROVIDER, GOOGLE_ISSUER, subject]
    );
    if (bySubject.rows?.length) {
      if (String(bySubject.rows[0].user_id) !== String(userId)) {
        throw identityError("GOOGLE_IDENTITY_ALREADY_LINKED", 409, "This Google account is linked to another HOWDI account.");
      }
      await client.query("COMMIT");
      return { linked: true, alreadyLinked: true };
    }

    const providerForUser = await client.query(
      `SELECT subject FROM customer_auth_identities
        WHERE user_id = $1 AND provider = $2 AND issuer = $3 FOR UPDATE`,
      [userId, GOOGLE_PROVIDER, GOOGLE_ISSUER]
    );
    if (providerForUser.rows?.length) {
      throw identityError("GOOGLE_PROVIDER_ALREADY_LINKED", 409, "A Google account is already linked to this HOWDI account.");
    }

    await insertGoogleIdentity(client, userId, subject);
    try {
      await client.query(
        `INSERT INTO user_security_events (user_id, event_type, event_message, created_at)
         VALUES ($1, 'GOOGLE_PROVIDER_LINKED', 'Google provider identity linked', NOW())`,
        [userId]
      );
    } catch {
      throw identityError("GOOGLE_IDENTITY_AUDIT_UNAVAILABLE", 503, "Google account linking is temporarily unavailable.");
    }
    await client.query("COMMIT");
    return { linked: true, alreadyLinked: false };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  GOOGLE_PROVIDER,
  GOOGLE_ISSUER,
  IDENTITY_TABLE,
  validSubject,
  validSessionId,
  validUserId,
  hasGoogleIdentitySchema,
  findGoogleIdentity,
  insertGoogleIdentity,
  linkGoogleIdentity,
};
