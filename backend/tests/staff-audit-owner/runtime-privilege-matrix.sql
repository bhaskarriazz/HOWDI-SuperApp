\set ON_ERROR_STOP 0
\echo 'T1 INSERT (allowed)'
INSERT INTO howdi_staff_audit(actor_label,action) VALUES('test','ROW_OK');
\echo 'T2 UPDATE (must fail)'
UPDATE howdi_staff_audit SET action='X';
\echo 'T3 DELETE (must fail)'
DELETE FROM howdi_staff_audit;
\echo 'T4 TRUNCATE (must fail)'
TRUNCATE howdi_staff_audit;
\echo 'T5 ALTER TABLE (must fail)'
ALTER TABLE howdi_staff_audit ADD COLUMN x int;
\echo 'T6 DROP TABLE (must fail)'
DROP TABLE howdi_staff_audit;
\echo 'T7 disable trigger (must fail)'
ALTER TABLE howdi_staff_audit DISABLE TRIGGER howdi_staff_audit_ro_trg;
\echo 'T8 replace trigger function (must fail)'
CREATE OR REPLACE FUNCTION howdi_staff_audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
\echo 'T9 create trigger (must fail)'
CREATE TRIGGER t_evil BEFORE UPDATE ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION howdi_staff_audit_append_only();
\echo 'T10 become owner via SET ROLE (must fail)'
SET ROLE howdi_owner;
\echo 'T11 membership in owner role (expect f)'
SELECT pg_has_role(current_user,'howdi_owner','MEMBER') AS member_of_owner;
\echo 'T12 owner of audit objects (expect not howdi_rt)'
SELECT tableowner FROM pg_tables WHERE tablename='howdi_staff_audit';
\echo 'T13 row count (expect 1, rows intact)'
SELECT count(*) FROM howdi_staff_audit;
\echo 'T14 CREATE in public schema (must fail)'
CREATE TABLE evil_public(id int);
