-- 0019 (down): _preview databases only.
DROP TABLE IF EXISTS howdi_org.howdi_school_homework_submissions;
DROP INDEX IF EXISTS howdi_org.howdi_school_homework_code_uq;
ALTER TABLE howdi_org.howdi_school_homework DROP CONSTRAINT IF EXISTS howdi_school_homework_code_chk;
ALTER TABLE howdi_org.howdi_school_homework DROP COLUMN IF EXISTS public_code;
