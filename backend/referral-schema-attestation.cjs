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
    ON c.table_schema = 'public' AND c.table_name = v.table_name AND c.column_name = v.column_name
), constraints_check AS (
  SELECT bool_and(con.convalidated IS TRUE AND pg_get_constraintdef(con.oid, false) IS NOT NULL) AS ok
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = rel.relnamespace
  WHERE ns.nspname='public' AND rel.relname='user_referrals'
    AND con.conname='user_referrals_status_contract_ck'
), rel_check AS (
  SELECT bool_and(c.relkind IN ('r','p')) AS ok
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relname IN ('user_referral_profiles','user_referrals')
), index_check AS (
  SELECT bool_and(i.indisvalid AND i.indisready AND i.indislive
    AND am.amname='btree' AND pg_get_indexdef(i.indexrelid) LIKE '%referrer_user_id%created_at%') AS ok
  FROM pg_index i JOIN pg_class ix ON ix.oid=i.indexrelid
  JOIN pg_class tbl ON tbl.oid=i.indrelid JOIN pg_namespace ns ON ns.oid=tbl.relnamespace
  JOIN pg_am am ON am.oid=ix.relam
  WHERE ns.nspname='public' AND ix.relname='user_referrals_referrer_created_idx'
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
    NOT has_schema_privilege($1,'public','CREATE') AS ok
)
SELECT COALESCE((SELECT ok FROM column_check),false)
  AND COALESCE((SELECT ok FROM constraints_check),false)
  AND COALESCE((SELECT ok FROM rel_check),false)
  AND COALESCE((SELECT ok FROM index_check),false)
  AND COALESCE((SELECT ok FROM privilege_check),false) AS ready,
  (SELECT ok FROM column_check) AS columns_ok,
  (SELECT ok FROM constraints_check) AS constraints_ok,
  (SELECT ok FROM rel_check) AS relations_ok,
  (SELECT ok FROM index_check) AS indexes_ok,
  (SELECT ok FROM privilege_check) AS privileges_ok;`;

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
        constraints: row.constraints_ok === true,
        relations: row.relations_ok === true,
        indexes: row.indexes_ok === true,
        privileges: row.privileges_ok === true
      }
    };
  } catch (error) {
    return { ready: false, reason: 'ATTESTATION_QUERY_FAILED' };
  }
}

module.exports = { ALLOWED_STATUS, STRUCTURE_SQL, attestReferralSchema };
