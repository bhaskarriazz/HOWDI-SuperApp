param([switch]$StartupApproved)
$ErrorActionPreference = "Stop"

if (-not $StartupApproved) {
  throw "Q004 backend startup remains on HOLD; separate startup authorization is required."
}

$credentialTarget = "HOWDI-Q004-Recovery-Runtime-DATABASE_URL"
$orgCredentialTarget = "HOWDI-Q004-Recovery-Org-Runtime-DATABASE_URL"
$backendDir = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $env:LOCALAPPDATA "HOWDI\logs"
$logPath = Join-Path $logDir "q004-preview-backend.log"

if (Get-NetTCPConnection -State Listen -LocalPort 5050 -ErrorAction SilentlyContinue) {
  exit 0
}

if (-not ("HowdiQ004Credential" -as [type])) {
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

$dsn = [Text.Encoding]::UTF8.GetString([HowdiQ004Credential]::Read($credentialTarget))
$uri = [Uri]$dsn
if ($uri.Scheme -notin @("postgres", "postgresql") -or $uri.Host -ne "127.0.0.1" -or $uri.Port -ne 55433 -or $uri.AbsolutePath -ne "/howdi_b0_preview" -or $uri.UserInfo.Split(":", 2)[0] -ne "howdi_b0_runtime") {
  throw "Credential target does not identify the approved restricted preview runtime connection."
}

$orgDsn = [Text.Encoding]::UTF8.GetString([HowdiQ004Credential]::Read($orgCredentialTarget))
$orgUri = [Uri]$orgDsn
if ($orgUri.Scheme -notin @("postgres", "postgresql") -or $orgUri.Host -ne "127.0.0.1" -or $orgUri.Port -ne 55433 -or $orgUri.AbsolutePath -ne "/howdi_org_q004_preview" -or $orgUri.UserInfo.Split(":", 2)[0] -ne "howdi_app") {
  throw "Credential target does not identify the approved restricted organisation preview connection."
}
$env:DATABASE_URL = $dsn
$env:HOWDI_ORG_DATABASE_URL = $orgDsn
$env:NODE_ENV = "development"
$env:PORT = "5050"
$env:HOWDI_PREVIEW_SCHEMA_READY = "1"
$env:HOWDI_PREVIEW_SANDBOX = "1"
$env:HOWDI_PREVIEW_REFERRALS_DISABLED = "1"
# Matches the approved SR-04 forced-relogin cutover; plaintext writes fail closed.
$env:HOWDI_SESSION_TOKEN_MODE = "hash_only"
$env:HOWDI_Q004_PRIVATE_CONTRACTS = "1"
$env:HOWDI_RIDES_PREVIEW = "1"
$env:HOWDI_WORKS_PREVIEW = "1"
$env:HOWDI_V8_CUSTOMER_PREVIEW = "1"
$env:MONEY_DISABLED = "true"
$env:HOWDI_DEV_PAYMENT_SIMULATION = "0"
$env:HOWDI_PAYMENT_PROVIDER = ""
$env:HOWDI_PAYMENT_ADAPTER_SECRET = ""
$env:RAZORPAY_KEY_ID = ""
$env:RAZORPAY_KEY_SECRET = ""
$env:HOWDI_ALLOWED_ORIGINS = "https://beta.howdi.in,https://admin.howdi.in"
$env:HOWDI_PUBLIC_API_URL = "https://api-preview.howdi.in"

New-Item -ItemType Directory -Path $logDir -Force | Out-Null
Set-Location $backendDir
try {
  $backend = Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList 'server.js' -WorkingDirectory $backendDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'q004-preview-backend.stdout.log') -RedirectStandardError (Join-Path $logDir 'q004-preview-backend.stderr.log') -PassThru -Wait
  exit $backend.ExitCode
} finally {
  Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
  Remove-Item Env:HOWDI_ORG_DATABASE_URL -ErrorAction SilentlyContinue
}
