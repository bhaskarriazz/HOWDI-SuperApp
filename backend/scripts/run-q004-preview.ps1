param([switch]$StartupApproved)
$ErrorActionPreference = 'Stop'
if (-not $StartupApproved) { throw 'Q004 backend startup remains on HOLD; the guarded approval switch is required.' }

$repositoryRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$backendDir = Join-Path $repositoryRoot 'backend'
$dependencyRoot = Join-Path (Split-Path -Parent (Split-Path -Parent $backendDir)) 'howdi-source\backend'
$dependencyDir = Join-Path $dependencyRoot 'node_modules'
$logDir = Join-Path $env:LOCALAPPDATA 'HOWDI\logs'
$runtimeTarget = 'HOWDI-Q004-Recovery-Runtime-DATABASE_URL'
$orgTarget = 'HOWDI-Q004-Recovery-Org-Runtime-DATABASE_URL'
$staffKeyTarget = 'HOWDI-Q004-Admin-STAFF-SECRET-KEY'
$nodePath = (Get-Command node.exe -ErrorAction Stop).Source
$nodeProcess = $null
$runtimeDsn = $null
$orgDsn = $null
$staffKey = $null
$runtimeBytes = $null
$orgBytes = $null
$staffKeyBytes = $null

$existing = @(Get-NetTCPConnection -State Listen -LocalPort 5050 -ErrorAction SilentlyContinue)
if ($existing.Count -gt 0) { throw 'Refusing duplicate startup: port 5050 already has a listener; verify its source first.' }

if (-not (Test-Path -LiteralPath (Join-Path $dependencyDir 'pg'))) { throw 'Approved locked backend dependency directory is unavailable.' }
$sourceLock = Get-FileHash -LiteralPath (Join-Path $backendDir 'package-lock.json') -Algorithm SHA256
$dependencyLock = Get-FileHash -LiteralPath (Join-Path $dependencyRoot 'package-lock.json') -Algorithm SHA256
if ($sourceLock.Hash -ne $dependencyLock.Hash) { throw 'Backend dependency lock differs from the approved installed dependency tree.' }

$git = (Get-Command git.exe -ErrorAction Stop).Source
$sourceSha = (& $git -C $repositoryRoot rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $sourceSha -notmatch '^[0-9a-f]{40}$') { throw 'Cannot establish exact backend source commit.' }
$workStatus = @(& $git -C $repositoryRoot status --porcelain)
if ($LASTEXITCODE -ne 0 -or $workStatus.Count -gt 0) { throw 'Refusing startup from a modified source worktree.' }

if (-not ('HowdiQ004Credential' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class HowdiQ004Credential {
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

try {
  $runtimeBytes = [HowdiQ004Credential]::Read($runtimeTarget)
  $runtimeDsn = [Text.Encoding]::UTF8.GetString($runtimeBytes)
  $runtimeUri = [Uri]$runtimeDsn
  if ($runtimeUri.Scheme -notin @('postgres','postgresql') -or $runtimeUri.Host -ne '127.0.0.1' -or $runtimeUri.Port -ne 55433 -or $runtimeUri.AbsolutePath -ne '/howdi_b0_preview' -or $runtimeUri.UserInfo.Split(':',2)[0] -ne 'howdi_b0_runtime') { throw 'Approved restricted runtime credential target mismatch.' }

  $orgBytes = [HowdiQ004Credential]::Read($orgTarget)
  $orgDsn = [Text.Encoding]::UTF8.GetString($orgBytes)
  $orgUri = [Uri]$orgDsn
  if ($orgUri.Scheme -notin @('postgres','postgresql') -or $orgUri.Host -ne '127.0.0.1' -or $orgUri.Port -ne 55433 -or $orgUri.AbsolutePath -ne '/howdi_org_q004_preview' -or $orgUri.UserInfo.Split(':',2)[0] -ne 'howdi_app') { throw 'Approved restricted organisation runtime credential target mismatch.' }

  $staffKeyBytes = [HowdiQ004Credential]::Read($staffKeyTarget)
  $staffKey = [Text.Encoding]::UTF8.GetString($staffKeyBytes)
  if ($staffKey -notmatch '^[a-fA-F0-9]{64}$') { throw 'Admin MFA key credential is missing or invalid.' }

  $env:DATABASE_URL = $runtimeDsn
  $env:HOWDI_ORG_DATABASE_URL = $orgDsn
  $env:HOWDI_STAFF_SECRET_KEY = $staffKey
  $env:HOWDI_ADMIN_REQUIRE_STAFF = '1'
  $env:HOWDI_ADMIN_SHARED_ALLOWED = '0'
  $env:HOWDI_ADMIN_MONEY_ENABLED = '0'
  $env:NODE_ENV = 'development'
  $env:PORT = '5050'
  $env:HOWDI_PREVIEW_SCHEMA_READY = '1'
  $env:HOWDI_PREVIEW_SANDBOX = '1'
  $env:HOWDI_PREVIEW_REFERRALS_DISABLED = '1'
  $env:HOWDI_SESSION_TOKEN_MODE = 'hash_only'
  $env:HOWDI_Q004_PRIVATE_CONTRACTS = '1'
  $env:HOWDI_RIDES_PREVIEW = '1'
  $env:HOWDI_WORKS_PREVIEW = '1'
  $env:HOWDI_V8_CUSTOMER_PREVIEW = '1'
  $env:MONEY_DISABLED = 'true'
  $env:HOWDI_DEV_PAYMENT_SIMULATION = '0'
  $env:HOWDI_PAYMENT_PROVIDER = ''
  $env:HOWDI_PAYMENT_ADAPTER_SECRET = ''
  $env:RAZORPAY_KEY_ID = ''
  $env:RAZORPAY_KEY_SECRET = ''
  $env:HOWDI_ALLOWED_ORIGINS = 'https://beta.howdi.in'
  $env:HOWDI_PUBLIC_API_URL = 'https://api-preview.howdi.in'
  $env:NODE_PATH = $dependencyDir
  Remove-Item Env:ADMIN_USERNAME -ErrorAction SilentlyContinue
  Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:HOWDI_ADMIN_SHARED_SECRET -ErrorAction SilentlyContinue

  [IO.Directory]::CreateDirectory($logDir) | Out-Null
  $nodeProcess = Start-Process -FilePath $nodePath -ArgumentList 'server.js' -WorkingDirectory $backendDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'q004-preview-backend.stdout.log') -RedirectStandardError (Join-Path $logDir 'q004-preview-backend.stderr.log') -PassThru
  $deadline = (Get-Date).AddSeconds(90)
  do {
    $nodeProcess.Refresh()
    if ($nodeProcess.HasExited) { throw 'Backend process exited before binding; inspect the protected startup logs.' }
    $listeners = @(Get-NetTCPConnection -State Listen -LocalPort 5050 -ErrorAction SilentlyContinue)
    if ($listeners.Count -gt 0) {
      if ($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1' -or $listeners[0].OwningProcess -ne $nodeProcess.Id) { throw 'Unexpected process or non-loopback listener detected on port 5050.' }
      [pscustomobject]@{ BackendPid=$nodeProcess.Id; Listener='127.0.0.1:5050'; SourceSha=$sourceSha; DependencyLockSha256=$sourceLock.Hash.ToLowerInvariant(); AdminMfaKey='valid Credential Manager value loaded'; SharedAdminLogin='disabled'; MoneyDisabled=$true } | ConvertTo-Json -Compress
      break
    }
    Start-Sleep -Seconds 1
  } while ((Get-Date) -lt $deadline)
  if ((Get-Date) -ge $deadline -and -not (Get-NetTCPConnection -State Listen -LocalPort 5050 -ErrorAction SilentlyContinue)) { throw 'Backend did not bind loopback port 5050 within 90 seconds; inspect protected startup logs.' }
} finally {
  if ($null -ne $runtimeBytes) { [Array]::Clear($runtimeBytes,0,$runtimeBytes.Length) }
  if ($null -ne $orgBytes) { [Array]::Clear($orgBytes,0,$orgBytes.Length) }
  if ($null -ne $staffKeyBytes) { [Array]::Clear($staffKeyBytes,0,$staffKeyBytes.Length) }
  $runtimeDsn=$null; $orgDsn=$null; $staffKey=$null
  foreach ($name in @('DATABASE_URL','HOWDI_ORG_DATABASE_URL','HOWDI_STAFF_SECRET_KEY','HOWDI_ADMIN_REQUIRE_STAFF','HOWDI_ADMIN_SHARED_ALLOWED','HOWDI_ADMIN_MONEY_ENABLED','NODE_PATH','ADMIN_USERNAME','ADMIN_PASSWORD','HOWDI_ADMIN_SHARED_SECRET')) { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }
}
