$ErrorActionPreference = 'Stop'
$target = 'HOWDI-Q004-Titan-SMTP'
$username = 'support@howdi.in'
if (-not ('HowdiTitanCredential' -as [type])) {
  Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class HowdiTitanCredential {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct CREDENTIAL { public UInt32 Flags,Type; public IntPtr TargetName,Comment; public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten; public UInt32 CredentialBlobSize; public IntPtr CredentialBlob; public UInt32 Persist,AttributeCount; public IntPtr Attributes,TargetAlias,UserName; }
  [DllImport("Advapi32.dll",EntryPoint="CredReadW",CharSet=CharSet.Unicode,SetLastError=true)] public static extern bool CredRead(string target,UInt32 type,UInt32 flags,out IntPtr credential);
  [DllImport("Advapi32.dll",EntryPoint="CredWriteW",CharSet=CharSet.Unicode,SetLastError=true)] public static extern bool CredWrite(ref CREDENTIAL credential,UInt32 flags);
  [DllImport("Advapi32.dll",EntryPoint="CredFree")] public static extern void CredFree(IntPtr buffer);
  public static void Store(string target,string user,string value) { IntPtr old; if(CredRead(target,1,0,out old)){CredFree(old);throw new InvalidOperationException("Credential target already exists; refusing overwrite.");} byte[] bytes=Encoding.Unicode.GetBytes(value); IntPtr t=Marshal.StringToCoTaskMemUni(target),u=Marshal.StringToCoTaskMemUni(user),b=Marshal.AllocHGlobal(bytes.Length); try { Marshal.Copy(bytes,0,b,bytes.Length); CREDENTIAL c=new CREDENTIAL{Type=1,TargetName=t,UserName=u,CredentialBlob=b,CredentialBlobSize=(UInt32)bytes.Length,Persist=2}; if(!CredWrite(ref c,0)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); } finally { for(int i=0;i<bytes.Length;i++) Marshal.WriteByte(b,i,0); Marshal.FreeHGlobal(b); Marshal.FreeCoTaskMem(t); Marshal.FreeCoTaskMem(u); Array.Clear(bytes,0,bytes.Length); } }
}
'@
}
$secure = Read-Host 'Enter Titan application password' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  if ([string]::IsNullOrWhiteSpace($plain)) { throw 'Empty credential; nothing stored.' }
  [HowdiTitanCredential]::Store($target,$username,$plain)
} finally {
  if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  $plain = $null; $secure = $null; [GC]::Collect()
}
Write-Output "Stored credential target $target for $username."
