'use strict';
// Test-only exact integration patch. Both protected files stay byte-for-byte unchanged on disk.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const patch=require('./shop-reviews-registration.json');
if(process.env.HOWDI_PREVIEW_SANDBOX!=='1' || !process.env.TEST_RUNTIME_DATABASE_URL?.endsWith('_preview'))throw Error('Explicit synthetic preview runtime required');
process.env.DATABASE_URL=process.env.TEST_RUNTIME_DATABASE_URL;
const policyFile=path.resolve(__dirname,'../admin-route-policy.cjs'),file=path.resolve(__dirname,'../server.js');
function replace(source,marker,value){if(source.split(marker).length!==2)throw Error('Registration preimage changed');return source.replace(marker,value);}
const policy=new Module(policyFile,module);policy.filename=policyFile;policy.paths=Module._nodeModulePaths(path.dirname(policyFile));
policy._compile(replace(fs.readFileSync(policyFile,'utf8'),patch.policy_marker,patch.policy_addition),policyFile);require.cache[policyFile]=policy;
const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));
m._compile(replace(fs.readFileSync(file,'utf8'),patch.server_marker,patch.server_addition+patch.server_marker),file);
