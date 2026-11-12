-- PROPOSAL ONLY: Main owns canonical ledger/allocation, owner execution and runtime grants.
-- No migration number assigned. Do not run through migration0036 or bootstrap at runtime.
-- Dependency: the canonical public.users BIGINT primary key.
CREATE TABLE howdi_music_libraries (
 user_id BIGINT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
 version INTEGER NOT NULL CHECK (version > 0),
 document JSONB NOT NULL CHECK (jsonb_typeof(document)='object' AND pg_column_size(document)<=65536),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Main: grant only SELECT/INSERT/UPDATE/DELETE on this table to the identified serving role;
-- no CREATE/ALTER/role management/BYPASSRLS. No public/anon or cross-tenant grants.
-- Deletion/reset is an authenticated update with empty lists; user deletion cascades.
-- Rollback proposal (after preserving any approved user data): DROP TABLE howdi_music_libraries;
