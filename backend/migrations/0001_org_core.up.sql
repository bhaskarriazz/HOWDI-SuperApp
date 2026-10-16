-- 0001_org_core (up): the six Organisation OS tables, all inside the dedicated `howdi_org` schema.
-- Applied by backend/scripts/migrate.cjs as howdi_org_owner. Creates nothing outside `howdi_org`; touches no existing table.
-- user ids reference HOWDI accounts (users.id) by value only — deliberately no foreign key into the existing `users`
-- table, so this migration needs no privilege on, and makes no change to, any existing table.

CREATE TABLE howdi_org.howdi_org_tenants (
  id                  BIGSERIAL PRIMARY KEY,
  public_code         VARCHAR(16)  NOT NULL UNIQUE CHECK (public_code ~ '^ORG-[A-Z2-7]{6}$'),
  kind                VARCHAR(16)  NOT NULL CHECK (kind IN ('store', 'school', 'college', 'startup', 'other')),
  display_name        VARCHAR(120) NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 120),
  status              VARCHAR(24)  NOT NULL DEFAULT 'applied' CHECK (status IN (
                        'applied', 'under_verification', 'correction_requested', 'approved', 'rejected',
                        'provisioned', 'handed_over', 'active', 'suspended', 'closing', 'closed')),
  created_by_user_id  BIGINT       NOT NULL CHECK (created_by_user_id > 0),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX howdi_org_tenants_status_idx ON howdi_org.howdi_org_tenants (status, created_at);
CREATE INDEX howdi_org_tenants_creator_idx ON howdi_org.howdi_org_tenants (created_by_user_id);

CREATE TABLE howdi_org.howdi_org_capabilities (
  code         VARCHAR(48)  PRIMARY KEY CHECK (code ~ '^[a-z]+(\.[a-z_]+)+$'),
  description  VARCHAR(200) NOT NULL
);

CREATE TABLE howdi_org.howdi_org_role_bundles (
  id           BIGSERIAL PRIMARY KEY,
  tenant_kind  VARCHAR(16) NOT NULL CHECK (tenant_kind IN ('store', 'school', 'college', 'startup', 'other')),
  code         VARCHAR(32) NOT NULL CHECK (code ~ '^[a-z][a-z_]{1,31}$'),
  label        VARCHAR(60) NOT NULL,
  UNIQUE (tenant_kind, code)
);

CREATE TABLE howdi_org.howdi_org_bundle_capabilities (
  bundle_id   BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_role_bundles (id) ON DELETE CASCADE,
  capability  VARCHAR(48) NOT NULL REFERENCES howdi_org.howdi_org_capabilities (code),
  PRIMARY KEY (bundle_id, capability)
);

CREATE TABLE howdi_org.howdi_org_memberships (
  id                  BIGSERIAL PRIMARY KEY,
  tenant_id           BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  user_id             BIGINT      NOT NULL CHECK (user_id > 0),
  bundle_id           BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_role_bundles (id),
  status              VARCHAR(12) NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'suspended', 'ended')),
  invited_by_user_id  BIGINT      CHECK (invited_by_user_id IS NULL OR invited_by_user_id > 0),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at            TIMESTAMPTZ,
  UNIQUE (tenant_id, user_id, bundle_id),
  CHECK ((status = 'ended') = (ended_at IS NOT NULL))
);
CREATE INDEX howdi_org_memberships_user_idx ON howdi_org.howdi_org_memberships (user_id, status);
CREATE INDEX howdi_org_memberships_tenant_idx ON howdi_org.howdi_org_memberships (tenant_id, status);

CREATE TABLE howdi_org.howdi_org_audit_events (
  id             BIGSERIAL PRIMARY KEY,
  tenant_id      BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  seq            BIGINT       NOT NULL CHECK (seq > 0),
  actor_kind     VARCHAR(16)  NOT NULL CHECK (actor_kind IN ('member', 'howdi_admin', 'system')),
  actor_user_id  BIGINT       CHECK (actor_user_id IS NULL OR actor_user_id > 0),
  actor_admin    VARCHAR(80),
  action         VARCHAR(64)  NOT NULL CHECK (action ~ '^[a-z]+(\.[a-z_]+)+$'),
  subject_type   VARCHAR(32)  NOT NULL,
  subject_ref    VARCHAR(64)  NOT NULL,
  detail         JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_at     TIMESTAMPTZ  NOT NULL,
  content_hash   BYTEA        NOT NULL CHECK (octet_length(content_hash) = 32),
  prev_hash      BYTEA        NOT NULL CHECK (octet_length(prev_hash) = 32),
  hash           BYTEA        NOT NULL CHECK (octet_length(hash) = 32),
  UNIQUE (tenant_id, seq),
  CHECK ((actor_kind = 'howdi_admin') = (actor_admin IS NOT NULL))
);
CREATE INDEX howdi_org_audit_idem_idx ON howdi_org.howdi_org_audit_events (tenant_id, (detail ->> 'idempotency_key'))
  WHERE detail ? 'idempotency_key';

-- A membership's role bundle must belong to the same kind of organisation as its tenant.
CREATE FUNCTION howdi_org.check_membership_bundle_kind() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM howdi_org.howdi_org_role_bundles b
    JOIN howdi_org.howdi_org_tenants t ON t.kind = b.tenant_kind
    WHERE b.id = NEW.bundle_id AND t.id = NEW.tenant_id
  ) THEN
    RAISE EXCEPTION 'role bundle does not match organisation kind' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER howdi_org_memberships_bundle_kind
  BEFORE INSERT OR UPDATE OF bundle_id, tenant_id ON howdi_org.howdi_org_memberships
  FOR EACH ROW EXECUTE FUNCTION howdi_org.check_membership_bundle_kind();
