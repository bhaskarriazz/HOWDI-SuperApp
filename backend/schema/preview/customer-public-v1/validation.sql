-- Read-only owner/operator validation. No customer records or secrets returned.
-- This does not accept the blocked baseline or grant permission to initialize it.
BEGIN READ ONLY;
SELECT current_database() AS database_name, current_user AS operator,
       inet_server_addr() AS listener_address, inet_server_port() AS listener_port,
       current_setting('server_version') AS server_version;
SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
       rolreplication, rolbypassrls
FROM pg_roles WHERE rolname IN ('howdi_b0_dba','howdi_b0_runtime') ORDER BY rolname;
SELECT has_database_privilege('howdi_b0_runtime',current_database(),'CONNECT') AS runtime_connect;
SELECT member.rolname AS member, parent.rolname AS inherited_role,
       membership.admin_option
FROM pg_auth_members membership
JOIN pg_roles member ON member.oid=membership.member
JOIN pg_roles parent ON parent.oid=membership.roleid
WHERE member.rolname='howdi_b0_runtime' ORDER BY parent.rolname;
SELECT n.nspname, pg_get_userbyid(n.nspowner) AS owner,
       has_schema_privilege('howdi_b0_runtime',n.oid,'USAGE') AS runtime_usage,
       has_schema_privilege('howdi_b0_runtime',n.oid,'CREATE') AS runtime_create
FROM pg_namespace n WHERE n.nspname='public';
SELECT c.relname, c.relkind, pg_get_userbyid(c.relowner) AS owner,
       c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND
      (c.relname IN ('user_notifications','user_messages','support_tickets',
                    'user_subscriptions','subscription_billing_history')
       OR c.relname ~* 'referral')
ORDER BY c.relname;
-- All twelve explicit referral isolation exclusions must be absent from a NEW
-- initialized preview. Existing legacy/production data is never dropped here.
SELECT expected.name, to_regclass('public.'||expected.name) IS NULL AS absent
FROM unnest(ARRAY[
 'user_referral_profiles','user_referrals','howdi_referral_codes',
 'howdi_referrals','howdi_referral_events','howdi_connect_space_referrals',
 'howdi_connect_creator_invites','howdi_connect_creator_invite_redemptions',
 'howdi_connect_opportunity_referrals','howdi_connect_learning_referrals',
 'howdi_shop_referral_events_v162d','howdi_learning_referral_events_v163c'
]) AS expected(name) ORDER BY expected.name;
SELECT table_name,column_name,data_type,is_nullable,column_default
FROM information_schema.columns
WHERE table_schema='public' AND table_name IN
 ('user_notifications','user_messages','support_tickets',
  'user_subscriptions','subscription_billing_history')
ORDER BY table_name,ordinal_position;
SELECT tablename,policyname,permissive,roles,cmd
FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname;
SELECT table_name,grantee,privilege_type
FROM information_schema.role_table_grants
WHERE table_schema='public' AND grantee='howdi_b0_runtime'
ORDER BY table_name,privilege_type;
SELECT table_name,column_name,grantee,privilege_type
FROM information_schema.role_column_grants
WHERE table_schema='public' AND grantee='howdi_b0_runtime'
ORDER BY table_name,column_name,privilege_type;
SELECT c.relname,
       has_sequence_privilege('howdi_b0_runtime',c.oid,'USAGE') AS runtime_usage,
       has_sequence_privilege('howdi_b0_runtime',c.oid,'SELECT') AS runtime_select,
       has_sequence_privilege('howdi_b0_runtime',c.oid,'UPDATE') AS runtime_update
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind='S' ORDER BY c.relname;
ROLLBACK;
