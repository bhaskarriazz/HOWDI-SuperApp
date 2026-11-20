-- Connect P0: explicit owner-controlled disclosure for personal contact and birthday.
-- Birthday defaults to private; public mode exposes month/day only, never birth year.
BEGIN;

CREATE TABLE IF NOT EXISTS howdi_connect_profile_disclosures (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_public BOOLEAN NOT NULL DEFAULT FALSE,
  phone_public BOOLEAN NOT NULL DEFAULT FALSE,
  birthday DATE,
  birthday_visibility VARCHAR(16) NOT NULL DEFAULT 'PRIVATE'
    CHECK (birthday_visibility IN ('PRIVATE','MONTH_DAY')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (birthday IS NOT NULL OR birthday_visibility='PRIVATE'),
  CHECK (birthday IS NULL OR birthday<=CURRENT_DATE)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='howdi_b0_runtime') THEN
    GRANT SELECT, INSERT ON TABLE howdi_connect_profile_disclosures TO howdi_b0_runtime;
    GRANT UPDATE (email_public,phone_public,birthday,birthday_visibility,updated_at)
      ON TABLE howdi_connect_profile_disclosures TO howdi_b0_runtime;
  END IF;
END $$;

COMMIT;
