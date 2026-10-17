'use strict';
async function ensureAuthSchema(db) {
  await db.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
  await db.query(`CREATE TABLE IF NOT EXISTS auth_federated_identities (provider TEXT NOT NULL, subject TEXT NOT NULL, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(provider,subject), UNIQUE(provider,user_id))`);
  await db.query(`CREATE TABLE IF NOT EXISTS auth_email_codes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT NOT NULL, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL, consumed_at TIMESTAMPTZ)`);
  await db.query('CREATE UNIQUE INDEX IF NOT EXISTS auth_email_one_live ON auth_email_codes(email) WHERE consumed_at IS NULL');
  await db.query(`CREATE TABLE IF NOT EXISTS auth_google_flows (flow_hash TEXT PRIMARY KEY, binding_hash TEXT NOT NULL, nonce TEXT NOT NULL, intent TEXT NOT NULL CHECK (intent IN ('login','link')), user_id BIGINT REFERENCES users(id) ON DELETE CASCADE, session_hash TEXT, attempts INTEGER NOT NULL DEFAULT 0, expires_at TIMESTAMPTZ NOT NULL, consumed_at TIMESTAMPTZ)`);
  await db.query(`CREATE TABLE IF NOT EXISTS auth_google_token_uses (token_hash TEXT PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL)`);
  await db.query(`CREATE TABLE IF NOT EXISTS auth_recovery_challenges (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, challenge_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL, consumed_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.query('CREATE UNIQUE INDEX IF NOT EXISTS auth_recovery_one_live ON auth_recovery_challenges(user_id) WHERE consumed_at IS NULL');
  return true;
}
module.exports = { ensureAuthSchema };
