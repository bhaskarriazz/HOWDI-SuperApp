'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { canonicalApplicationStatus, roleStatusForApplication, buildApplicationSummary } = require('../my-howdi-role-status.cjs');

test('correction-required states remain distinct from pending review', () => {
  for (const raw of ['info_requested', 'CHANGES_REQUIRED', 'correction_requested']) {
    assert.equal(canonicalApplicationStatus(raw), 'needs_information');
    assert.equal(roleStatusForApplication(canonicalApplicationStatus(raw), false), 'NEEDS_INFORMATION');
  }
  assert.equal(canonicalApplicationStatus('under_review'), 'under_review');
  assert.equal(roleStatusForApplication('under_review', false), 'PENDING');
  assert.equal(roleStatusForApplication('unknown', false), 'UNKNOWN', 'an unknown state must not appear as an available role');
});

test('approval and actual activation are represented separately', () => {
  const pendingActivation = buildApplicationSummary({ role: 'VENDOR', sourceStatus: 'approved', approved: true, activated: false });
  assert.equal(pendingActivation.status, 'approved');
  assert.equal(pendingActivation.approved, true);
  assert.equal(pendingActivation.activated, false);
  assert.equal(pendingActivation.nextAction.code, 'complete_verification');
  const active = buildApplicationSummary({ role: 'WORKER', sourceStatus: 'approved', approved: true, activated: true });
  assert.equal(active.status, 'approved', 'the application state remains distinct from the capability grant');
  assert.equal(active.activated, true);
  assert.deepEqual(active.nextAction, { code: 'open_workspace', destination: { area: 'works', view: 'become' } });
});

test('applicant-visible correction reason and resubmission action are returned only for correction/rejection states', () => {
  const correction = buildApplicationSummary({ role: 'TEACHER', sourceStatus: 'CHANGES_REQUIRED', applicantReason: 'Upload a clearer document.', canResubmit: true });
  assert.equal(correction.correctionRequired, true);
  assert.equal(correction.reviewerReason, 'Upload a clearer document.');
  assert.equal(correction.resubmissionEligible, true);
  assert.equal(correction.nextAction.code, 'provide_corrections');
  const review = buildApplicationSummary({ role: 'WORKER', sourceStatus: 'under_review', applicantReason: 'private note' });
  assert.equal(review.reviewerReason, null);
  assert.equal(review.nextAction.code, 'await_review');
});

test('suspension, revocation, expiry and ineligible rejection fail closed without invented appeal actions', () => {
  for (const state of ['suspended', 'revoked', 'expired']) {
    const summary = buildApplicationSummary({ role: 'RIDER', sourceStatus: state, canResubmit: true });
    assert.equal(summary.status, state);
    assert.equal(summary.nextAction, null);
  }
  const revokedGrant=buildApplicationSummary({role:'WORKER',sourceStatus:'info_requested',grantStatus:'REVOKED',canResubmit:true,applicantReason:'Correct this.'});
  assert.equal(revokedGrant.resubmissionEligible,false);
  assert.equal(revokedGrant.nextAction,null);
  const rejected = buildApplicationSummary({ role: 'VENDOR', sourceStatus: 'rejected', canResubmit: false });
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.nextAction, null);
  const expiredResubmission=buildApplicationSummary({role:'WORKER',sourceStatus:'expired',canResubmit:true});
  assert.equal(expiredResubmission.nextAction.code,'resubmit_application');
  const riderWithoutRoute=buildApplicationSummary({role:'RIDER',sourceStatus:'pending',destination:null});
  assert.equal(riderWithoutRoute.nextAction,null,'do not invent an action destination for a role with no verified route');
});

test('summary DTO contains only explicit public fields and never copies internal identifiers or permissions', () => {
  const summary = buildApplicationSummary({
    role: 'WORKER', sourceStatus: 'info_requested', publicReference: 'WAP-A1B2C3D4E5F6',
    applicantReason: 'Provide one more document.', id: 910001, user_id: 910002,
    internalId: 'db-uuid', reviewerEmail: 'private@example.test', permissions: ['worker.write'],
  });
  assert.deepEqual(Object.keys(summary).sort(), [
    'activated','approved','correctionRequired','decidedAt','nextAction','publicReference','referenceType',
    'requestedAt','resubmissionEligible','reviewerReason','reviewProgress','role','sourceStatus','status','updatedAt',
  ].sort());
  const serialized = JSON.stringify(summary);
  for (const forbidden of ['910001', '910002', 'db-uuid', 'private@example.test', 'worker.write']) assert.ok(!serialized.includes(forbidden));
  assert.equal(summary.publicReference, 'WAP-A1B2C3D4E5F6');
});

test('existing Role Center keeps authenticated, Account A/B-bound source predicates and returns 503 on source failure', () => {
  const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.match(source, /app\.get\('\/api\/my-howdi\/roles'/);
  assert.match(source, /if\(!user\)return res\.status\(401\)/);
  assert.match(source, /WHERE a\.user_id=\$1/);
  assert.match(source, /WHERE user_id=\$1 ORDER BY created_at DESC/);
  assert.match(source, /T\.myApplications\(orgDb,String\(userId\)\)/);
  assert.match(source, /T\.listSpaces\(orgDb,String\(userId\)\)/);
  assert.match(source, /code:'ROLE_STATUS_UNAVAILABLE'/);
  assert.match(source, /applicationSources:\{\.\.\.roleSourceStatus,\.\.\.supplemental\.sources\}/);
});

test('Account A/B role projections are session-scoped, preserve correction state, and omit database identifiers', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  const start = source.indexOf('async function getHowdiRoleCenter(userId,sourceStatus={}){');
  const end = source.indexOf('\nasync function getHowdiSupplementalRoleStatus', start);
  assert.ok(start >= 0 && end > start, 'cannot locate mounted role projection');
  const factory = new (Object.getPrototypeOf(async function () {}).constructor)(
    'pool','HOWDI_PUBLIC_ROLE_ORDER','HOWDI_ROLE_CENTER_CONFIG','myHowdiRoleApplicationPolicy','myHowdiRoleStatus',
    source.slice(start,end) + '\nreturn getHowdiRoleCenter;');
  const config={CUSTOMER:{label:'Customer',description:'',mode:'BASE',publicBadge:false},CREATOR:{label:'Creator',description:'',mode:'INSTANT',publicBadge:true},VENDOR:{label:'Vendor',description:'',mode:'ONBOARDING',publicBadge:true},WORKER:{label:'Worker',description:'',mode:'ONBOARDING',publicBadge:true},LEARNER:{label:'Learner',description:'',mode:'INSTANT',publicBadge:false},TEACHER:{label:'Teacher',description:'',mode:'ONBOARDING',publicBadge:true}};
  const policy=require('../my-howdi-role-application-policy.cjs'), status=require('../my-howdi-role-status.cjs');
  const firstPool=createMockPool();
  const firstProject=await factory(firstPool,['CUSTOMER','CREATOR','VENDOR','WORKER','LEARNER','TEACHER'],config,policy,status);
  const secondPool=createMockPool();
  const secondProject=await factory(secondPool,['CUSTOMER','CREATOR','VENDOR','WORKER','LEARNER','TEACHER'],config,policy,status);
  const aSources={},bSources={};
  const a=await firstProject('910001',aSources), b=await secondProject('910002',bSources);
  const aWorker=a.find(x=>x.code==='WORKER'), bWorker=b.find(x=>x.code==='WORKER');
  assert.equal(aWorker.application.status,'needs_information');
  assert.equal(aWorker.status,'NEEDS_INFORMATION');
  assert.equal(aWorker.application.reviewerReason,'Applicant-visible correction request');
  assert.equal(aWorker.application.publicReference,'WAP-A1B2C3D4E5F6');
  assert.equal(bWorker.application.status,'pending_review');
  assert.equal(bWorker.application.publicReference,'WAP-B1B2C3D4E5F6');
  assert.notEqual(aWorker.application.publicReference,bWorker.application.publicReference);
  const aTeacher=a.find(x=>x.code==='TEACHER');
  assert.equal(aTeacher.application.status,'needs_information');
  assert.equal(aTeacher.application.publicReference,'RAP-A1B2C3D4E5F6','Teacher uses the existing Learn role-application reference');
  for(const [id,pg] of [['910001',firstPool],['910002',secondPool]]){
    assert.ok(pg.calls.every(q=>q.params?.[0]===id || q.params?.[0]===`internal-${id}`), 'all source reads bind the authenticated account or its resolved application row key');
  }
  const serialized=JSON.stringify([a,b]);
  assert.ok(!serialized.includes('910001')&&!serialized.includes('910002'));
  assert.ok(!serialized.includes('WAPP-ID-'));
  assert.equal(aSources.vendorApplication,'available');
  assert.equal(aSources.workerApplication,'available');
  assert.equal(aSources.teacherRoleApplication,'available');
  assert.equal(bSources.vendorProfile,'available');
  assert.match(source,/applicantReason:workerApplication\.review_note\|\|rejectionReason/);

  function createMockPool({missingVendorProfile=false,workerRejected=false}={}){
    const calls=[];
    return {calls,async query(sql,params){
      calls.push({sql,params}); const uid=String(params?.[0]||'');
      if(sql.includes('FROM roles r'))return {rows:['CUSTOMER','VENDOR','WORKER','TEACHER'].map(code=>({code,role_status:code==='CUSTOMER'?'ACTIVE':'PENDING',rejection_reason:workerRejected&&code==='WORKER'?'Applicant-visible rejection reason':null,is_primary:code==='CUSTOMER'}))};
      if(sql.includes('FROM vendor_profiles')){if(missingVendorProfile){const e=new Error('relation absent');e.code='42P01';throw e;}return {rows:[]};}
      if(sql.includes('FROM howdi_vendor_applications'))return {rows:[{application_code:uid==='910001'?'HOWDI-VA-A':'HOWDI-VA-B',status:uid==='910001'?'new':'in_review',created_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-02T00:00:00Z',review_note:null,vendor_status:null,vendor_kyc_status:null}]};
      if(sql.includes('FROM works_worker_applications'))return {rows:[{id:'internal-'+uid,application_code:null,status:workerRejected?'rejected':uid==='910001'?'info_requested':'submitted',review_note:workerRejected?null:uid==='910001'?'Applicant-visible correction request':null,created_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-02T00:00:00Z'}]};
      if(sql.includes('FROM howdi_v8_refs2'))return {rows:[{public_code:uid==='internal-910001'?'WAP-A1B2C3D4E5F6':'WAP-B1B2C3D4E5F6'}]};
      if(sql.includes('JOIN howdi_v8_refs2 r'))return {rows:[{public_code:uid==='910001'?'RAP-A1B2C3D4E5F6':'RAP-B1B2C3D4E5F6'}]};
      if(sql.includes('FROM howdi_v8_role_apps'))return {rows:[{status:uid==='910001'?'info_requested':'submitted',review_note:uid==='910001'?'Teacher correction request':null,submitted_at:'2026-11-01T00:00:00Z',created_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-02T00:00:00Z'}]};
      if(sql.includes('FROM learning_teacher_profiles'))return {rows:[{application_status:uid==='910001'?'CHANGES_REQUIRED':'SUBMITTED',rejection_reason:uid==='910001'?'Teacher correction request':null,created_at:'2026-11-01T00:00:00Z',submitted_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-02T00:00:00Z'}]};
      assert.fail('Unexpected Role Center query: '+sql);
    }};
  }
  const missingProfileProject=await factory(createMockPool({missingVendorProfile:true}),['CUSTOMER','CREATOR','VENDOR','WORKER','LEARNER','TEACHER'],config,policy,status);
  const missingProfileSource={};
  await missingProfileProject('910003',missingProfileSource);
  assert.equal(missingProfileSource.vendorProfile,'schema_unavailable');
  const rejectedProject=await factory(createMockPool({workerRejected:true}),['CUSTOMER','CREATOR','VENDOR','WORKER','LEARNER','TEACHER'],config,policy,status);
  const rejectedWorker=(await rejectedProject('910001',{})).find(x=>x.code==='WORKER');
  assert.equal(rejectedWorker.application.status,'rejected');
  assert.equal(rejectedWorker.application.reviewerReason,'Applicant-visible rejection reason');
});

test('Role Center organization results preserve public-code and membership distinctions', () => {
  const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.match(source, /publicOrganisationCode:s\.code/);
  assert.match(source, /publicOrganisationCode:row\.code/);
  assert.match(source, /publicReference:null,referenceType:null/);
  assert.doesNotMatch(source, /membershipId\s*:/);
});

test('role application routes retain domain-owned 401/404/409 behavior and no generic grant creation', () => {
  const policy = require('../my-howdi-role-application-policy.cjs');
  const config = { CUSTOMER: { mode: 'BASE', label: 'Customer' }, VENDOR: { mode: 'ONBOARDING', label: 'Vendor' }, UNKNOWN: null };
  assert.equal(policy.resolveApplicationRequest('UNKNOWN', config).status, 404);
  assert.equal(policy.resolveApplicationRequest('CUSTOMER', config).status, 409);
  assert.equal(policy.resolveApplicationRequest('VENDOR', config).body.application_path, '/api/onboarding/vendor/submit');
  const source = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  const route = source.slice(source.indexOf("app.post('/api/my-howdi/roles/:role/apply'"), source.indexOf('// HOWDI V16.5B', source.indexOf("app.post('/api/my-howdi/roles/:role/apply'")));
  assert.match(route, /getSessionUserFromRequest/);
  assert.doesNotMatch(route, /INSERT INTO user_roles|UPDATE user_roles/);
});

test('mounted GET returns 401 without a session and a fixed 503 when its backing store is unavailable', async () => {
  const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
  const start=source.indexOf("app.get('/api/my-howdi/roles',async(req,res)=>{");
  const end=source.indexOf("\napp.post('/api/my-howdi/roles/:role/activate'",start);
  assert.ok(start>=0&&end>start);
  const code=source.slice(start,end);
  const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
  async function register(user,pool,roles=[],supplemental={applications:[],memberships:[],sources:{rider:'available',learn:'available',organisation:'available'}}){
    let handler;const app={get(_path,fn){handler=fn;}};
    await new AsyncFunction('app','pool','getSessionUserFromRequest','getHowdiRoleCenter','getHowdiSupplementalRoleStatus',code+'\nreturn true;')(app,pool,async()=>user,async()=>roles,async()=>supplemental);
    const res={status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
    const req={};await handler(req,res);return res;
  }
  const anonymousPool={calls:[],async query(sql,params){this.calls.push({sql,params});return {rows:[]};}};
  const guest=await register(null,anonymousPool);
  assert.equal(guest.code,401);assert.equal(anonymousPool.calls.length,0);
  const unavailable=await register({id:'910001',public_username:'docaccepta'},{async query(){const e=new Error('sensitive database detail');e.code='08006';throw e;}});
  assert.equal(unavailable.code,503);
  assert.deepEqual(unavailable.body,{status:'error',code:'ROLE_STATUS_UNAVAILABLE',message:'Role status is temporarily unavailable. Please retry.'});
  assert.ok(!JSON.stringify(unavailable.body).includes('sensitive database detail'));
});
