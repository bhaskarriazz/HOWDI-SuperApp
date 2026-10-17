'use strict';

async function ensureOrganizationSchema(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS organizations (
    id BIGSERIAL PRIMARY KEY,
    organization_key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (lifecycle_status IN ('ACTIVE','SUSPENDED','CLOSED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await db.query(`CREATE TABLE IF NOT EXISTS organization_membership_episodes (
    id BIGSERIAL PRIMARY KEY, organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lifecycle_status TEXT NOT NULL DEFAULT 'INVITED' CHECK (lifecycle_status IN ('INVITED','ACTIVE','SUSPENDED','REVOKED')),
    effective_from TIMESTAMPTZ NOT NULL DEFAULT now(), effective_to TIMESTAMPTZ, revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), CHECK (effective_to IS NULL OR effective_to >= effective_from)
  )`);
  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS organization_membership_one_current ON organization_membership_episodes(organization_id,user_id) WHERE effective_to IS NULL AND lifecycle_status IN ('INVITED','ACTIVE','SUSPENDED')`);
  await db.query(`CREATE INDEX IF NOT EXISTS organization_membership_user_active ON organization_membership_episodes(user_id,organization_id) WHERE lifecycle_status='ACTIVE' AND effective_to IS NULL`);
  await db.query(`CREATE TABLE IF NOT EXISTS organization_roles (id BIGSERIAL PRIMARY KEY, organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE, role_key TEXT NOT NULL, display_name TEXT NOT NULL, lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (lifecycle_status IN ('ACTIVE','REVOKED')), UNIQUE(organization_id,role_key))`);
  await db.query(`CREATE TABLE IF NOT EXISTS organization_permissions (id BIGSERIAL PRIMARY KEY, permission_key TEXT NOT NULL UNIQUE)`);
  await db.query(`CREATE TABLE IF NOT EXISTS organization_role_permissions (role_id BIGINT NOT NULL REFERENCES organization_roles(id) ON DELETE CASCADE, permission_id BIGINT NOT NULL REFERENCES organization_permissions(id) ON DELETE CASCADE, PRIMARY KEY(role_id,permission_id))`);
  await db.query(`CREATE TABLE IF NOT EXISTS organization_membership_roles (membership_id BIGINT NOT NULL REFERENCES organization_membership_episodes(id) ON DELETE CASCADE, role_id BIGINT NOT NULL REFERENCES organization_roles(id) ON DELETE CASCADE, lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (lifecycle_status IN ('ACTIVE','REVOKED')), PRIMARY KEY(membership_id,role_id))`);
  await db.query(`CREATE TABLE IF NOT EXISTS session_contexts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), session_id BIGINT NOT NULL UNIQUE REFERENCES user_sessions(id) ON DELETE CASCADE, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, organization_id BIGINT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE, selected_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ, UNIQUE(session_id,user_id))`);
  await db.query(`CREATE INDEX IF NOT EXISTS session_contexts_user_idx ON session_contexts(user_id,organization_id)`);
  return true;
}

module.exports = { ensureOrganizationSchema };
