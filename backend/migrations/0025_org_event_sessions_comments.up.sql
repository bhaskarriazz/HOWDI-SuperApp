-- 0025 (up): event sessions (a schedule inside an event), volunteer opportunities linked to an event, and comments on community posts with their own reports.
-- Same rules as 0020: tenant RLS, no payments, no public listing, students/guardians hold no event or community capability.
CREATE TABLE howdi_org.howdi_org_event_sessions (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), event_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_events (id),
  public_code VARCHAR(10) NOT NULL UNIQUE CHECK (public_code ~ '^SES-[A-Z2-7]{6}$'), title VARCHAR(120) NOT NULL, room VARCHAR(80) NOT NULL DEFAULT '', host_note VARCHAR(160) NOT NULL DEFAULT '',
  starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ NOT NULL, status VARCHAR(7) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), CHECK (ends_at > starts_at));
CREATE INDEX howdi_org_esess_event ON howdi_org.howdi_org_event_sessions (event_id, starts_at);
ALTER TABLE howdi_org.howdi_org_volunteer_opportunities ADD COLUMN event_id BIGINT REFERENCES howdi_org.howdi_org_events (id);
CREATE TABLE howdi_org.howdi_org_community_comments (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), post_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_community_posts (id),
  public_code VARCHAR(10) NOT NULL UNIQUE CHECK (public_code ~ '^CMT-[A-Z2-7]{6}$'), author_user_id BIGINT NOT NULL CHECK (author_user_id > 0), body VARCHAR(500) NOT NULL,
  status VARCHAR(7) NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'removed')), moderated_by_user_id BIGINT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX howdi_org_ccom_post ON howdi_org.howdi_org_community_comments (post_id, id);
CREATE TABLE howdi_org.howdi_org_community_comment_reports (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), comment_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_community_comments (id),
  reporter_user_id BIGINT NOT NULL CHECK (reporter_user_id > 0), reason VARCHAR(200) NOT NULL, status VARCHAR(9) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
  decided_by_user_id BIGINT, decided_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (comment_id, reporter_user_id));
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['event_sessions','community_comments','community_comment_reports'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', 'howdi_org_' || t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', 'howdi_org_' || t);
    EXECUTE format('CREATE POLICY %I ON howdi_org.%I FOR ALL USING (howdi_org.ctx_scope() = ''tenant'' AND tenant_id = howdi_org.ctx_tenant()) WITH CHECK (howdi_org.ctx_scope() = ''tenant'' AND tenant_id = howdi_org.ctx_tenant())', t || '_tenant', 'howdi_org_' || t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', 'howdi_org_' || t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', 'howdi_org_' || t || '_id_seq');
  END LOOP;
END $$;
GRANT UPDATE (title, room, host_note, starts_at, ends_at, status) ON howdi_org.howdi_org_event_sessions TO howdi_app;
GRANT UPDATE (status, moderated_by_user_id) ON howdi_org.howdi_org_community_comments TO howdi_app;
GRANT UPDATE (status, decided_by_user_id, decided_at) ON howdi_org.howdi_org_community_comment_reports TO howdi_app;
