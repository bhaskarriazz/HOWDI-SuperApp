$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
if(-not ('HowdiTitanRead' -as [type])){Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class HowdiTitanRead { [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public struct C { public UInt32 Flags,Type; public IntPtr TargetName,Comment; public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten; public UInt32 CredentialBlobSize; public IntPtr CredentialBlob; public UInt32 Persist,AttributeCount; public IntPtr Attributes,TargetAlias,UserName; }
[DllImport("Advapi32.dll",EntryPoint="CredReadW",CharSet=CharSet.Unicode,SetLastError=true)] public static extern bool CredRead(string t,UInt32 ty,UInt32 f,out IntPtr p); [DllImport("Advapi32.dll")] public static extern void CredFree(IntPtr p);
public static string Read(string t,out string u){IntPtr p;if(!CredRead(t,1,0,out p))throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());try{C c=(C)Marshal.PtrToStructure(p,typeof(C));u=Marshal.PtrToStringUni(c.UserName);return Marshal.PtrToStringUni(c.CredentialBlob,(int)(c.CredentialBlobSize/2));}finally{CredFree(p);}}
}
'@}
$user=''; $secret=[HowdiTitanRead]::Read('HOWDI-Q004-Titan-SMTP',[ref]$user); $tcp=$null;$ssl=$null;$reader=$null;$writer=$null
try{
 $tcp=[Net.Sockets.TcpClient]::new('smtp.titan.email',587); $stream=$tcp.GetStream(); $reader=[IO.StreamReader]::new($stream,[Text.Encoding]::ASCII); $writer=[IO.StreamWriter]::new($stream,[Text.Encoding]::ASCII); $writer.NewLine="`r`n";$writer.AutoFlush=$true
 $banner=$reader.ReadLine(); if($banner -notmatch '^220') {throw 'SMTP_BANNER_FAILED'}
 $writer.WriteLine('EHLO howdi.in'); while(($line=$reader.ReadLine()) -and $line[3] -eq '-'){}; if($line -notmatch '^250') {throw 'EHLO_FAILED'}
 $writer.WriteLine('STARTTLS'); if($reader.ReadLine() -notmatch '^220') {throw 'STARTTLS_REJECTED'}
 $callback={param($sender,$cert,$chain,$errors); return $errors -eq [Net.Security.SslPolicyErrors]::None}; $ssl=[Net.Security.SslStream]::new($stream,$false,$callback); $ssl.AuthenticateAsClient('smtp.titan.email',$null,[Security.Authentication.SslProtocols]::Tls12,$true)
 $reader=[IO.StreamReader]::new($ssl,[Text.Encoding]::ASCII);$writer=[IO.StreamWriter]::new($ssl,[Text.Encoding]::ASCII);$writer.NewLine="`r`n";$writer.AutoFlush=$true
 $writer.WriteLine('EHLO howdi.in'); while(($line=$reader.ReadLine()) -and $line[3] -eq '-'){}; if($line -notmatch '^250'){throw 'EHLO_TLS_FAILED'}
 $writer.WriteLine('AUTH LOGIN'); if($reader.ReadLine() -notmatch '^334'){throw 'AUTH_MECHANISM_REJECTED'}; $writer.WriteLine([Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($user))); if($reader.ReadLine() -notmatch '^334'){throw 'AUTH_USER_REJECTED'}; $writer.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($secret))); $auth=$reader.ReadLine(); if($auth -notmatch '^235'){throw ('SMTP_AUTH_FAILED_' + $auth.Substring(0,3))}
 $writer.WriteLine('QUIT'); [pscustomobject]@{CredentialTarget='HOWDI-Q004-Titan-SMTP';Host='smtp.titan.email';Port=587;StartTls='PASS';Tls12='PASS';CertificateValidation='PASS';Authentication='PASS';MessageSent=$false}|ConvertTo-Json -Compress
}finally{$secret=$null;$user=$null;if($reader){$reader.Dispose()};if($writer){$writer.Dispose()};if($ssl){$ssl.Dispose()};if($tcp){$tcp.Dispose()};[GC]::Collect()}
