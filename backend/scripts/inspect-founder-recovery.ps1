param([ValidateRange(1, 2147483647)][int]$RequestId = 3)
$ErrorActionPreference = 'Stop'

# Read-only request inspection. Uses the existing Windows Credential Manager
# entry; the credential is inherited by Node only and never placed in argv/output.
$repositoryRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$backendDir = Join-Path $repositoryRoot 'backend'
$dependencyRoot = Join-Path (Split-Path -Parent (Split-Path -Parent $backendDir)) 'howdi-source\backend'
$dependencyDir = Join-Path $dependencyRoot 'node_modules'
$runtimeTarget = 'HOWDI-Q004-Recovery-Owner-DATABASE_URL'
$credentialBytes = $null
$databaseUrl = $null
$priorDatabaseUrl = $env:DATABASE_URL
$priorLockHours = $env:HOWDI_FOUNDER_RECOVERY_LOCK_HOURS
$priorNodePath = $env:NODE_PATH
$priorVerifiedEmail = $env:HOWDI_RECOVERY_VERIFIED_EMAIL
$verifiedEmail = $null
$emailBstr = [IntPtr]::Zero

if (-not ('HowdiFounderRecoveryCredential' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class HowdiFounderRecoveryCredential {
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
  $credentialBytes = [HowdiFounderRecoveryCredential]::Read($runtimeTarget)
  $databaseUrl = [Text.Encoding]::UTF8.GetString($credentialBytes)
  $uri = [Uri]$databaseUrl
  if ($uri.Scheme -notin @('postgres','postgresql') -or $uri.Host -ne '127.0.0.1' -or $uri.Port -ne 55433 -or $uri.AbsolutePath -ne '/howdi_b0_preview' -or $uri.UserInfo.Split(':',2)[0] -ne 'howdi_q004_restore_operator') {
    throw 'Protected recovery credential target does not match the approved isolated preview database.'
  }
  if (-not (Test-Path -LiteralPath (Join-Path $dependencyDir 'pg'))) { throw 'Approved locked PostgreSQL client dependency is unavailable.' }
  $sourceLock = Get-FileHash -LiteralPath (Join-Path $backendDir 'package-lock.json') -Algorithm SHA256
  $dependencyLock = Get-FileHash -LiteralPath (Join-Path $dependencyRoot 'package-lock.json') -Algorithm SHA256
  if ($sourceLock.Hash -ne $dependencyLock.Hash) { throw 'PostgreSQL client dependency lock does not match this source.' }
  $node = (Get-Command node.exe -ErrorAction Stop).Source
  $env:DATABASE_URL = $databaseUrl
  $env:HOWDI_FOUNDER_RECOVERY_LOCK_HOURS = '24'
  $env:NODE_PATH = $dependencyDir
  $secureMailbox = Read-Host -Prompt 'Enter the Founder mailbox shown by the authorized Gmail profile (input hidden)' -AsSecureString
  if ($null -eq $secureMailbox -or $secureMailbox.Length -lt 5) { throw 'A verified Founder mailbox is required for comparison.' }
  $emailBstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureMailbox)
  $verifiedEmail = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($emailBstr)
  $env:HOWDI_RECOVERY_VERIFIED_EMAIL = $verifiedEmail
  & $node (Join-Path $backendDir 'scripts\founder-recovery.cjs') inspect --id $RequestId
  if ($LASTEXITCODE -ne 0) { throw 'Read-only recovery inspection returned a non-zero status.' }
}
finally {
  if ($null -eq $priorDatabaseUrl) { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue } else { $env:DATABASE_URL = $priorDatabaseUrl }
  if ($null -eq $priorLockHours) { Remove-Item Env:HOWDI_FOUNDER_RECOVERY_LOCK_HOURS -ErrorAction SilentlyContinue } else { $env:HOWDI_FOUNDER_RECOVERY_LOCK_HOURS = $priorLockHours }
  if ($null -eq $priorNodePath) { Remove-Item Env:NODE_PATH -ErrorAction SilentlyContinue } else { $env:NODE_PATH = $priorNodePath }
  if ($null -eq $priorVerifiedEmail) { Remove-Item Env:HOWDI_RECOVERY_VERIFIED_EMAIL -ErrorAction SilentlyContinue } else { $env:HOWDI_RECOVERY_VERIFIED_EMAIL = $priorVerifiedEmail }
  if ($credentialBytes) { [Array]::Clear($credentialBytes, 0, $credentialBytes.Length) }
  if ($emailBstr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($emailBstr) }
  $secureMailbox = $null
  $verifiedEmail = $null
  $databaseUrl = $null
}
