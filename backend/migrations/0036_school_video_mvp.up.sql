-- 0036_school_video_mvp (up): School video MVP, aligned to the tracked School core (baseline 86a17a7).
--
-- PROVISIONAL NUMBER. 0036 is provisional until Claude Main confirms the migration line (0034 is not used).
--
-- What this migration does, and only this:
--   * adds six school.video.* capabilities (codes checked against the baseline list: no collision);
--   * grants them to the EXISTING school role bundles (principal, school_admin, hod, teacher, student, guardian). It never
--     inserts, updates or deletes a bundle, a membership, or any School-core row;
--   * creates five tenant-scoped tables that reference School-core rows by id:
--       howdi_school_video_lessons      -> howdi_school_years, howdi_school_subjects, users (author user id)
--       howdi_school_video_versions     -> lessons (video and caption files; private storage keys)
--       howdi_school_video_assignments  -> howdi_school_sections (section of a class of the lesson's year)
--       howdi_school_video_reviews      -> append-only review decisions (reviewer user id)
--       howdi_school_video_progress     -> howdi_school_students (the student row, whose user_id is the account)
--   * enforces tenant and year consistency of every cross-table reference with triggers (a foreign key alone does not
--     check the tenant);
--   * applies FORCE row-level security with tenant scope only, the same shape as the School-core tables.
--
-- No section, student, teacher, guardian or consent row is created or changed here. Identity is the School-core account:
-- a membership gives the role, students.user_id gives the student, section_subjects.teacher_user_id and
-- sections.class_teacher_user_id give the teaching relationship.

-- ---------------------------------------------------------------- capabilities (new codes only)
INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('school.video.view',     'See published school video lessons that apply to you'),
  ('school.video.author',   'Create school video lessons, upload media and submit them for review'),
  ('school.video.review',   'Review school video lessons; approve or request changes (not your own)'),
  ('school.video.publish',  'Publish and unpublish approved school video lessons'),
  ('school.video.assign',   'Assign published school video lessons to sections you may assign to'),
  ('school.video.progress', 'Record your own playback progress on school video lessons')
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------- grants to EXISTING bundles (no bundle is created here)
INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, m.cap
FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES
  ('principal',    'school.video.view'),    ('principal',    'school.video.review'),
  ('principal',    'school.video.publish'), ('principal',    'school.video.assign'),
  ('school_admin', 'school.video.view'),    ('school_admin', 'school.video.publish'),
  ('school_admin', 'school.video.assign'),
  ('hod',          'school.video.view'),    ('hod',          'school.video.author'),
  ('hod',          'school.video.review'),  ('hod',          'school.video.assign'),
  ('teacher',      'school.video.view'),    ('teacher',      'school.video.author'),
  ('teacher',      'school.video.review'),  ('teacher',      'school.video.assign'),
  ('student',      'school.video.view'),    ('student',      'school.video.progress'),
  ('guardian',     'school.video.view')
) AS m (bundle, cap) ON m.bundle = b.code
JOIN howdi_org.howdi_org_capabilities c ON c.code = m.cap
WHERE b.tenant_kind = 'school'
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------- lessons
CREATE TABLE howdi_org.howdi_school_video_lessons (
  id                    BIGSERIAL PRIMARY KEY,
  tenant_id             BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  public_code           VARCHAR(16)  NOT NULL UNIQUE CHECK (public_code ~ '^LSN-[A-Z2-7]{6}$'),
  title                 VARCHAR(120) NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 120),
  description           VARCHAR(600) NOT NULL DEFAULT '' CHECK (char_length(description) <= 600),
  year_id               BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_years (id) ON DELETE RESTRICT,
  subject_id            BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_subjects (id) ON DELETE RESTRICT,
  board                 VARCHAR(40)  NOT NULL DEFAULT '' CHECK (char_length(board) <= 40),
  chapter               VARCHAR(120) NOT NULL DEFAULT '' CHECK (char_length(chapter) <= 120),
  topic                 VARCHAR(120) NOT NULL DEFAULT '' CHECK (char_length(topic) <= 120),
  language              VARCHAR(8)   NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'te', 'hi')),
  status                VARCHAR(20)  NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
                          'DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED')),
  author_user_id        BIGINT       NOT NULL CHECK (author_user_id > 0),
  current_version_id    BIGINT,
  published_version_id  BIGINT,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  published_at          TIMESTAMPTZ,
  CHECK (status <> 'PUBLISHED' OR published_version_id IS NOT NULL)
);
CREATE INDEX howdi_school_video_lessons_tenant_idx ON howdi_org.howdi_school_video_lessons (tenant_id, status);

-- ---------------------------------------------------------------- media versions
CREATE TABLE howdi_org.howdi_school_video_versions (
  id                  BIGSERIAL PRIMARY KEY,
  tenant_id           BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  lesson_id           BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_video_lessons (id) ON DELETE RESTRICT,
  kind                VARCHAR(8)   NOT NULL CHECK (kind IN ('video', 'caption')),
  language            VARCHAR(8)   NOT NULL CHECK (language IN ('en', 'te', 'hi')),
  version_no          INTEGER      NOT NULL CHECK (version_no > 0),
  state               VARCHAR(12)  NOT NULL DEFAULT 'UPLOADING' CHECK (state IN ('UPLOADING', 'READY', 'FAILED')),
  mime                VARCHAR(24)  NOT NULL CHECK (mime IN ('video/mp4', 'video/webm', 'text/vtt')),
  declared_bytes      BIGINT       NOT NULL CHECK (declared_bytes > 0),
  bytes               BIGINT       CHECK (bytes IS NULL OR bytes >= 0),
  sha256              CHAR(64)     CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$'),
  storage_key         TEXT         CHECK (storage_key IS NULL OR storage_key ~ '^t/[0-9]+/v/[0-9]+/[a-z]+$'),
  failure_code        VARCHAR(40),
  upload_expires_at   TIMESTAMPTZ  NOT NULL,
  created_by_user_id  BIGINT       NOT NULL CHECK (created_by_user_id > 0),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  finalized_at        TIMESTAMPTZ,
  CHECK ((kind = 'video') = (mime IN ('video/mp4', 'video/webm'))),
  CHECK (state = 'UPLOADING' OR finalized_at IS NOT NULL),
  CHECK (state <> 'READY' OR (storage_key IS NOT NULL AND sha256 IS NOT NULL AND bytes IS NOT NULL)),
  UNIQUE (lesson_id, kind, language, version_no)
);
CREATE INDEX howdi_school_video_versions_lesson_idx ON howdi_org.howdi_school_video_versions (tenant_id, lesson_id, kind, state);

ALTER TABLE howdi_org.howdi_school_video_lessons
  ADD CONSTRAINT howdi_school_video_lessons_current_fk FOREIGN KEY (current_version_id)
    REFERENCES howdi_org.howdi_school_video_versions (id) ON DELETE RESTRICT,
  ADD CONSTRAINT howdi_school_video_lessons_published_fk FOREIGN KEY (published_version_id)
    REFERENCES howdi_org.howdi_school_video_versions (id) ON DELETE RESTRICT;

-- ---------------------------------------------------------------- assignments to School-core sections
CREATE TABLE howdi_org.howdi_school_video_assignments (
  id                  BIGSERIAL PRIMARY KEY,
  tenant_id           BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  lesson_id           BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_video_lessons (id) ON DELETE RESTRICT,
  section_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_sections (id) ON DELETE RESTRICT,
  assigned_by_user_id BIGINT       NOT NULL CHECK (assigned_by_user_id > 0),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  removed_at          TIMESTAMPTZ,
  CHECK (removed_at IS NULL OR removed_at >= created_at)
);
CREATE UNIQUE INDEX howdi_school_video_assignments_active_idx
  ON howdi_org.howdi_school_video_assignments (lesson_id, section_id) WHERE removed_at IS NULL;
CREATE INDEX howdi_school_video_assignments_section_idx
  ON howdi_org.howdi_school_video_assignments (tenant_id, section_id) WHERE removed_at IS NULL;

-- ---------------------------------------------------------------- review decisions (append-only)
CREATE TABLE howdi_org.howdi_school_video_reviews (
  id                BIGSERIAL PRIMARY KEY,
  tenant_id         BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  lesson_id         BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_video_lessons (id) ON DELETE RESTRICT,
  version_id        BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_video_versions (id) ON DELETE RESTRICT,
  reviewer_user_id  BIGINT       NOT NULL CHECK (reviewer_user_id > 0),
  decision          VARCHAR(20)  NOT NULL CHECK (decision IN ('approved', 'changes_requested')),
  comment           VARCHAR(500) NOT NULL DEFAULT '' CHECK (char_length(comment) <= 500),
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK (decision = 'approved' OR char_length(btrim(comment)) >= 3)
);
CREATE INDEX howdi_school_video_reviews_lesson_idx ON howdi_org.howdi_school_video_reviews (tenant_id, lesson_id, created_at);

-- ---------------------------------------------------------------- playback progress, keyed by the School-core student row
CREATE TABLE howdi_org.howdi_school_video_progress (
  tenant_id        BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  lesson_id        BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_video_lessons (id) ON DELETE RESTRICT,
  student_id       BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_students (id) ON DELETE RESTRICT,
  last_position_s  INTEGER      NOT NULL DEFAULT 0 CHECK (last_position_s >= 0),
  max_position_s   INTEGER      NOT NULL DEFAULT 0 CHECK (max_position_s >= last_position_s),
  duration_s       INTEGER      CHECK (duration_s IS NULL OR duration_s > 0),
  completed_at     TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  PRIMARY KEY (lesson_id, student_id)
);

-- ---------------------------------------------------------------- tenant and year consistency (the foreign keys do not check these)
CREATE FUNCTION howdi_org.school_video_check_refs() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  IF TG_TABLE_NAME = 'howdi_school_video_lessons' THEN
    IF NOT EXISTS (SELECT 1 FROM howdi_org.howdi_school_years y WHERE y.id = NEW.year_id AND y.tenant_id = NEW.tenant_id)
       OR NOT EXISTS (SELECT 1 FROM howdi_org.howdi_school_subjects s WHERE s.id = NEW.subject_id
                        AND s.tenant_id = NEW.tenant_id AND s.year_id = NEW.year_id) THEN
      RAISE EXCEPTION 'lesson year or subject does not belong to this school' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF TG_TABLE_NAME = 'howdi_school_video_assignments' THEN
    IF NOT EXISTS (
      SELECT 1 FROM howdi_org.howdi_school_sections sec
        JOIN howdi_org.howdi_school_classes c ON c.id = sec.class_id
        JOIN howdi_org.howdi_school_video_lessons l ON l.id = NEW.lesson_id
       WHERE sec.id = NEW.section_id AND sec.tenant_id = NEW.tenant_id AND l.tenant_id = NEW.tenant_id
         AND c.year_id = l.year_id
    ) THEN
      RAISE EXCEPTION 'section does not belong to this school or to the lesson year' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF TG_TABLE_NAME = 'howdi_school_video_progress' THEN
    IF NOT EXISTS (SELECT 1 FROM howdi_org.howdi_school_students st WHERE st.id = NEW.student_id AND st.tenant_id = NEW.tenant_id) THEN
      RAISE EXCEPTION 'student does not belong to this school' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER howdi_school_video_lessons_refs BEFORE INSERT OR UPDATE OF year_id, subject_id, tenant_id
  ON howdi_org.howdi_school_video_lessons FOR EACH ROW EXECUTE FUNCTION howdi_org.school_video_check_refs();
CREATE TRIGGER howdi_school_video_assignments_refs BEFORE INSERT OR UPDATE OF section_id, lesson_id, tenant_id
  ON howdi_org.howdi_school_video_assignments FOR EACH ROW EXECUTE FUNCTION howdi_org.school_video_check_refs();
CREATE TRIGGER howdi_school_video_progress_refs BEFORE INSERT OR UPDATE OF student_id, tenant_id
  ON howdi_org.howdi_school_video_progress FOR EACH ROW EXECUTE FUNCTION howdi_org.school_video_check_refs();

-- Reviews are an append-only decision trail.
CREATE FUNCTION howdi_org.school_video_append_only() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'howdi_org: % rows are append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;
REVOKE ALL ON FUNCTION howdi_org.school_video_append_only() FROM PUBLIC;
REVOKE ALL ON FUNCTION howdi_org.school_video_check_refs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION howdi_org.school_video_check_refs() TO howdi_app;
CREATE TRIGGER howdi_school_video_reviews_append_only BEFORE UPDATE OR DELETE ON howdi_org.howdi_school_video_reviews
  FOR EACH ROW EXECUTE FUNCTION howdi_org.school_video_append_only();

-- ---------------------------------------------------------------- row-level security (tenant scope only, same shape as School core 0005)
DO $$
DECLARE
  t text;
  tenant_tables text[] := ARRAY['howdi_school_video_lessons', 'howdi_school_video_versions', 'howdi_school_video_assignments',
                                'howdi_school_video_reviews', 'howdi_school_video_progress'];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE howdi_org.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE howdi_org.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR SELECT
      USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_select', t);
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR INSERT
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_insert', t);
    EXECUTE format('GRANT SELECT, INSERT ON howdi_org.%I TO howdi_app', t);
  END LOOP;

  -- Rows that legitimately change state. Reviews are never updated (trigger above).
  FOREACH t IN ARRAY ARRAY['howdi_school_video_lessons', 'howdi_school_video_versions', 'howdi_school_video_assignments',
                           'howdi_school_video_progress'] LOOP
    EXECUTE format($f$CREATE POLICY %I ON howdi_org.%I FOR UPDATE
      USING (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())
      WITH CHECK (howdi_org.ctx_scope() = 'tenant' AND tenant_id = howdi_org.ctx_tenant())$f$, t || '_update', t);
    EXECUTE format('GRANT UPDATE ON howdi_org.%I TO howdi_app', t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY['howdi_school_video_lessons', 'howdi_school_video_versions', 'howdi_school_video_assignments'] LOOP
    EXECUTE format('GRANT USAGE ON SEQUENCE howdi_org.%I TO howdi_app', t || '_id_seq');
  END LOOP;
  EXECUTE 'GRANT USAGE ON SEQUENCE howdi_org.howdi_school_video_reviews_id_seq TO howdi_app';
END $$;
