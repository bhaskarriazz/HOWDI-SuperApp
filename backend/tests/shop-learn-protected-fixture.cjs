'use strict';
// Applies the two delivered integration patches ONLY in an ephemeral test directory.
// Returns source strings for the actual server/React transport; never edits working files.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
module.exports=function(){
 const root=path.resolve(__dirname,'../..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'cw2-shop-learn-patch-'));
 const files=['backend/server.js','apps/admin/src/App.jsx','apps/admin/src/live.js','apps/admin/src/screens/RoleVerification.jsx'];
 try {
  for(const f of files){fs.mkdirSync(path.dirname(path.join(temp,f)),{recursive:true});fs.copyFileSync(path.join(root,f),path.join(temp,f));}
  for(const p of ['legacy-search','vendor-catalogue-atomic','admin-shop-learn'])execFileSync('git',['apply',path.join(root,'docs/handover/shop-learn-final',p+'.patch')],{cwd:temp});
  return Object.fromEntries(files.map(f=>[path.join(root,f),fs.readFileSync(path.join(temp,f),'utf8')]));
 } finally {fs.rmSync(temp,{recursive:true,force:true});}
};
