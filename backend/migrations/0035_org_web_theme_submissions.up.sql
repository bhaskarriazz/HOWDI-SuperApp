-- 0035_org_web_theme_submissions (up): tenant-scoped, metadata-only theme submissions.
-- Submissions are immutable revisions. No user-provided HTML, scripts, CSS, asset upload, catalog publication,
-- checkout, domain or hosting action is represented by these records.
CREATE TABLE howdi_org.howdi_org_web_theme_submissions (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants(id),
  code VARCHAR(24) NOT NULL,
  series_code VARCHAR(24) NOT NULL,
  revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 50),
  created_by_user_id BIGINT NOT NULL,
  request_key VARCHAR(80) NOT NULL CHECK (request_key ~ '^[A-Za-z0-9._:-]{8,80}$'),
  payload_hash CHAR(64) NOT NULL CHECK (payload_hash ~ '^[a-f0-9]{64}$'),
  name VARCHAR(80) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  category VARCHAR(16) NOT NULL CHECK (category IN ('CREATOR','RETAIL','SERVICES','EDUCATION','STARTUP','FARM','HOSPITALITY','COMMUNITY')),
  summary VARCHAR(1000) NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 20 AND 1000),
  license_basis VARCHAR(12) NOT NULL CHECK (license_basis IN ('original','licensed')),
  rights_holder VARCHAR(120) NOT NULL DEFAULT '',
  source_reference VARCHAR(300) NOT NULL DEFAULT '',
  rights_declared BOOLEAN NOT NULL CHECK (rights_declared = TRUE),
  review_state VARCHAR(16) NOT NULL DEFAULT 'pending_review' CHECK (review_state = 'pending_review'),
  price_paise INTEGER NOT NULL DEFAULT 0 CHECK (price_paise = 0),
  supersedes_code VARCHAR(24),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT howdi_org_web_theme_submission_code_ck CHECK (code ~ '^THM-[A-F0-9]{20}$'),
  CONSTRAINT howdi_org_web_theme_submission_series_ck CHECK (series_code ~ '^THM-[A-F0-9]{20}$'),
  CONSTRAINT howdi_org_web_theme_submission_revision_ck CHECK (
    (revision = 1 AND code = series_code AND supersedes_code IS NULL)
    OR (revision > 1 AND code <> series_code AND supersedes_code IS NOT NULL)
  ),
  CONSTRAINT howdi_org_web_theme_submission_license_ck CHECK (
    license_basis <> 'licensed' OR (char_length(btrim(rights_holder)) > 0 AND char_length(btrim(source_reference)) > 0)
  ),
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, series_code, code),
  UNIQUE (tenant_id, series_code, revision),
  UNIQUE (tenant_id, created_by_user_id, request_key),
  FOREIGN KEY (tenant_id, series_code) REFERENCES howdi_org.howdi_org_web_theme_submissions(tenant_id, code),
  FOREIGN KEY (tenant_id, series_code, supersedes_code) REFERENCES howdi_org.howdi_org_web_theme_submissions(tenant_id, series_code, code)
);

CREATE TABLE howdi_org.howdi_org_web_theme_withdrawals (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  series_code VARCHAR(24) NOT NULL,
  submission_code VARCHAR(24) NOT NULL,
  actor_user_id BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, series_code),
  FOREIGN KEY (tenant_id, series_code) REFERENCES howdi_org.howdi_org_web_theme_submissions(tenant_id, code),
  FOREIGN KEY (tenant_id, series_code, submission_code) REFERENCES howdi_org.howdi_org_web_theme_submissions(tenant_id, series_code, code)
);

ALTER TABLE howdi_org.howdi_org_web_theme_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_web_theme_submissions FORCE ROW LEVEL SECURITY;
CREATE POLICY howdi_org_web_theme_submissions_select ON howdi_org.howdi_org_web_theme_submissions
  FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY howdi_org_web_theme_submissions_insert ON howdi_org.howdi_org_web_theme_submissions
  FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
ALTER TABLE howdi_org.howdi_org_web_theme_withdrawals ENABLE ROW LEVEL SECURITY;
ALTER TABLE howdi_org.howdi_org_web_theme_withdrawals FORCE ROW LEVEL SECURITY;
CREATE POLICY howdi_org_web_theme_withdrawals_select ON howdi_org.howdi_org_web_theme_withdrawals
  FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());
CREATE POLICY howdi_org_web_theme_withdrawals_insert ON howdi_org.howdi_org_web_theme_withdrawals
  FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant());

REVOKE ALL ON TABLE howdi_org.howdi_org_web_theme_submissions, howdi_org.howdi_org_web_theme_withdrawals FROM PUBLIC;
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE howdi_org.howdi_org_web_theme_submissions, howdi_org.howdi_org_web_theme_withdrawals FROM howdi_app;
GRANT SELECT, INSERT ON TABLE howdi_org.howdi_org_web_theme_submissions, howdi_org.howdi_org_web_theme_withdrawals TO howdi_app;
GRANT USAGE ON SEQUENCE howdi_org.howdi_org_web_theme_submissions_id_seq, howdi_org.howdi_org_web_theme_withdrawals_id_seq TO howdi_app;
