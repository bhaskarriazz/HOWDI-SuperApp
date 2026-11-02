-- 0034_org_web_studio_drafts (up): persistent, tenant-scoped Website Studio starter drafts.
-- Existing Organisation Website routes/tables remain authoritative. This adds a constrained JSON document and
-- a read-only persisted starter catalog; publishing, domains, hosting, arbitrary code and payments remain absent.

CREATE TABLE howdi_org.howdi_org_web_studio_templates (
  template_id VARCHAR(16) PRIMARY KEY,
  name VARCHAR(80) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  category VARCHAR(16) NOT NULL CHECK (category IN ('CREATOR','RETAIL','SERVICES','EDUCATION','STARTUP','FARM','HOSPITALITY','COMMUNITY')),
  kind VARCHAR(12) NOT NULL CHECK (kind IN ('business','shop','portfolio','blog','restaurant','school')),
  layout JSONB NOT NULL CHECK (jsonb_typeof(layout) = 'array' AND jsonb_array_length(layout) BETWEEN 1 AND 24),
  price_paise INTEGER NOT NULL DEFAULT 0 CHECK (price_paise = 0),
  licence VARCHAR(32) NOT NULL DEFAULT 'HOWDI-STARTER-DRAFT' CHECK (licence = 'HOWDI-STARTER-DRAFT'),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT howdi_org_web_studio_template_id_ck CHECK (template_id ~ '^ST-FREE-(00[1-9]|0(1[0-5]))$')
);

INSERT INTO howdi_org.howdi_org_web_studio_templates (template_id,name,category,kind,layout) VALUES
 ('ST-FREE-001','Creator Portfolio','CREATOR','portfolio','["hero","gallery","text","contact","footer"]'),
 ('ST-FREE-002','Local Shop','RETAIL','shop','["hero","productGrid","text","contact","footer"]'),
 ('ST-FREE-003','Handmade Boutique','RETAIL','shop','["hero","gallery","productGrid","footer"]'),
 ('ST-FREE-004','Service Professional','SERVICES','business','["hero","text","faq","contact","footer"]'),
 ('ST-FREE-005','School Noticeboard','EDUCATION','school','["hero","text","faq","footer"]'),
 ('ST-FREE-006','Independent Teacher','EDUCATION','portfolio','["hero","gallery","text","contact"]'),
 ('ST-FREE-007','Startup Landing','STARTUP','business','["hero","text","gallery","faq","contact"]'),
 ('ST-FREE-008','Farm Produce','FARM','business','["hero","productGrid","faq","footer"]'),
 ('ST-FREE-009','Restaurant Menu','HOSPITALITY','restaurant','["hero","productGrid","text","contact"]'),
 ('ST-FREE-010','Stay & Travel','HOSPITALITY','business','["hero","gallery","faq","contact"]'),
 ('ST-FREE-011','Community Group','COMMUNITY','blog','["hero","text","gallery","contact"]'),
 ('ST-FREE-012','Freelancer Profile','CREATOR','portfolio','["hero","gallery","faq","contact"]'),
 ('ST-FREE-013','Showroom','RETAIL','shop','["hero","gallery","productGrid","contact"]'),
 ('ST-FREE-014','Event Showcase','COMMUNITY','blog','["hero","text","gallery","faq"]'),
 ('ST-FREE-015','Clinic Information','SERVICES','business','["hero","text","faq","contact"]');

REVOKE ALL ON TABLE howdi_org.howdi_org_web_studio_templates FROM PUBLIC;
GRANT SELECT ON TABLE howdi_org.howdi_org_web_studio_templates TO howdi_app;

ALTER TABLE howdi_org.howdi_org_web_sites
  ADD COLUMN draft_document JSONB,
  ADD COLUMN studio_revision INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN draft_updated_at TIMESTAMPTZ,
  ADD COLUMN create_idempotency_key VARCHAR(80),
  ADD CONSTRAINT howdi_org_web_studio_revision_ck CHECK (studio_revision >= 0),
  ADD CONSTRAINT howdi_org_web_studio_document_ck CHECK (
    draft_document IS NULL OR (
      jsonb_typeof(draft_document) = 'object'
      AND draft_document->>'schemaVersion' = '1'
      AND draft_document->>'templateId' = template
      AND status = 'draft'
      AND studio_revision > 0
      AND draft_updated_at IS NOT NULL
    )
  );

CREATE UNIQUE INDEX howdi_org_web_studio_create_key_uq
  ON howdi_org.howdi_org_web_sites (tenant_id, create_idempotency_key)
  WHERE create_idempotency_key IS NOT NULL;
