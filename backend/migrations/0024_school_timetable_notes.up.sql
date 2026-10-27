-- 0024_school_timetable_notes (up): a section's weekly timetable (set by school staff with the structure permission) and study / exam notes (written by the section's own teachers).
-- Both are read by the section's students and linked guardians through the existing /me/today and /me/children views. No payment, no messaging, no live class.
CREATE TABLE howdi_org.howdi_school_timetable (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  section_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_sections (id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 6), period SMALLINT NOT NULL CHECK (period BETWEEN 1 AND 12),
  starts_at TIME NOT NULL, ends_at TIME NOT NULL, CHECK (ends_at > starts_at),
  subject_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_subjects (id), room VARCHAR(20) NOT NULL DEFAULT '',
  UNIQUE (tenant_id, section_id, weekday, period));
CREATE TABLE howdi_org.howdi_school_notes (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES howdi_org.howdi_org_tenants (id), public_code VARCHAR(12) NOT NULL CHECK (public_code ~ '^NT-[A-Z2-7]{6}$'),
  section_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_sections (id) ON DELETE CASCADE, subject_id BIGINT NOT NULL REFERENCES howdi_org.howdi_school_subjects (id),
  title VARCHAR(120) NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 120), body VARCHAR(4000) NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  kind VARCHAR(5) NOT NULL DEFAULT 'notes' CHECK (kind IN ('notes', 'exam')), status VARCHAR(9) NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'withdrawn')),
  created_by_user_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (tenant_id, public_code));
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['howdi_school_timetable', 'howdi_school_notes'] LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant()) WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR DELETE USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_delete', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON howdi_org.%I TO howdi_app', t);
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
  GRANT DELETE ON howdi_org.howdi_school_timetable TO howdi_app;
END $$;
