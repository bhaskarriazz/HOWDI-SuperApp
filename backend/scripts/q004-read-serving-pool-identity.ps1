$ErrorActionPreference = "Stop"
$credentialTarget = "HOWDI-Q004-Recovery-Owner-DATABASE_URL"
$psql = "C:\Progra~1\PostgreSQL\16\bin\psql.exe"

if (-not (Test-Path -LiteralPath $psql)) { throw "PostgreSQL 16 psql is unavailable at the verified local installation path." }

if (-not ("HowdiQ004ReadCredential" -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class HowdiQ004ReadCredential {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct CREDENTIAL {
    public UInt32 Flags; public UInt32 Type; public IntPtr TargetName; public IntPtr Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten; public UInt32 CredentialBlobSize;
    public IntPtr CredentialBlob; public UInt32 Persist; public UInt32 AttributeCount; public IntPtr Attributes;
    public IntPtr TargetAlias; public IntPtr UserName;
  }
  [DllImport("Advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool CredRead(string target, UInt32 type, UInt32 flags, out IntPtr credential);
  [DllImport("Advapi32.dll")] public static extern void CredFree(IntPtr buffer);
  public static byte[] Read(string target) {
    IntPtr p; if(!CredRead(target,1,0,out p)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    try { CREDENTIAL c=(CREDENTIAL)Marshal.PtrToStructure(p,typeof(CREDENTIAL)); byte[] b=new byte[c.CredentialBlobSize]; Marshal.Copy(c.CredentialBlob,b,0,b.Length); return b; }
    finally { CredFree(p); }
  }
}
'@
}

$dsn = [Text.Encoding]::UTF8.GetString([HowdiQ004ReadCredential]::Read($credentialTarget))
$uri = [Uri]$dsn
$userInfo = [Uri]::UnescapeDataString($uri.UserInfo).Split(':', 2)
if ($uri.Scheme -notin @('postgres','postgresql') -or $uri.Host -ne '127.0.0.1' -or
    $uri.Port -ne 55433 -or $uri.AbsolutePath -ne '/howdi_b0_preview' -or
    $userInfo.Count -ne 2 -or $userInfo[0] -ne 'howdi_q004_restore_operator') {
  throw "The approved operator credential does not identify the exact loopback recovery database."
}

$env:PGPASSWORD = $userInfo[1]
$sql = @"
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '3s';
SELECT 'operator_probe' AS evidence, current_database() AS database_name, current_user AS effective_role,
       session_user AS login_role, host(inet_server_addr()) AS server_host, inet_server_port() AS server_port,
       current_setting('server_version_num') AS server_version_num;
SELECT 'cluster_identity' AS evidence, system_identifier::text
  FROM pg_catalog.pg_control_system();
SELECT 'loopback_pool_sessions' AS evidence, datname AS database_name, usename AS login_role,
       application_name, host(client_addr) AS client_host, count(*) AS sessions
  FROM pg_catalog.pg_stat_activity
 WHERE datname = 'howdi_b0_preview' AND client_addr = '127.0.0.1'::inet AND pid <> pg_backend_pid()
 GROUP BY datname, usename, application_name, client_addr
 ORDER BY usename, application_name;
SELECT 'role_preflight' AS evidence, rolname, rolcanlogin, rolsuper, rolcreatedb,
       rolcreaterole, rolreplication, rolbypassrls, COALESCE(array_to_string(rolconfig, ','), '') AS role_config
  FROM pg_catalog.pg_roles
 WHERE rolname IN ('howdi_q004_restore_operator', 'howdi_b0_dba', 'howdi_b0_runtime')
 ORDER BY rolname;
SELECT 'role_memberships' AS evidence, member.rolname AS member_role, granted.rolname AS granted_role, m.admin_option
  FROM pg_catalog.pg_auth_members m
  JOIN pg_catalog.pg_roles member ON member.oid = m.member
  JOIN pg_catalog.pg_roles granted ON granted.oid = m.roleid
 WHERE member.rolname IN ('howdi_q004_restore_operator', 'howdi_b0_dba', 'howdi_b0_runtime')
 ORDER BY member.rolname, granted.rolname;
SELECT 'loopback_hba_rules' AS evidence, rule_number, type, database, user_name, address, auth_method, error
  FROM pg_catalog.pg_hba_file_rules
 WHERE type LIKE 'host%' AND address LIKE '127.0.0.1%'
 ORDER BY rule_number;
SELECT 'auth_schema_columns' AS evidence, table_name, column_name, data_type, udt_name,
       is_nullable, character_maximum_length
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND table_name IN ('users', 'user_sessions', 'howdi_connect_profiles', 'user_security_events',
                      'customer_email_verification_tokens', 'customer_auth_identities')
 ORDER BY table_name, ordinal_position;
SELECT 'auth_schema_constraints' AS evidence, c.conrelid::regclass AS table_name, c.conname,
       c.contype, pg_catalog.pg_get_constraintdef(c.oid) AS definition
  FROM pg_catalog.pg_constraint c
 WHERE c.conrelid IN ('public.users'::regclass, 'public.user_sessions'::regclass)
 ORDER BY c.conrelid::regclass::text, c.conname;
SELECT 'runtime_auth_table_privileges' AS evidence, t.table_name,
       has_table_privilege('howdi_b0_runtime', format('public.%I', t.table_name), 'SELECT') AS can_select,
       has_table_privilege('howdi_b0_runtime', format('public.%I', t.table_name), 'INSERT') AS can_insert,
       has_table_privilege('howdi_b0_runtime', format('public.%I', t.table_name), 'UPDATE') AS can_update,
       has_table_privilege('howdi_b0_runtime', format('public.%I', t.table_name), 'DELETE') AS can_delete
  FROM unnest(ARRAY['users', 'user_sessions', 'howdi_connect_profiles', 'user_security_events',
                    'customer_email_verification_tokens']) AS t(table_name)
 WHERE to_regclass(format('public.%I', t.table_name)) IS NOT NULL
 ORDER BY t.table_name;
SELECT 'runtime_auth_sequence_privileges' AS evidence, s.sequence_name,
       has_sequence_privilege('howdi_b0_runtime', s.sequence_name, 'USAGE') AS can_use,
       has_sequence_privilege('howdi_b0_runtime', s.sequence_name, 'SELECT') AS can_select
  FROM unnest(ARRAY['users', 'user_security_events', 'customer_email_verification_tokens']) AS t(table_name)
 CROSS JOIN LATERAL (SELECT pg_get_serial_sequence(format('public.%I', t.table_name), 'id') AS sequence_name) s
 WHERE s.sequence_name IS NOT NULL
 ORDER BY s.sequence_name;
SELECT 'database_inventory' AS evidence, d.datname AS database_name, pg_catalog.pg_get_userbyid(d.datdba) AS owner_role
  FROM pg_catalog.pg_database d
 WHERE d.datname IN (
   'howdi_b0_preview',
   'cw2_q004_wave5_20261115_preview',
   'cw2_q004_wave5_org_20261115_preview',
   'howdi_q004_founder_ledger_test_20261115',
   'cw2_q004_r48_customer_auth_20261122_preview'
 )
 ORDER BY d.datname;
COMMIT;
"@
try {
  # Keep the existing read-only server DB test route active while psql captures
  # pg_stat_activity; its connection pool may close idle sessions quickly.
  $traffic = $null
  $traffic = Start-Job -ScriptBlock {
    for ($i = 0; $i -lt 16; $i++) {
      try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri 'http://127.0.0.1:5050/api/db-test' | Out-Null } catch {}
      Start-Sleep -Milliseconds 200
    }
  }
  & $psql -X -h 127.0.0.1 -p 55433 -U howdi_q004_restore_operator -d howdi_b0_preview -v ON_ERROR_STOP=1 -A -F "`t" -P pager=off -c $sql
  if ($LASTEXITCODE -ne 0) { throw "Read-only PostgreSQL identity probe failed; inspect the sanitized psql error." }
} finally {
  if ($traffic) {
    if ($traffic.State -eq 'Running') { Stop-Job -Job $traffic -ErrorAction SilentlyContinue }
    Remove-Job -Job $traffic -Force -ErrorAction SilentlyContinue
  }
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  $dsn = $null
  $userInfo = $null
  $uri = $null
}
