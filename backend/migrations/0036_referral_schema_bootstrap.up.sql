-- 0036_referral_schema_bootstrap (owner-operated, transactional)
-- This migration is intentionally separate from runtime startup.  It is safe to
-- run only with the owner/bootstrap role; the serving role must have no DDL.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';
SELECT pg_advisory_xact_lock(hashtextextended('howdi.referral.schema.v1', 0));

DO $bootstrap$
DECLARE
  users_kind "char";
  rel_kind "char";
  status_constraint_count integer;
  status_constraint_def text;
  status_constraint_norm text;
BEGIN
  SELECT c.relkind INTO users_kind
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'users';
  IF users_kind IS DISTINCT FROM 'r' AND users_kind IS DISTINCT FROM 'p' THEN
    RAISE EXCEPTION 'REFERRAL_BOOTSTRAP_USERS_TABLE_MISSING_OR_INVALID';
  END IF;

  SELECT c.relkind INTO rel_kind
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'user_referral_profiles';
  IF rel_kind IS NULL THEN
    CREATE TABLE public.user_referral_profiles (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
      referral_code VARCHAR(40) NOT NULL UNIQUE,
      total_invites INTEGER NOT NULL DEFAULT 0,
      successful_referrals INTEGER NOT NULL DEFAULT 0,
      pending_referrals INTEGER NOT NULL DEFAULT 0,
      total_rewards NUMERIC(12,2) NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT user_referral_profiles_total_invites_nonnegative_ck CHECK (total_invites >= 0),
      CONSTRAINT user_referral_profiles_successful_referrals_nonnegative_ck CHECK (successful_referrals >= 0),
      CONSTRAINT user_referral_profiles_pending_referrals_nonnegative_ck CHECK (pending_referrals >= 0)
    );
  ELSIF rel_kind NOT IN ('r','p') THEN
    RAISE EXCEPTION 'REFERRAL_BOOTSTRAP_PROFILES_RELKIND_INVALID';
  END IF;

  SELECT c.relkind INTO rel_kind
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'user_referrals';
  IF rel_kind IS NULL THEN
    CREATE TABLE public.user_referrals (
      id BIGSERIAL PRIMARY KEY,
      referrer_user_id BIGINT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
      referred_user_id BIGINT REFERENCES public.users(id) ON DELETE SET NULL,
      referral_code VARCHAR(40) NOT NULL,
      referred_name VARCHAR(180),
      referred_email VARCHAR(220),
      referral_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
      status VARCHAR(30) NOT NULL DEFAULT 'INVITED',
      reward_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      reward_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
      completed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT user_referrals_status_contract_ck CHECK (status IN ('INVITED','REGISTERED','QUALIFIED','REWARDED','EXPIRED'))
    );
  ELSIF rel_kind NOT IN ('r','p') THEN
    RAISE EXCEPTION 'REFERRAL_BOOTSTRAP_REFERRALS_RELKIND_INVALID';
  END IF;

  -- Additive compatibility only: missing columns are introduced with safe
  -- defaults; incompatible existing columns are rejected below before commit.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='user_referral_profiles' AND column_name='pending_referrals') THEN
    ALTER TABLE public.user_referral_profiles ADD COLUMN pending_referrals INTEGER NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='user_referral_profiles' AND column_name='total_rewards') THEN
    ALTER TABLE public.user_referral_profiles ADD COLUMN total_rewards NUMERIC(12,2) NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='user_referrals' AND column_name='status') THEN
    ALTER TABLE public.user_referrals ADD COLUMN status VARCHAR(30) NOT NULL DEFAULT 'INVITED';
  END IF;

  -- Existing rows are never rewritten.  Validate every required column contract.
  IF EXISTS (
    SELECT 1 FROM (VALUES
      ('user_referral_profiles','user_id','bigint','NO',NULL::text,NULL::integer),
      ('user_referral_profiles','referral_code','character varying','NO',NULL::text,40),
      ('user_referral_profiles','total_invites','integer','NO','0',NULL::integer),
      ('user_referral_profiles','successful_referrals','integer','NO','0',NULL::integer),
      ('user_referral_profiles','pending_referrals','integer','NO','0',NULL::integer),
      ('user_referral_profiles','total_rewards','numeric','NO','0',NULL::integer),
      ('user_referrals','status','character varying','NO','''INVITED''::character varying',30),
      ('user_referrals','reward_amount','numeric','NO','0',NULL::integer)
    ) AS expected(table_name,column_name,data_type,is_nullable,default_hint,max_len)
    LEFT JOIN information_schema.columns c
      ON c.table_schema = 'public' AND c.table_name = expected.table_name AND c.column_name = expected.column_name
    WHERE c.column_name IS NULL
       OR c.data_type IS DISTINCT FROM expected.data_type
       OR c.is_nullable IS DISTINCT FROM expected.is_nullable
       OR (expected.max_len IS NOT NULL AND c.character_maximum_length IS DISTINCT FROM expected.max_len)
       OR (expected.default_hint = '0' AND replace(replace(coalesce(c.column_default,''),' ',''),'(0)','0') !~ '^0(?:::(integer|numeric))?$')
       OR (expected.default_hint = '''INVITED''::character varying' AND coalesce(c.column_default,'') !~* '^''INVITED''::character varying$')
  ) THEN
    RAISE EXCEPTION 'REFERRAL_BOOTSTRAP_COLUMN_CONTRACT_MISMATCH';
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_referral_profiles WHERE total_invites < 0 OR successful_referrals < 0 OR pending_referrals < 0) THEN
    RAISE EXCEPTION 'REFERRAL_BOOTSTRAP_NEGATIVE_COUNTER_DATA';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.user_referral_profiles'::regclass AND conname='user_referral_profiles_total_invites_nonnegative_ck') THEN
    ALTER TABLE public.user_referral_profiles ADD CONSTRAINT user_referral_profiles_total_invites_nonnegative_ck CHECK (total_invites >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.user_referral_profiles'::regclass AND conname='user_referral_profiles_successful_referrals_nonnegative_ck') THEN
    ALTER TABLE public.user_referral_profiles ADD CONSTRAINT user_referral_profiles_successful_referrals_nonnegative_ck CHECK (successful_referrals >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.user_referral_profiles'::regclass AND conname='user_referral_profiles_pending_referrals_nonnegative_ck') THEN
    ALTER TABLE public.user_referral_profiles ADD CONSTRAINT user_referral_profiles_pending_referrals_nonnegative_ck CHECK (pending_referrals >= 0);
  END IF;
  IF EXISTS (SELECT 1 FROM public.user_referrals WHERE status NOT IN ('INVITED','REGISTERED','QUALIFIED','REWARDED','EXPIRED')) THEN
    RAISE EXCEPTION 'REFERRAL_BOOTSTRAP_INVALID_STATUS_DATA';
  END IF;

  SELECT count(*), max(pg_get_constraintdef(con.oid, false))
    INTO status_constraint_count, status_constraint_def
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace ns ON ns.oid = rel.relnamespace
   WHERE ns.nspname='public' AND rel.relname='user_referrals'
     AND con.conname='user_referrals_status_contract_ck';
  IF status_constraint_count = 0 THEN
    ALTER TABLE public.user_referrals ADD CONSTRAINT user_referrals_status_contract_ck
      CHECK (status IN ('INVITED','REGISTERED','QUALIFIED','REWARDED','EXPIRED'));
  ELSE
    -- PostgreSQL deparses an IN-list as an exact ANY(ARRAY[...]) form.
    -- Accept only that canonical expression; OR/NULL/LIKE/regex/CASE and
    -- widened ANY expressions do not match and are rejected.
    status_constraint_norm := regexp_replace(lower(coalesce(status_constraint_def,'')), '[[:space:]]+', '', 'g');
    IF status_constraint_norm NOT IN (
      'check((status=any(array[''invited''::charactervarying,''registered''::charactervarying,''qualified''::charactervarying,''rewarded''::charactervarying,''expired''::charactervarying]::charactervarying[])))',
      'check((status=any(array[''invited''::charactervarying,''registered''::charactervarying,''qualified''::charactervarying,''rewarded''::charactervarying,''expired''::charactervarying])))'
    ) THEN
      RAISE EXCEPTION 'REFERRAL_BOOTSTRAP_STATUS_CONSTRAINT_INCOMPATIBLE';
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND tablename='user_referrals' AND indexname='user_referrals_referrer_created_idx') THEN
    CREATE INDEX user_referrals_referrer_created_idx ON public.user_referrals(referrer_user_id, created_at DESC);
  END IF;
END
$bootstrap$;

COMMIT;
