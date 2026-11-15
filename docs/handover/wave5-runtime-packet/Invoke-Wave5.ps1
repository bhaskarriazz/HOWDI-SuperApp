#requires -Version 5.1
<#
Credential-free operator entry point. Without -Execute, mutation operations are
PLAN_ONLY and do not read credentials. The default preflight is read-only and
uses only the approved owner credential. Individual final authorization is
required before -Execute; this packet itself does not supply that authorization.
No secret is passed on the command line, written to a file, or printed.
#>
[CmdletBinding()]
param(
    [ValidateSet('preflight','create-databases','restore-customer','restore-organisation','apply-hba','rollback-hba','cleanup-databases','apply-referral','rollback-referral')]
    [string]$Operation = 'preflight',
    [string]$RepositoryRoot,
    [string]$ArchiveDirectory = 'C:\Users\Temp\Documents\Codex\2026-11-11\howdi-q-004-p0-founder-confirmed\work\evidence\wave5-runtime-20261115',
    [string]$StateDirectory = (Join-Path $env:LOCALAPPDATA 'HOWDI\Q004-Wave5-20261115\operator-state'),
    [string]$ApprovalFile,
    [string]$DependencyDirectory = 'C:\Users\Temp\Documents\Codex\2026-11-11\howdi-q-004-p0-founder-confirmed\work\howdi-source\backend',
    [string]$ReportFile,
    [string]$RunId,
    [switch]$Execute
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$q004Process = $null
$q004Start = $null
$q004Secrets = @()
$q004Exit = 1
$q004Stage = 'PATH_VALIDATION'

function Stop-Q004([string]$Code) { throw $Code }
function Resolve-Q004Path([string]$Value) {
    if ([string]::IsNullOrWhiteSpace($Value) -or $Value.IndexOfAny([char[]]@([char]0,[char]10,[char]13)) -ge 0) {
        Stop-Q004 'OPERATOR_PATH_INVALID'
    }
    return [IO.Path]::GetFullPath($Value)
}
function Test-Q004Within([string]$Candidate, [string]$Parent) {
    $q004Prefix = $Parent.TrimEnd([char[]]@('\','/')) + [IO.Path]::DirectorySeparatorChar
    return $Candidate.Equals($Parent, [StringComparison]::OrdinalIgnoreCase) -or $Candidate.StartsWith($q004Prefix, [StringComparison]::OrdinalIgnoreCase)
}
function ConvertTo-Q004Argument([string]$Value) {
    # Windows CommandLineToArgvW/CRT-compatible quoting; no command shell is used.
    if ($null -eq $Value -or $Value.IndexOf([char]0) -ge 0) { Stop-Q004 'OPERATOR_ARGUMENT_INVALID' }
    $q004Quoted = New-Object Text.StringBuilder
    [void]$q004Quoted.Append('"')
    $q004SlashCount = 0
    foreach ($q004Character in $Value.ToCharArray()) {
        if ($q004Character -eq '\') { $q004SlashCount++; continue }
        if ($q004Character -eq '"') {
            [void]$q004Quoted.Append(('\' * (2 * $q004SlashCount + 1)))
            [void]$q004Quoted.Append('"')
        } else {
            [void]$q004Quoted.Append(('\' * $q004SlashCount))
            [void]$q004Quoted.Append($q004Character)
        }
        $q004SlashCount = 0
    }
    [void]$q004Quoted.Append(('\' * (2 * $q004SlashCount)))
    [void]$q004Quoted.Append('"')
    return $q004Quoted.ToString()
}
function Read-Q004Json([string]$File) {
    if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { Stop-Q004 'REVIEWED_JSON_FILE_REQUIRED' }
    return [IO.File]::ReadAllText($File) | ConvertFrom-Json
}
function Get-Q004FileSha256([string]$File) {
    $q004Hasher = [Security.Cryptography.SHA256]::Create()
    $q004Stream = $null
    try {
        $q004Stream = [IO.File]::OpenRead($File)
        return [BitConverter]::ToString($q004Hasher.ComputeHash($q004Stream)).Replace('-','').ToLowerInvariant()
    } finally {
        if ($null -ne $q004Stream) { $q004Stream.Dispose() }
        $q004Hasher.Dispose()
    }
}
function Assert-Q004Packet([string]$Directory) {
    $q004Manifest = Read-Q004Json (Join-Path $Directory 'manifest.json')
    if ($q004Manifest.sourceSha -cne 'd7062b2ac2f7e954dfea5b9845cf86241ffdd23d' -or $q004Manifest.packetSha256 -cnotmatch '^[a-f0-9]{64}$') {
        Stop-Q004 'PACKET_IDENTITY_MISMATCH'
    }
    foreach ($q004File in $q004Manifest.files) {
        if ([IO.Path]::IsPathRooted($q004File.path) -or $q004File.path -match '(^|[\\/])\.\.([\\/]|$)') { Stop-Q004 'PACKET_PATH_INVALID' }
        $q004Target = Resolve-Q004Path (Join-Path $Directory $q004File.path)
        if (-not (Test-Q004Within $q004Target $Directory) -or -not (Test-Path -LiteralPath $q004Target -PathType Leaf)) { Stop-Q004 'PACKET_FILE_REQUIRED' }
        if (((Get-Item -LiteralPath $q004Target).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { Stop-Q004 'PACKET_REPARSE_POINT_REFUSED' }
        if ((Get-Q004FileSha256 $q004Target) -cne $q004File.sha256) { Stop-Q004 'PACKET_FILE_CHANGED' }
    }
    return $q004Manifest
}
function Assert-Q004Approval($Decision, $Packet, $Config, [string]$Action) {
    if ($Decision.finalAuthorization -cne $true -or $Decision.approvedBy -cne 'HOWDI Founder' -or $Decision.operatorVerifiedDecision -cne $true) { Stop-Q004 'INDIVIDUAL_FOUNDER_APPROVAL_REQUIRED' }
    if ($Decision.operation -cne $Action) { Stop-Q004 'APPROVAL_OPERATION_MISMATCH' }
    if ($Decision.packetSha256 -cne $Packet.packetSha256 -or $Decision.sourceSha -cne $Config.sourceSha -or $Decision.clusterIdentifier -cne $Config.clusterIdentifier) { Stop-Q004 'APPROVAL_ARTIFACT_MISMATCH' }
    if (@($Decision.databases).Count -ne 2 -or $Decision.databases[0] -cne $Config.targets.customer.database -or $Decision.databases[1] -cne $Config.targets.organisation.database) { Stop-Q004 'APPROVAL_DATABASE_MISMATCH' }
    if ($Decision.reference -isnot [string] -or $Decision.reference.Trim().Length -lt 12) { Stop-Q004 'FOUNDER_DECISION_REFERENCE_REQUIRED' }
    if ($Decision.runId -cnotmatch '^q004-wave5-20261115-[a-f0-9]{12}$' -or $RunId -cne $Decision.runId) { Stop-Q004 'APPROVAL_RUN_ID_MISMATCH' }
    $q004Expiry = [DateTimeOffset]::MinValue
    if (-not [DateTimeOffset]::TryParse($Decision.expiresAt, [ref]$q004Expiry) -or $q004Expiry -le [DateTimeOffset]::UtcNow) { Stop-Q004 'APPROVAL_EXPIRED_OR_INVALID' }
}
function Assert-Q004ProtectedDirectory([string]$Directory) {
    # Inspect an existing ancestor, without creating directories or changing NTFS ACLs.
    $q004Existing = $Directory
    while (-not (Test-Path -LiteralPath $q004Existing -PathType Container)) {
        $q004Parent = [IO.Path]::GetDirectoryName($q004Existing)
        if (-not $q004Parent -or $q004Parent -eq $q004Existing) { Stop-Q004 'PROTECTED_STATE_ANCESTOR_REQUIRED' }
        $q004Existing = $q004Parent
    }
    if (((Get-Item -LiteralPath $q004Existing).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { Stop-Q004 'STATE_REPARSE_POINT_REFUSED' }
    $q004Allowed = @([Security.Principal.WindowsIdentity]::GetCurrent().User.Value,'S-1-5-18','S-1-5-32-544')
    foreach ($q004Rule in (Get-Acl -LiteralPath $q004Existing).Access) {
        if ($q004Rule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow) {
            $q004Sid = $q004Rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
            if ($q004Sid -notin $q004Allowed) { Stop-Q004 'OPERATOR_ONLY_STATE_ACL_REQUIRED' }
        }
    }
}
function Initialize-Q004CredentialReader {
    if ('HOWDI.Wave5.CredentialReader' -as [type]) { return }
    Add-Type -ErrorAction Stop -WarningAction Stop -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
namespace HOWDI.Wave5 {
    public static class CredentialReader {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct Credential {
            public UInt32 Flags; public UInt32 Type; public IntPtr TargetName;
            public IntPtr Comment; public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
            public UInt32 CredentialBlobSize; public IntPtr CredentialBlob; public UInt32 Persist;
            public UInt32 AttributeCount; public IntPtr Attributes; public IntPtr TargetAlias; public IntPtr UserName;
        }
        [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool CredRead(string target, UInt32 type, UInt32 flags, out IntPtr pointer);
        [DllImport("advapi32.dll", SetLastError = false)] private static extern void CredFree(IntPtr pointer);
        public static string ReadUtf8(string target) {
            IntPtr pointer = IntPtr.Zero; byte[] raw = null;
            try {
                if (!CredRead(target, 1, 0, out pointer)) throw new InvalidOperationException("PROTECTED_CREDENTIAL_UNAVAILABLE");
                Credential credential = (Credential)Marshal.PtrToStructure(pointer, typeof(Credential));
                if (credential.Type != 1 || credential.CredentialBlobSize == 0 || credential.CredentialBlobSize > 65536 || credential.CredentialBlob == IntPtr.Zero)
                    throw new InvalidOperationException("PROTECTED_CREDENTIAL_INVALID");
                raw = new byte[credential.CredentialBlobSize];
                Marshal.Copy(credential.CredentialBlob, raw, 0, raw.Length);
                string value = new UTF8Encoding(false, true).GetString(raw);
                if (String.IsNullOrWhiteSpace(value) || value.IndexOf('\0') >= 0 || value.IndexOf('\r') >= 0 || value.IndexOf('\n') >= 0)
                    throw new InvalidOperationException("PROTECTED_CREDENTIAL_INVALID");
                return value;
            } finally {
                if (raw != null) Array.Clear(raw, 0, raw.Length);
                if (pointer != IntPtr.Zero) CredFree(pointer);
            }
        }
    }
}
'@ | Out-Null
}
try {
    if ([string]::IsNullOrWhiteSpace($RepositoryRoot)) { $RepositoryRoot = Join-Path $PSScriptRoot '..\..\..' }
    $RepositoryRoot = Resolve-Q004Path $RepositoryRoot
    $ArchiveDirectory = Resolve-Q004Path $ArchiveDirectory
    $StateDirectory = Resolve-Q004Path $StateDirectory
    $DependencyDirectory = Resolve-Q004Path $DependencyDirectory
    if (Test-Q004Within $StateDirectory $RepositoryRoot) { Stop-Q004 'STATE_DIRECTORY_MUST_BE_OUTSIDE_REPOSITORY' }
    if ($ReportFile) {
        $ReportFile = Resolve-Q004Path $ReportFile
        if (Test-Q004Within $ReportFile $RepositoryRoot) { Stop-Q004 'REPORT_MUST_BE_OUTSIDE_REPOSITORY' }
    }
    if ($RunId -and $RunId -cnotmatch '^q004-wave5-20261115-[a-f0-9]{12}$') { Stop-Q004 'RUN_ID_INVALID' }
    if ($Execute -and $Operation -eq 'preflight') { Stop-Q004 'PREFLIGHT_CANNOT_EXECUTE' }
    $q004PacketDirectory = Resolve-Q004Path $PSScriptRoot
    $q004Stage = 'PACKET_VALIDATION'
    $q004Packet = Assert-Q004Packet $q004PacketDirectory
    $q004Config = Read-Q004Json (Join-Path $q004PacketDirectory 'config.json')
    $q004Operations = Join-Path $q004PacketDirectory 'operations.cjs'
    $q004Node = @(Get-Command node.exe -CommandType Application -ErrorAction Stop)[0].Source
    if ($Execute) {
        if (-not $ApprovalFile) { Stop-Q004 'FINAL_APPROVAL_FILE_REQUIRED' }
        $ApprovalFile = Resolve-Q004Path $ApprovalFile
        if (Test-Q004Within $ApprovalFile $RepositoryRoot) { Stop-Q004 'APPROVAL_MUST_BE_OUTSIDE_REPOSITORY' }
        Assert-Q004Approval (Read-Q004Json $ApprovalFile) $q004Packet $q004Config $Operation
        Assert-Q004ProtectedDirectory $StateDirectory
        Assert-Q004ProtectedDirectory ([IO.Path]::GetDirectoryName($ApprovalFile))
    }
    $q004Arguments = @($q004Operations, '--operation', $Operation, '--repo', $RepositoryRoot, '--archives', $ArchiveDirectory, '--state', $StateDirectory, '--dependency-dir', $DependencyDirectory)
    if ($ApprovalFile) { $q004Arguments += @('--approval', $ApprovalFile) }
    if ($ReportFile) { $q004Arguments += @('--report', $ReportFile) }
    if ($RunId) { $q004Arguments += @('--run-id', $RunId) }
    if ($Execute) { $q004Arguments += '--execute' }
    $q004Start = New-Object Diagnostics.ProcessStartInfo
    $q004Start.FileName = $q004Node
    $q004Start.Arguments = (($q004Arguments | ForEach-Object { ConvertTo-Q004Argument $_ }) -join ' ')
    $q004Start.WorkingDirectory = $RepositoryRoot
    $q004Start.UseShellExecute = $false
    $q004Start.CreateNoWindow = $true
    $q004Start.RedirectStandardOutput = $true
    $q004Start.RedirectStandardError = $true
    # Copy essential Windows runtime variables only: unrelated DB/PG credentials,
    # NODE_OPTIONS preloads and application secrets never enter the child.
    $q004Start.EnvironmentVariables.Clear()
    foreach ($q004Name in @('PATH','SystemRoot','WINDIR','COMSPEC','TEMP','TMP','USERPROFILE','HOMEDRIVE','HOMEPATH','APPDATA','LOCALAPPDATA','PATHEXT','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS','OS')) {
        $q004Value = [Environment]::GetEnvironmentVariable($q004Name)
        if ($null -ne $q004Value) { $q004Start.EnvironmentVariables[$q004Name] = $q004Value }
    }
    $q004Start.EnvironmentVariables['MONEY_DISABLED'] = 'true'
    $q004NeedsOwner = $Operation -eq 'preflight' -or ($Execute -and $Operation -notin @('apply-referral','rollback-referral'))
    if ($q004NeedsOwner) {
        $q004Stage = 'PROTECTED_CREDENTIAL_RETRIEVAL'
        Initialize-Q004CredentialReader
        $q004Owner = [HOWDI.Wave5.CredentialReader]::ReadUtf8($q004Config.credentialTargets.owner)
        $q004Secrets += $q004Owner
        $q004Start.EnvironmentVariables['HOWDI_W5_OWNER_URL'] = $q004Owner
        $q004Owner = $null
        if ($Operation -eq 'apply-hba') {
            $q004Customer = [HOWDI.Wave5.CredentialReader]::ReadUtf8($q004Config.credentialTargets.customer)
            $q004Organisation = [HOWDI.Wave5.CredentialReader]::ReadUtf8($q004Config.credentialTargets.organisation)
            $q004Secrets += @($q004Customer, $q004Organisation)
            $q004Start.EnvironmentVariables['HOWDI_W5_CUSTOMER_URL'] = $q004Customer
            $q004Start.EnvironmentVariables['HOWDI_W5_ORG_URL'] = $q004Organisation
            $q004Customer = $null; $q004Organisation = $null
        }
    }
    $q004Process = New-Object Diagnostics.Process
    $q004Stage = 'REVIEWED_CHILD_PROCESS'
    $q004Process.StartInfo = $q004Start
    if (-not $q004Process.Start()) { Stop-Q004 'OPERATOR_CHILD_START_FAILED' }
    $q004OutputTask = $q004Process.StandardOutput.ReadToEndAsync()
    $q004ErrorTask = $q004Process.StandardError.ReadToEndAsync()
    $q004Process.WaitForExit()
    $q004Output = $q004OutputTask.Result
    $q004Error = $q004ErrorTask.Result
    # Only reviewed structured output is returned. Never echo a native exception,
    # raw stderr, URI, credential or stack trace to the operator terminal.
    if ($q004Process.ExitCode -ne 0) {
        $q004Code = 'OPERATOR_COMMAND_FAILED'
        try {
            $q004Failure = $q004Error | ConvertFrom-Json
            if ($q004Failure.code -cmatch '^[A-Z0-9_]{3,90}$') { $q004Code = $q004Failure.code }
        } catch { }
        Stop-Q004 $q004Code
    }
    if ([string]::IsNullOrWhiteSpace($q004Output) -or $q004Output -match '(?i)postgres(?:ql)?://') { Stop-Q004 'UNSAFE_OR_INVALID_OPERATOR_OUTPUT' }
    foreach ($q004Secret in $q004Secrets) {
        if ($q004Output.Contains($q004Secret)) { Stop-Q004 'UNSAFE_OPERATOR_OUTPUT' }
    }
    $q004Structured = $q004Output | ConvertFrom-Json
    $q004Structured | ConvertTo-Json -Depth 30
    $q004Exit = 0
} catch {
    $q004SafeCode = 'OPERATOR_WRAPPER_BLOCKED'
    if ($_.Exception.Message -cmatch '^[A-Z0-9_]{3,90}$') { $q004SafeCode = $_.Exception.Message }
    $q004NativeCode = $null
    $q004Inner = $_.Exception
    while ($null -ne $q004Inner) {
        if ($q004Inner -is [ComponentModel.Win32Exception]) { $q004NativeCode = $q004Inner.NativeErrorCode; break }
        $q004Inner = $q004Inner.InnerException
    }
    @{ status = 'BLOCKED'; code = $q004SafeCode; operation = $Operation; stage = $q004Stage; scriptLine = $_.InvocationInfo.ScriptLineNumber; errorType = $_.Exception.GetType().FullName; nativeErrorCode = $q004NativeCode } | ConvertTo-Json -Compress
} finally {
    if ($null -ne $q004Start) { $q004Start.EnvironmentVariables.Clear() }
    $q004Secrets = @()
    if ($null -ne $q004Process) { $q004Process.Dispose() }
}
exit $q004Exit
