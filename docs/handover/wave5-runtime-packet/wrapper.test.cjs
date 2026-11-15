'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const cp=require('node:child_process');
const script=path.join(__dirname,'Invoke-Wave5.ps1');
function invoke(args){
  // Windows subprocess startup exceeded 30s on this operator host; this is
  // a test-process deadline only and changes no execution or security guard.
  const result=cp.spawnSync('powershell.exe',['-NoProfile','-File',script,...args],{encoding:'utf8',timeout:90000,windowsHide:true});
  assert(!result.error);assert(!/postgres(?:ql)?:\/\//i.test(result.stdout+result.stderr));
  return {exit:result.status,result:JSON.parse(result.stdout)};
}
test('PowerShell future creation command is PLAN_ONLY without -Execute, no credential read',()=>{
  const r=invoke(['-Operation','create-databases']);assert.equal(r.exit,0,JSON.stringify(r.result));assert.equal(r.result.status,'PLAN_ONLY');assert.equal(r.result.mutated,false);
});
test('PowerShell refuses missing final approval before credential retrieval or child execution',()=>{
  const r=invoke(['-Operation','create-databases','-Execute']);assert.equal(r.exit,1);assert.equal(r.result.code,'FINAL_APPROVAL_FILE_REQUIRED',JSON.stringify(r.result));assert.equal(r.result.stage,'PACKET_VALIDATION');
});
test('PowerShell syntax parses without errors and no execution policy workaround is present',()=>{
  const fs=require('node:fs');const source=fs.readFileSync(script,'utf8');
  assert(!/ExecutionPolicy\s+(Bypass|Unrestricted)|Set-ExecutionPolicy|Invoke-Expression/i.test(source));
  const command="$t=$null; $e=$null; [System.Management.Automation.Language.Parser]::ParseFile($env:Q004_AST_FILE,[ref]$t,[ref]$e)|Out-Null; if(@($e).Count){exit 1}";
  const parsed=cp.spawnSync('powershell.exe',['-NoProfile','-Command',command],{encoding:'utf8',timeout:90000,windowsHide:true,env:{...process.env,Q004_AST_FILE:script}});
  assert.equal(parsed.status,0);assert(!parsed.error);
});
