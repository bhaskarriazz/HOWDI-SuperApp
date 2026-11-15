'use strict';
// Local artifact hashing only. This does not authorize any operation.
const fs=require('node:fs');
const path=require('node:path');
const {sha,config}=require('./common.cjs');
const files=fs.readdirSync(__dirname).filter(x=>x!=='manifest.json').sort().map(name=>{
  const file=path.join(__dirname,name);const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.isSymbolicLink())throw new Error('PACKET_MUST_CONTAIN_REGULAR_FILES_ONLY');
  return {path:name,sha256:sha(fs.readFileSync(file))};
});
const manifest={format:'HOWDI-WAVE5-REVIEW-PACKET-1',sourceSha:config.sourceSha,packetSha256:sha(Buffer.from(JSON.stringify(files))),files};
fs.writeFileSync(path.join(__dirname,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({packetSha256:manifest.packetSha256,files:files.length}));
