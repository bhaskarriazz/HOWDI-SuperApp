'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function routeHarness(marker, mapperName) {
  const line = source.split('\n').find((candidate) => candidate.includes(marker));
  assert.ok(line, `missing route line ${marker}`);
  const publicMapperName = mapperName.replace('ApplicationRow', 'ApplicationReferenceRow');
  const run = new AsyncFunction('req','res','pathname','pool','sendJSON',mapperName,publicMapperName,line);
  return async (method, pathname, rows) => {
    const calls=[]; const res={};
    const result=await run({method},res,pathname,{query:async(sql,params)=>{calls.push({sql,params});return {rows};}},(r,status,body)=>Object.assign(r,{status,body}),
      (row)=>({applicationCode:row.application_code,status:row.status,createdAt:row.created_at,id:row.id,convertedVendorId:row.converted_vendor_id||null,convertedWorkerId:row.converted_worker_id||null}),
      (row)=>({applicationCode:row.application_code,status:row.status,createdAt:row.created_at}));
    return {res,calls,result};
  };
}

const workerRoute=routeHarness('HOWDI-WA-[0-9]{10}', 'workerApplicationRow');
const vendorRoute=routeHarness('HOWDI-[A-Z0-9-]{1,72}', 'vendorApplicationRow');

test('legacy Worker Admin detail resolves the persisted public application reference with a bound query', async()=>{
  const ref='HOWDI-WA-1234567890';
  const h=await workerRoute('GET',`/api/admin/works/applications/${ref}`,[{application_code:ref,status:'in_review',id:17,created_at:'2026-11-28T00:00:00Z'}]);
  assert.equal(h.res.status,200);
  assert.match(h.calls[0].sql,/WHERE a\.application_code=\$1/);
  assert.deepEqual(h.calls[0].params,[ref]);
  assert.equal(h.res.body.application.applicationCode,ref);
  assert.equal(Object.hasOwn(h.res.body.application,'id'),false);
  assert.equal(Object.hasOwn(h.res.body.application,'convertedWorkerId'),false);
});

test('legacy numeric Worker detail remains addressable but returns the public-reference DTO', async()=>{
  const h=await workerRoute('GET','/api/admin/works/applications/17',[{application_code:'HOWDI-WA-1234567890',status:'in_review',id:17,created_at:'2026-11-28T00:00:00Z'}]);
  assert.equal(h.res.status,200);
  assert.match(h.calls[0].sql,/WHERE a\.id=\$1/);
  assert.deepEqual(h.calls[0].params,['17']);
  assert.equal(h.res.body.application.applicationCode,'HOWDI-WA-1234567890');
  assert.equal(Object.hasOwn(h.res.body.application,'id'),false);
  assert.equal(Object.hasOwn(h.res.body.application,'convertedWorkerId'),false);
});

test('legacy Vendor Admin detail resolves stored public references and returns uniform 404 for absent values', async()=>{
  const ref='HOWDI-VA-0123456789ABCDEF01234567';
  const found=await vendorRoute('GET',`/api/admin/vendors/applications/${ref}`,[{application_code:ref,status:'new',id:25,created_at:'2026-11-28T00:00:00Z'}]);
  assert.equal(found.res.status,200);
  assert.match(found.calls[0].sql,/WHERE a\.application_code=\$1/);
  assert.deepEqual(found.calls[0].params,[ref]);
  assert.equal(Object.hasOwn(found.res.body.application,'id'),false);
  assert.equal(Object.hasOwn(found.res.body.application,'convertedVendorId'),false);
  const absent=await vendorRoute('GET',`/api/admin/vendors/applications/${ref}`,[]);
  assert.equal(absent.res.status,404);
  assert.equal(absent.res.body.code,'APPLICATION_NOT_FOUND');
  assert.deepEqual(absent.res.body,{status:'error',code:'APPLICATION_NOT_FOUND',message:'Application not found.'});
});

test('legacy numeric Vendor detail is retained without exposing the internal numeric id', async()=>{
  const h=await vendorRoute('GET','/api/admin/vendors/applications/25',[{application_code:'HOWDI-VA-0123456789ABCDEF01234567',status:'new',id:25,created_at:'2026-11-28T00:00:00Z'}]);
  assert.equal(h.res.status,200);
  assert.match(h.calls[0].sql,/WHERE a\.id=\$1/);
  assert.equal(Object.hasOwn(h.res.body.application,'id'),false);
});

test('public-reference decision aliases preserve numeric compatibility and lock terminal decisions', () => {
  assert.match(source, /HOWDI-WA-\[0-9\]\{10\}/);
  assert.match(source, /HOWDI-\[A-Z0-9-\]\{1,72\}/);
  assert.match(source, /WHERE application_code=\$1 FOR UPDATE/);
  assert.match(source, /APPLICATION_ALREADY_DECIDED/);
  assert.match(source, /const publicReference=!\/\^\\d\+\$\//);
  assert.match(source, /application:workerApplicationReferenceRow\(q\.rows\[0\]\)/);
  assert.match(source, /application:vendorApplicationReferenceRow\(q\.rows\[0\]\)/);
});

test('malformed public references do not reach application lookup SQL', async()=>{
  for (const [handler,pathValue] of [
    [workerRoute,'/api/admin/works/applications/HOWDI-WA-../../'],
    [vendorRoute,'/api/admin/vendors/applications/HOWDI-VA-%2F'],
  ]) {
    const result=await handler('GET',pathValue,[]);
    assert.equal(result.result,undefined);
    assert.equal(result.calls.length,0);
  }
});
