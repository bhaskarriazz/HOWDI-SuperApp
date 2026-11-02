-- 0034_org_web_studio_drafts (down): refuse rollback that would discard saved user drafts.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM howdi_org.howdi_org_web_sites WHERE draft_document IS NOT NULL) THEN
    RAISE EXCEPTION '0034 rollback blocked: export or retain saved Website Studio drafts before removing their storage';
  END IF;
END $$;

DROP INDEX howdi_org.howdi_org_web_studio_create_key_uq;
ALTER TABLE howdi_org.howdi_org_web_sites
  DROP CONSTRAINT howdi_org_web_studio_document_ck,
  DROP CONSTRAINT howdi_org_web_studio_revision_ck,
  DROP COLUMN create_idempotency_key,
  DROP COLUMN draft_updated_at,
  DROP COLUMN studio_revision,
  DROP COLUMN draft_document;
DROP TABLE howdi_org.howdi_org_web_studio_templates;
