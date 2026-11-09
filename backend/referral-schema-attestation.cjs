'use strict';

const ALLOWED_STATUS = Object.freeze(['INVITED', 'REGISTERED', 'QUALIFIED', 'REWARDED', 'EXPIRED']);

const STRUCTURE_SQL = `
WITH required_columns AS (
  SELECT * FROM (VALUES
    ('user_referral_profiles','user_id','bigint',false,NULL::int),
    ('user_referral_profiles','referral_code','character varying',false,40),
    ('user_referral_profiles','total_invites','integer',false,NULL::int),
    ('user_referral_profiles','successful_referrals','integer',false,NULL::int),
    ('user_referral_profiles','pending_referrals','integer',false,NULL::int),
    ('user_referral_profiles','total_rewards','numeric',false,NULL::int),
    ('user_referrals','status','character varying',false,30),
    ('user_referrals','reward_amount','numeric',false,NULL::int)
  ) AS v(table_name,column_name,data_type,nullable,max_len)
), column_check AS (
  SELECT bool_and(c.column_name IS NOT NULL
    AND c.data_type = v.data_type
    AND (v.nullable OR c.is_nullable = 'NO')
    AND (v.max_len IS NULL OR c.character_maximum_length = v.max_len)) AS ok
  FROM required_columns v
  LEFT JOIN information_schema.columns c
    ON c.table_schema='public' AND c.table_name=v.table_name AND c.column_name=v.column_name
), relation_check AS (
  SELECT
    (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname='user_referral_profiles' AND c.relkind IN ('r','p')) = 1
    AND
    (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname='user_referrals' AND c.relkind IN ('r','p')) = 1 AS ok
), default_check AS (
  SELECT bool_and(
    CASE v.column_name
      WHEN 'status' THEN regexp_replace(coalesce(c.column_default,''), '[[:space:]]+', '', 'g') ~* '^''INVITED''::character varying$'
      WHEN 'total_invites' THEN regexp_replace(replace(coalesce(c.column_default,''),'(0)','0'), '[[:space:]]+', '', 'g') ~ '^0(?:::(integer|numeric))?$'
      WHEN 'successful_referrals' THEN regexp_replace(replace(coalesce(c.column_default,''),'(0)','0'), '[[:space:]]+', '', 'g') ~ '^0(?:::(integer|numeric))?$'
      WHEN 'pending_referrals' THEN regexp_replace(replace(coalesce(c.column_default,''),'(0)','0'), '[[:space:]]+', '', 'g') ~ '^0(?:::(integer|numeric))?$'
      WHEN 'total_rewards' THEN regexp_replace(replace(coalesce(c.column_default,''),'(0)','0'), '[[:space:]]+', '', 'g') ~ '^0(?:::(integer|numeric))?$'
      WHEN 'reward_amount' THEN regexp_replace(replace(coalesce(c.column_default,''),'(0)','0'), '[[:space:]]+', '', 'g') ~ '^0(?:::(integer|numeric))?$'
      ELSE false
    END
  ) AS ok
  FROM (VALUES
    ('user_referral_profiles','total_invites'),('user_referral_profiles','successful_referrals'),
    ('user_referral_profiles','pending_referrals'),('user_referral_profiles','total_rewards'),
    ('user_referrals','status'),('user_referrals','reward_amount')
  ) AS v(table_name,column_name)
  JOIN information_schema.columns c
    ON c.table_schema='public' AND c.table_name=v.table_name AND c.column_name=v.column_name
), constraints_check AS (
  SELECT bool_and(
    con.convalidated IS TRUE
    AND regexp_replace(lower(pg_get_constraintdef(con.oid, false)), '[[:space:]]+', '', 'g') IN (
      'check((status=any(array[''invited''::charactervarying,''registered''::charactervarying,''qualified''::charactervarying,''rewarded''::charactervarying,''expired''::charactervarying]::charactervarying[])))',
      'check((status=any(array[''invited''::charactervarying,''registered''::charactervarying,''qualified''::charactervarying,''rewarded''::charactervarying,''expired''::charactervarying])))'
    )
  ) AS ok
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid=con.conrelid
  JOIN pg_namespace ns ON ns.oid=rel.relnamespace
  WHERE ns.nspname='public' AND rel.relname='user_referrals'
    AND con.conname='user_referrals_status_contract_ck'
), counter_constraints_check AS (
  SELECT count(*)=3 AND bool_and(con.convalidated IS TRUE) AS ok
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid=con.conrelid
  JOIN pg_namespace ns ON ns.oid=rel.relnamespace
  WHERE ns.nspname='public' AND rel.relname='user_referral_profiles'
    AND con.conname IN (
      'user_referral_profiles_total_invites_nonnegative_ck',
      'user_referral_profiles_successful_referrals_nonnegative_ck',
      'user_referral_profiles_pending_referrals_nonnegative_ck'
    )
), index_check AS (
  SELECT count(*)=1 AND bool_and(
    i.indisvalid AND i.indisready AND i.indislive
    AND i.indpred IS NULL AND i.indexprs IS NULL
    AND i.indnkeyatts=2 AND i.indnatts=2
    AND am.amname='btree'
    AND idx.relowner=tbl.relowner
    AND a1.attname='referrer_user_id' AND a2.attname='created_at'
    AND (i.indoption[0] & 1)=0 AND (i.indoption[1] & 1)=1
    AND regexp_replace(lower(pg_get_indexdef(i.indexrelid)), '[[:space:]]+', '', 'g') ~
      '^createindexuser_referrals_referrer_created_idxon(public\\.)?user_referralsusingbtree\\(referrer_user_id,created_atdesc\\)$'
  ) AS ok
  FROM pg_index i
  JOIN pg_class idx ON idx.oid=i.indexrelid
  JOIN pg_class tbl ON tbl.oid=i.indrelid
  JOIN pg_namespace ns ON ns.oid=tbl.relnamespace
  JOIN pg_am am ON am.oid=idx.relam
  JOIN pg_attribute a1 ON a1.attrelid=tbl.oid AND a1.attnum=i.indkey[0]
  JOIN pg_attribute a2 ON a2.attrelid=tbl.oid AND a2.attnum=i.indkey[1]
  WHERE ns.nspname='public' AND tbl.relname='user_referrals'
    AND idx.relname='user_referrals_referrer_created_idx'
), privilege_check AS (
  SELECT
    has_table_privilege($1,'public.user_referral_profiles','SELECT') AND
    has_table_privilege($1,'public.user_referral_profiles','INSERT') AND
    has_table_privilege($1,'public.user_referral_profiles','UPDATE') AND
    has_table_privilege($1,'public.user_referral_profiles','DELETE') AND
    has_table_privilege($1,'public.user_referrals','SELECT') AND
    has_table_privilege($1,'public.user_referrals','INSERT') AND
    has_table_privilege($1,'public.user_referrals','UPDATE') AND
    has_table_privilege($1,'public.user_referrals','DELETE') AND
    NOT has_table_privilege($1,'public.user_referral_profiles','TRUNCATE') AND
    NOT has_table_privilege($1,'public.user_referral_profiles','TRIGGER') AND
    NOT has_table_privilege($1,'public.user_referral_profiles','REFERENCES') AND
    NOT has_table_privilege($1,'public.user_referrals','TRUNCATE') AND
    NOT has_table_privilege($1,'public.user_referrals','TRIGGER') AND
    NOT has_table_privilege($1,'public.user_referrals','REFERENCES') AND
    has_schema_privilege($1,'public','USAGE') AND
    NOT has_schema_privilege($1,'public','CREATE') AND
    NOT EXISTS (SELECT 1 FROM pg_roles sr WHERE sr.rolname=$1 AND (sr.rolsuper OR sr.rolcreaterole OR sr.rolcreatedb OR sr.rolreplication OR sr.rolbypassrls)) AND
    NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles sr ON sr.rolname=$1
      WHERE n.nspname='public' AND c.relname IN ('user_referral_profiles','user_referrals') AND c.relowner=sr.oid) AND
    NOT EXISTS (
      SELECT 1 FROM (
        SELECT c.relowner AS owner_oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relname IN ('user_referral_profiles','user_referrals')
        UNION
        SELECT nspowner FROM pg_namespace WHERE nspname='public'
      ) owners
      WHERE pg_has_role((SELECT oid FROM pg_roles WHERE rolname=$1), owners.owner_oid, 'SET')
    ) AND
    NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) acl
      WHERE n.nspname='public' AND c.relname IN ('user_referral_profiles','user_referrals')
        AND acl.grantee=(SELECT oid FROM pg_roles WHERE rolname=$1)
        AND (acl.is_grantable OR acl.privilege_type NOT IN ('SELECT','INSERT','UPDATE','DELETE'))
    ) AND
    NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) acl
      WHERE n.nspname='public' AND c.relname IN ('user_referral_profiles','user_referrals')
        AND acl.grantee=0 AND acl.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')
    ) AS ok
), role_membership_check AS (
  SELECT NOT EXISTS (
    WITH RECURSIVE member_roles(oid) AS (
      SELECT oid FROM pg_roles WHERE rolname=$1
      UNION
      SELECT m.roleid FROM pg_auth_members m JOIN member_roles mr ON m.member=mr.oid
    )
    SELECT 1 FROM member_roles mr JOIN pg_roles r ON r.oid=mr.oid
    WHERE r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
  ) AS ok
)
SELECT COALESCE((SELECT ok FROM column_check),false)
  AND COALESCE((SELECT ok FROM default_check),false)
  AND COALESCE((SELECT ok FROM constraints_check),false)
  AND COALESCE((SELECT ok FROM counter_constraints_check),false)
  AND COALESCE((SELECT ok FROM relation_check),false)
  AND COALESCE((SELECT ok FROM index_check),false)
  AND COALESCE((SELECT ok FROM privilege_check),false)
  AND COALESCE((SELECT ok FROM role_membership_check),false) AS ready,
  (SELECT ok FROM column_check) AS columns_ok,
  (SELECT ok FROM default_check) AS defaults_ok,
  (SELECT ok FROM constraints_check) AS constraints_ok,
  (SELECT ok FROM counter_constraints_check) AS counter_constraints_ok,
  (SELECT ok FROM relation_check) AS relations_ok,
  (SELECT ok FROM index_check) AS indexes_ok,
  (SELECT ok FROM privilege_check) AS privileges_ok,
  (SELECT ok FROM role_membership_check) AS role_membership_ok;`;

async function attestReferralSchema(pool, { servingRole }) {
  if (!pool || typeof pool.query !== 'function' || typeof servingRole !== 'string' || !servingRole.trim()) {
    return { ready: false, reason: 'INVALID_ATTESTATION_INPUT' };
  }
  try {
    const result = await pool.query(STRUCTURE_SQL, [servingRole]);
    const row = result.rows?.[0] || {};
    return {
      ready: row.ready === true,
      checks: {
        columns: row.columns_ok === true,
        defaults: row.defaults_ok === true,
        constraints: row.constraints_ok === true,
        counterConstraints: row.counter_constraints_ok === true,
        relations: row.relations_ok === true,
        indexes: row.indexes_ok === true,
        privileges: row.privileges_ok === true,
        roleMembership: row.role_membership_ok === true
      }
    };
  } catch (error) {
    return { ready: false, reason: 'ATTESTATION_QUERY_FAILED' };
  }
}

module.exports = { ALLOWED_STATUS, STRUCTURE_SQL, attestReferralSchema };
