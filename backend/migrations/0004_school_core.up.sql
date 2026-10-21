-- 0004_school_core (up): the School OS tables, inside the same dedicated `howdi_org` schema as the Organisation OS core.
-- Applied by backend/scripts/migrate.cjs as howdi_org_owner. Creates nothing outside `howdi_org`; touches no existing table.
--
-- Every table carries tenant_id and references howdi_org_tenants, so a school's rows can only be reached inside that school's
-- verified context (migration 0005 adds the row-level-security policies and the app-role grants).
-- HOWDI account ids (users.id) are referenced by value only — deliberately no foreign key into the existing `users` table.
--
-- Personal data note: a roster row (name, class) and an import row (name, class, guardian name, hashed contact) are personal data
-- about people including minors. Contact numbers are stored ONLY as a SHA-256 hash (`contact_hash`), never in the clear, and import
-- rows carry `purge_after` so a finished import can be cleared. See docs/school/SCHOOL-OS-PRD.md §3.

-- ---------------------------------------------------------------- academic structure
CREATE TABLE howdi_org.howdi_school_years (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  name        VARCHAR(20)  NOT NULL CHECK (char_length(btrim(name)) BETWEEN 4 AND 20),
  starts_on   DATE         NOT NULL,
  ends_on     DATE         NOT NULL,
  status      VARCHAR(10)  NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'closed')),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name),
  CHECK (ends_on > starts_on)
);
CREATE UNIQUE INDEX howdi_school_years_one_active ON howdi_org.howdi_school_years (tenant_id) WHERE status = 'active';

CREATE TABLE howdi_org.howdi_school_classes (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  year_id     BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_years (id) ON DELETE CASCADE,
  label       VARCHAR(40)  NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 40),
  sort_order  INTEGER      NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, year_id, label)
);

CREATE TABLE howdi_org.howdi_school_sections (
  id                    BIGSERIAL PRIMARY KEY,
  tenant_id             BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  class_id              BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_classes (id) ON DELETE CASCADE,
  name                  VARCHAR(8)   NOT NULL CHECK (name ~ '^[A-Z0-9]{1,8}$'),
  class_teacher_user_id BIGINT       CHECK (class_teacher_user_id IS NULL OR class_teacher_user_id > 0),
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, class_id, name)
);

CREATE TABLE howdi_org.howdi_school_subjects (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  year_id     BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_years (id) ON DELETE CASCADE,
  code        VARCHAR(16)  NOT NULL CHECK (code ~ '^[A-Z][A-Z0-9_]{0,15}$'),
  name        VARCHAR(60)  NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, year_id, code)
);

CREATE TABLE howdi_org.howdi_school_section_subjects (
  id               BIGSERIAL PRIMARY KEY,
  tenant_id        BIGINT      NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  section_id       BIGINT      NOT NULL REFERENCES howdi_org.howdi_school_sections (id) ON DELETE CASCADE,
  subject_id       BIGINT      NOT NULL REFERENCES howdi_org.howdi_school_subjects (id) ON DELETE CASCADE,
  teacher_user_id  BIGINT      CHECK (teacher_user_id IS NULL OR teacher_user_id > 0),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, section_id, subject_id)
);
CREATE INDEX howdi_school_section_subjects_teacher_idx ON howdi_org.howdi_school_section_subjects (tenant_id, teacher_user_id);

-- ---------------------------------------------------------------- students, guardians, consent
CREATE TABLE howdi_org.howdi_school_students (
  id            BIGSERIAL PRIMARY KEY,
  tenant_id     BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  admission_no  VARCHAR(24)  NOT NULL CHECK (admission_no ~ '^[A-Za-z0-9/-]{1,24}$'),
  full_name     VARCHAR(80)  NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 80),
  section_id    BIGINT       REFERENCES howdi_org.howdi_school_sections (id),
  status        VARCHAR(10)  NOT NULL DEFAULT 'roster' CHECK (status IN ('roster', 'invited', 'active', 'left')),
  user_id       BIGINT       CHECK (user_id IS NULL OR user_id > 0),   -- set only when the student activates their own account
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  activated_at  TIMESTAMPTZ,
  left_at       TIMESTAMPTZ,
  UNIQUE (tenant_id, admission_no),
  -- one-directional on purpose: a student who has left keeps the account they activated with
  CHECK (status <> 'active' OR (user_id IS NOT NULL AND activated_at IS NOT NULL)),
  CHECK ((status = 'left') = (left_at IS NOT NULL))
);
CREATE UNIQUE INDEX howdi_school_students_user_idx ON howdi_org.howdi_school_students (tenant_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX howdi_school_students_section_idx ON howdi_org.howdi_school_students (tenant_id, section_id, status);

CREATE TABLE howdi_org.howdi_school_guardian_links (
  id                 BIGSERIAL PRIMARY KEY,
  tenant_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  public_code        VARCHAR(12)  NOT NULL CHECK (public_code ~ '^GRD-[A-Z2-7]{6}$'),
  student_id         BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_students (id) ON DELETE CASCADE,
  guardian_user_id   BIGINT       CHECK (guardian_user_id IS NULL OR guardian_user_id > 0), -- set when the guardian claims the link
  guardian_name      VARCHAR(80)  NOT NULL CHECK (char_length(btrim(guardian_name)) BETWEEN 2 AND 80),
  relation           VARCHAR(16)  NOT NULL DEFAULT 'guardian' CHECK (relation IN ('mother', 'father', 'guardian')),
  contact_hash       BYTEA        NOT NULL CHECK (octet_length(contact_hash) = 32), -- SHA-256 of the contact number; never the number
  status             VARCHAR(10)  NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'active', 'withdrawn', 'rejected')),
  verified_method    VARCHAR(16)  CHECK (verified_method IS NULL OR verified_method IN ('invite_otp', 'in_person')),
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  activated_at       TIMESTAMPTZ,
  withdrawn_at       TIMESTAMPTZ,
  UNIQUE (tenant_id, public_code),
  UNIQUE (tenant_id, student_id, contact_hash),
  -- one-directional on purpose: a withdrawn link keeps the record of who it was and how it was verified
  CHECK (status <> 'active' OR (guardian_user_id IS NOT NULL AND activated_at IS NOT NULL AND verified_method IS NOT NULL)),
  CHECK ((status = 'withdrawn') = (withdrawn_at IS NOT NULL))
);
CREATE INDEX howdi_school_guardian_links_guardian_idx ON howdi_org.howdi_school_guardian_links (tenant_id, guardian_user_id, status);

-- Consent is append-only history: the current answer for a scope is its newest row.
CREATE TABLE howdi_org.howdi_school_consents (
  id                 BIGSERIAL PRIMARY KEY,
  tenant_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  link_id            BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_guardian_links (id) ON DELETE CASCADE,
  scope              VARCHAR(12)  NOT NULL CHECK (scope IN ('attendance', 'homework', 'marks', 'fees', 'messaging')),
  granted            BOOLEAN      NOT NULL,
  text_version       VARCHAR(16)  NOT NULL CHECK (text_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  method             VARCHAR(16)  NOT NULL CHECK (method IN ('invite_otp', 'in_app', 'in_person')),
  decided_by_user_id BIGINT       NOT NULL CHECK (decided_by_user_id > 0),
  decided_at         TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX howdi_school_consents_link_idx ON howdi_org.howdi_school_consents (tenant_id, link_id, scope, decided_at DESC);

-- ---------------------------------------------------------------- invitations (single-use, hashed, expiring; never a password)
CREATE TABLE howdi_org.howdi_school_invites (
  id                 BIGSERIAL PRIMARY KEY,
  tenant_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  public_code        VARCHAR(12)  NOT NULL CHECK (public_code ~ '^INV-[A-Z2-7]{6}$'),
  kind               VARCHAR(8)   NOT NULL CHECK (kind IN ('staff', 'guardian', 'student')),
  token_hash         BYTEA        NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  display_name       VARCHAR(80)  NOT NULL,
  contact_hash       BYTEA        CHECK (contact_hash IS NULL OR octet_length(contact_hash) = 32),
  role_bundle        VARCHAR(32)  CHECK (role_bundle IS NULL OR role_bundle ~ '^[a-z][a-z_]{1,31}$'),
  student_id         BIGINT       REFERENCES howdi_org.howdi_school_students (id) ON DELETE CASCADE,
  link_id            BIGINT       REFERENCES howdi_org.howdi_school_guardian_links (id) ON DELETE CASCADE,
  status             VARCHAR(8)   NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'claimed', 'expired', 'revoked')),
  expires_at         TIMESTAMPTZ  NOT NULL,
  created_by_user_id BIGINT       NOT NULL CHECK (created_by_user_id > 0),
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  claimed_by_user_id BIGINT       CHECK (claimed_by_user_id IS NULL OR claimed_by_user_id > 0),
  claimed_at         TIMESTAMPTZ,
  UNIQUE (tenant_id, public_code),
  CHECK (status <> 'claimed' OR (claimed_by_user_id IS NOT NULL AND claimed_at IS NOT NULL)),
  CHECK ((kind = 'staff') = (role_bundle IS NOT NULL)),
  CHECK (kind <> 'guardian' OR link_id IS NOT NULL),
  CHECK (kind <> 'student' OR student_id IS NOT NULL)
);
CREATE INDEX howdi_school_invites_tenant_idx ON howdi_org.howdi_school_invites (tenant_id, kind, status, created_at DESC);

-- ---------------------------------------------------------------- roster import (upload -> validate -> fix -> apply)
CREATE TABLE howdi_org.howdi_school_import_jobs (
  id                 BIGSERIAL PRIMARY KEY,
  tenant_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  public_code        VARCHAR(12)  NOT NULL CHECK (public_code ~ '^IMP-[A-Z2-7]{6}$'),
  kind               VARCHAR(8)   NOT NULL CHECK (kind IN ('staff', 'student')),
  status             VARCHAR(10)  NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'validated', 'applied', 'cancelled')),
  counts             JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_by_user_id BIGINT       NOT NULL CHECK (created_by_user_id > 0),
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  applied_at         TIMESTAMPTZ,
  purge_after        TIMESTAMPTZ  NOT NULL DEFAULT now() + INTERVAL '30 days',
  UNIQUE (tenant_id, public_code)
);
CREATE INDEX howdi_school_import_jobs_tenant_idx ON howdi_org.howdi_school_import_jobs (tenant_id, created_at DESC);

CREATE TABLE howdi_org.howdi_school_import_rows (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  job_id      BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_import_jobs (id) ON DELETE CASCADE,
  row_no      INTEGER      NOT NULL CHECK (row_no > 0),
  data        JSONB        NOT NULL,
  errors      JSONB        NOT NULL DEFAULT '[]'::jsonb,
  action      VARCHAR(8)   NOT NULL DEFAULT 'pending' CHECK (action IN ('pending', 'ok', 'skip')),
  UNIQUE (job_id, row_no)
);

-- ---------------------------------------------------------------- the daily cycle
CREATE TABLE howdi_org.howdi_school_attendance (
  id                 BIGSERIAL PRIMARY KEY,
  tenant_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  section_id         BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_sections (id) ON DELETE CASCADE,
  student_id         BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_students (id) ON DELETE CASCADE,
  on_date            DATE         NOT NULL,
  period             SMALLINT     NOT NULL DEFAULT 0 CHECK (period BETWEEN 0 AND 12), -- 0 = the day's single roll call
  status             VARCHAR(8)   NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  marked_by_user_id  BIGINT       NOT NULL CHECK (marked_by_user_id > 0),
  marked_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, section_id, on_date, period, student_id)
);
CREATE INDEX howdi_school_attendance_student_idx ON howdi_org.howdi_school_attendance (tenant_id, student_id, on_date DESC);

CREATE TABLE howdi_org.howdi_school_homework (
  id                 BIGSERIAL PRIMARY KEY,
  tenant_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  section_id         BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_sections (id) ON DELETE CASCADE,
  subject_id         BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_subjects (id) ON DELETE CASCADE,
  title              VARCHAR(120) NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 120),
  details            VARCHAR(2000) NOT NULL DEFAULT '',
  due_on             DATE         NOT NULL,
  created_by_user_id BIGINT       NOT NULL CHECK (created_by_user_id > 0),
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX howdi_school_homework_section_idx ON howdi_org.howdi_school_homework (tenant_id, section_id, due_on DESC);

CREATE TABLE howdi_org.howdi_school_notices (
  id                  BIGSERIAL PRIMARY KEY,
  tenant_id           BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  audience            VARCHAR(10)  NOT NULL CHECK (audience IN ('school', 'section', 'staff', 'guardians')),
  section_id          BIGINT       REFERENCES howdi_org.howdi_school_sections (id) ON DELETE CASCADE,
  title               VARCHAR(120) NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 120),
  body                VARCHAR(4000) NOT NULL DEFAULT '',
  status              VARCHAR(10)  NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_by_user_id  BIGINT       NOT NULL CHECK (created_by_user_id > 0),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  published_by_user_id BIGINT      CHECK (published_by_user_id IS NULL OR published_by_user_id > 0),
  published_at        TIMESTAMPTZ,
  CHECK (status <> 'published' OR (published_by_user_id IS NOT NULL AND published_at IS NOT NULL)),
  CHECK ((audience = 'section') = (section_id IS NOT NULL))
);
CREATE INDEX howdi_school_notices_tenant_idx ON howdi_org.howdi_school_notices (tenant_id, status, created_at DESC);

-- ---------------------------------------------------------------- results: enter -> HOD review -> Principal approval -> publish
CREATE TABLE howdi_org.howdi_school_assessments (
  id                  BIGSERIAL PRIMARY KEY,
  tenant_id           BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  public_code         VARCHAR(12)  NOT NULL CHECK (public_code ~ '^ASM-[A-Z2-7]{6}$'),
  year_id             BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_years (id) ON DELETE CASCADE,
  section_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_sections (id) ON DELETE CASCADE,
  subject_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_subjects (id) ON DELETE CASCADE,
  name                VARCHAR(60)  NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 60),
  max_marks           NUMERIC(6,2) NOT NULL CHECK (max_marks > 0 AND max_marks <= 1000),
  state               VARCHAR(18)  NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'submitted', 'returned', 'hod_approved', 'principal_approved', 'published')),
  entered_by_user_id  BIGINT       CHECK (entered_by_user_id IS NULL OR entered_by_user_id > 0),
  reviewed_by_user_id BIGINT       CHECK (reviewed_by_user_id IS NULL OR reviewed_by_user_id > 0),
  approved_by_user_id BIGINT       CHECK (approved_by_user_id IS NULL OR approved_by_user_id > 0),
  published_at        TIMESTAMPTZ,
  created_by_user_id  BIGINT       NOT NULL CHECK (created_by_user_id > 0),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, public_code),
  UNIQUE (tenant_id, section_id, subject_id, name),
  CHECK ((state = 'published') = (published_at IS NOT NULL))
);
CREATE INDEX howdi_school_assessments_state_idx ON howdi_org.howdi_school_assessments (tenant_id, state, updated_at DESC);

-- Marks are versioned: a correction after publication adds a new version and never edits the old row.
CREATE TABLE howdi_org.howdi_school_marks (
  id                 BIGSERIAL PRIMARY KEY,
  tenant_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  assessment_id      BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_assessments (id) ON DELETE CASCADE,
  student_id         BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_students (id) ON DELETE CASCADE,
  score              NUMERIC(6,2) CHECK (score IS NULL OR score >= 0),  -- NULL = absent for this assessment
  version            INTEGER      NOT NULL DEFAULT 1 CHECK (version > 0),
  entered_by_user_id BIGINT       NOT NULL CHECK (entered_by_user_id > 0),
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, assessment_id, student_id, version)
);

-- ---------------------------------------------------------------- fees: records only (no money moves; HPay is not integrated)
CREATE TABLE howdi_org.howdi_school_fees (
  id                 BIGSERIAL PRIMARY KEY,
  tenant_id          BIGINT       NOT NULL REFERENCES howdi_org.howdi_org_tenants (id),
  public_code        VARCHAR(12)  NOT NULL CHECK (public_code ~ '^FEE-[A-Z2-7]{6}$'),
  student_id         BIGINT       NOT NULL REFERENCES howdi_org.howdi_school_students (id) ON DELETE CASCADE,
  term               VARCHAR(24)  NOT NULL CHECK (char_length(btrim(term)) BETWEEN 2 AND 24),
  amount_paise       BIGINT       NOT NULL CHECK (amount_paise >= 0),
  status             VARCHAR(22)  NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'paid_offline_recorded', 'waived')),
  due_on             DATE,
  recorded_by_user_id BIGINT      CHECK (recorded_by_user_id IS NULL OR recorded_by_user_id > 0),
  recorded_at        TIMESTAMPTZ,
  created_by_user_id BIGINT       NOT NULL CHECK (created_by_user_id > 0),
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, public_code),
  UNIQUE (tenant_id, student_id, term),
  CHECK ((status = 'issued') = (recorded_at IS NULL))
);
CREATE INDEX howdi_school_fees_tenant_idx ON howdi_org.howdi_school_fees (tenant_id, status, due_on);

-- ---------------------------------------------------------------- reference data: school capabilities and role bundles
INSERT INTO howdi_org.howdi_org_capabilities (code, description) VALUES
  ('school.structure',  'Create and change academic years, classes, sections and subjects'),
  ('roster.import',     'Upload a staff or student list, correct it and send invitations'),
  ('guardian.link',     'Propose, approve and end the link between a guardian and a student'),
  ('attendance.mark',   'Mark attendance for a class'),
  ('attendance.view',   'See attendance for the classes this person is responsible for'),
  ('homework.manage',   'Set and change homework'),
  ('homework.view',     'See homework'),
  ('notice.draft',      'Write a notice for someone else to publish'),
  ('notice.publish',    'Publish a notice to the school, a section, staff or guardians'),
  ('marks.enter',       'Enter marks for an assessment'),
  ('marks.review',      'Review entered marks as head of department'),
  ('marks.approve',     'Approve reviewed marks as principal'),
  ('marks.publish',     'Publish approved results to students and guardians'),
  ('fees.view',         'See fee records'),
  ('fees.record',       'Record a fee as issued, paid offline or waived (no money moves)'),
  ('admission.view',    'See admission applications'),
  ('admission.decide',  'Decide on an admission application'),
  ('child.view',        'See the record of a linked child, within the consented scopes'),
  ('self.view',         'See one''s own school record');

INSERT INTO howdi_org.howdi_org_role_bundles (tenant_kind, code, label) VALUES
  ('school', 'owner',         'Correspondent'),   -- the organisation core hands a new tenant over to its 'owner' bundle; in a school that person is the Correspondent
  ('school', 'principal',     'Principal'),
  ('school', 'school_admin',  'School admin'),
  ('school', 'hod',           'Head of department'),
  ('school', 'teacher',       'Teacher'),
  ('school', 'accountant',    'Accountant'),
  ('school', 'guardian',      'Guardian'),
  ('school', 'student',       'Student');

INSERT INTO howdi_org.howdi_org_bundle_capabilities (bundle_id, capability)
SELECT b.id, c.code
FROM howdi_org.howdi_org_role_bundles b
JOIN (VALUES
  ('owner', 'members.view'), ('owner', 'members.manage'), ('owner', 'audit.view'),
  ('owner', 'school.structure'), ('owner', 'roster.import'), ('owner', 'guardian.link'),
  ('owner', 'attendance.view'), ('owner', 'homework.view'), ('owner', 'notice.publish'),
  ('owner', 'marks.approve'), ('owner', 'marks.publish'), ('owner', 'fees.view'),
  ('owner', 'fees.record'), ('owner', 'admission.view'), ('owner', 'admission.decide'),

  ('principal', 'members.view'), ('principal', 'audit.view'), ('principal', 'school.structure'),
  ('principal', 'attendance.view'), ('principal', 'homework.view'), ('principal', 'notice.publish'),
  ('principal', 'marks.approve'), ('principal', 'marks.publish'), ('principal', 'fees.view'),
  ('principal', 'admission.view'), ('principal', 'admission.decide'), ('principal', 'guardian.link'),

  ('school_admin', 'members.view'), ('school_admin', 'members.manage'), ('school_admin', 'roster.import'),
  ('school_admin', 'school.structure'), ('school_admin', 'attendance.view'), ('school_admin', 'homework.view'),
  ('school_admin', 'notice.publish'), ('school_admin', 'guardian.link'), ('school_admin', 'admission.view'),

  ('hod', 'members.view'), ('hod', 'attendance.view'), ('hod', 'attendance.mark'),
  ('hod', 'homework.manage'), ('hod', 'homework.view'), ('hod', 'marks.enter'), ('hod', 'marks.review'),
  ('hod', 'notice.draft'),

  ('teacher', 'attendance.mark'), ('teacher', 'attendance.view'), ('teacher', 'homework.manage'),
  ('teacher', 'homework.view'), ('teacher', 'marks.enter'), ('teacher', 'notice.draft'),

  ('accountant', 'fees.view'), ('accountant', 'fees.record'),

  ('guardian', 'child.view'),

  ('student', 'self.view')
) AS m (bundle, code) ON m.bundle = b.code
JOIN howdi_org.howdi_org_capabilities c ON c.code = m.code
WHERE b.tenant_kind = 'school';
