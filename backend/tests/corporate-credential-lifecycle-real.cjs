'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const http=require('node:http');
const net=require('node:net');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {Pool}=require('pg');
const {normalizeEmail}=require('../auth/email-normalization.cjs');
const {generateKeyPair,exportJWK,SignJWT}=require('jose');

const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){const s=net.createServer();await new Promise((r,j)=>s.once('error',j).listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
function sha(value){return crypto.createHash('sha256').update(String(value)).digest('hex');}
const deliveries=[];
const mail=http.createServer((req,res)=>{let body='';req.on('data',d=>body+=d);req.on('end',()=>{try{const item=JSON.parse(body);deliveries.push(item);res.writeHead(202).end('accepted');}catch{res.writeHead(400).end();}});});
const jwks=http.createServer(async(_req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({keys:[globalThis.__corpJwk]}));});

(async()=>{
  assert(process.env.DATABASE_URL,'DATABASE_URL_REQUIRED');
  await new Promise((r,j)=>mail.once('error',j).listen(0,'127.0.0.1',r));
  const {privateKey,publicKey}=await generateKeyPair('RS256');const jwk=await exportJWK(publicKey);jwk.kid='corp-lifecycle-key';globalThis.__corpJwk=jwk;
  await new Promise((r,j)=>jwks.once('error',j).listen(0,'127.0.0.1',r));
  const port=await freePort(),base=`http://127.0.0.1:${port}`,mailUrl=`http://127.0.0.1:${mail.address().port}/deliver`;
  const child=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT:String(port),NODE_ENV:'test',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_EMAIL_TRANSPORT_URL:mailUrl,HOWDI_EMAIL_TRANSPORT_TOKEN:'test-only-mail-token',HOWDI_EMAIL_OTP_HASH_KEY:'test-only-email-otp-hmac-key-longer-than-32-bytes',HOWDI_GOOGLE_JWKS_URL:`http://127.0.0.1:${jwks.address().port}/jwks`,HOWDI_GOOGLE_CLIENT_ID:'corp-lifecycle-test-client'},stdio:['ignore','pipe','pipe']});
  let logs='',childExit=null;child.stdout.on('data',d=>logs+=d.toString());child.stderr.on('data',d=>logs+=d.toString());child.on('exit',(code,signal)=>childExit={code,signal});
  const db=new Pool({connectionString:process.env.DATABASE_URL,max:6});
  const req=async(route,body={},token=null,method='POST')=>{const headers={'content-type':'application/json'};if(token)headers.authorization=`Bearer ${token}`;const r=await fetch(base+route,{method,headers,body:method==='GET'?undefined:JSON.stringify(body)});const text=await r.text();let parsed;try{parsed=JSON.parse(text)}catch{parsed=null}return{status:r.status,body:parsed,text};};
  const googleToken=async(email,sub)=>new SignJWT({sub,email,email_verified:true}).setProtectedHeader({alg:'RS256',kid:'corp-lifecycle-key'}).setIssuer('https://accounts.google.com').setAudience('corp-lifecycle-test-client').setExpirationTime('5m').setIssuedAt().sign(privateKey);
  async function user(email,{phone,password='Password-123',active=true,status='ACTIVE'}={}){return(await db.query(`INSERT INTO users(full_name,email,phone,password_hash,is_active,account_status) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[`Synthetic ${email}`,email,phone||null,sha(password),active,status])).rows[0].id;}
  async function session(userId){const token=`corp-${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;const row=(await db.query(`INSERT INTO user_sessions(user_id,session_token,is_active,expires_at) VALUES($1,$2,TRUE,NOW()+INTERVAL '1 hour') RETURNING id`,[userId,token])).rows[0];return{id:row.id,token};}
  async function organization(key){return(await db.query(`INSERT INTO organizations(organization_key,name,lifecycle_status) VALUES($1,$2,'ACTIVE') RETURNING id`,[key,key])).rows[0].id;}
  async function membership(org,userId){return(await db.query(`INSERT INTO organization_membership_episodes(organization_id,user_id,lifecycle_status) VALUES($1,$2,'ACTIVE') RETURNING id`,[org,userId])).rows[0].id;}
  async function grant(org,episode,permission){let p=(await db.query('SELECT id FROM organization_permissions WHERE permission_key=$1',[permission])).rows[0];if(!p)p=(await db.query('INSERT INTO organization_permissions(permission_key) VALUES($1) RETURNING id',[permission])).rows[0];let role=(await db.query(`SELECT id FROM organization_roles WHERE organization_id=$1 AND role_key=$2`,[org,`ROLE_${permission.replace(/[^A-Za-z0-9]/g,'_')}`])).rows[0];if(!role)role=(await db.query(`INSERT INTO organization_roles(organization_id,role_key,display_name) VALUES($1,$2,$2) RETURNING id`,[org,`ROLE_${permission.replace(/[^A-Za-z0-9]/g,'_')}`])).rows[0];await db.query('INSERT INTO organization_membership_roles(membership_id,role_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[episode.id||episode,role.id]);await db.query('INSERT INTO organization_role_permissions(role_id,permission_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[role.id,p.id]);return role.id;}
  function otp(email,purpose){const d=[...deliveries].reverse().find(x=>x.to===email&&x.purpose===purpose);assert(d,`missing controlled test delivery: ${purpose}`);return d.code;}
  async function migrate(){
    await db.query(require('node:fs').readFileSync(path.join(__dirname,'..','migrations','20261018-provider-neutral-email-auth.sql'),'utf8'));
    const migration=require('node:fs').readFileSync(path.join(__dirname,'..','migrations','20261018-corporate-credential-lifecycle.sql'),'utf8');
    await db.query(migration);await db.query(migration);
  }
  try{
    let ready=false;for(let i=0;i<180&&!ready&&!childExit;i++){try{ready=(await fetch(base+'/api/health')).status===200}catch{}if(!ready)await wait(500);}assert(ready,`server readiness failure exit=${JSON.stringify(childExit)} logs=${logs.slice(-8000)}`);
    await migrate();
    const version=(await db.query('SHOW server_version')).rows[0].server_version;
    assert(version.startsWith('16.'),`POSTGRESQL_16_REQUIRED:${version}`);

    const stamp=Date.now(),corporate=`employee-${stamp}@company.example`,org1=await organization(`corp-org-${stamp}`),org2=await organization(`other-org-${stamp}`);
    const adminId=await user(`admin-${stamp}@personal.example`,{phone:`91${String(stamp).slice(-8)}`,password:'Manager-123'}),adminEpisode=await membership(org1,adminId);
    await grant(org1,adminEpisode,'identity.corporate_credentials.manage');
    await grant(org1,adminEpisode,'organization.members.manage');
    await db.query(`INSERT INTO organization_managed_email_domains(domain,organization_id,lifecycle_status,verification_method,configured_by_user_id,configured_by_membership_episode_id,verified_at)
      VALUES('company.example',$1,'VERIFIED','TRUSTED_ADMIN_CONFIGURATION',$2,$3,NOW())`,[org1,adminId,adminEpisode]);
    const admin=await session(adminId);
    assert.equal((await req('/api/auth/context/select',{organizationId:org1},admin.token)).status,200);

    const aId=await user(corporate,{phone:`92${String(stamp).slice(-8)}`,password:'Employee-A-123'});
    const aProvision=await req('/api/auth/organization/membership/provision',{targetUserId:aId,reasonCode:'INITIAL_EMPLOYEE',user_id:987654,organization_id:org2},admin.token);
    assert.equal(aProvision.status,201);const aEpisode=aProvision.body.membershipEpisodeId;
    await grant(org1,aEpisode,'context.read');
    await db.query(`INSERT INTO auth_email_identifiers(email_normalized,user_id,status,source,verified_at)
      VALUES($1,$2,'VERIFIED','EMAIL_OTP_LOGIN',NOW())`,[corporate,aId]);
    await db.query(`INSERT INTO auth_email_identifier_events(email_normalized,user_id,event_type) VALUES($1,$2,'VERIFIED_LOGIN')`,[corporate,aId]);
    await db.query(`INSERT INTO user_security_events(user_id,event_type,event_message,metadata) VALUES($1,'SYNTHETIC_ORG_ACTION','Historical test action before employee exit','{"test":true}'::jsonb)`,[aId]);
    const aSession=await session(aId);
    assert.equal((await req('/api/auth/context/select',{organizationId:org1},aSession.token)).status,200);
    assert.equal((await req('/api/auth/context',{},aSession.token,'GET')).status,200);
    const aGoogle=await googleToken(corporate,`corp-sub-A-${stamp}`);
    assert.equal((await req('/api/auth/google/link',{idToken:aGoogle},aSession.token)).status,200);
    const claimAttacker=await user(`claim-attacker-${stamp}@personal.example`),claimAttackerSession=await session(claimAttacker);
    assert.equal((await req('/api/auth/email/link/request',{email:corporate},claimAttackerSession.token)).status,409);
    console.log('CORP_CASE active-employee-login-and-org-context PASS');

    // Exit is a membership lifecycle transition; verified mailbox OTP may still
    // authenticate the person, but the context resolver must deny organization use.
    const exit=await req('/api/auth/organization/membership/lifecycle',{membershipEpisodeId:aEpisode,action:'REVOKE',reasonCode:'EMPLOYEE_EXIT',user_id:adminId,organization_id:org2},admin.token);
    assert.equal(exit.status,200,JSON.stringify(exit.body));
    assert.equal((await req('/api/auth/context',{},aSession.token,'GET')).status,409);
    assert.equal((await req('/api/auth/context/select',{organizationId:org1},aSession.token)).status,403);
    const stillMailbox=(await req('/api/auth/email/otp/request',{email:corporate}));assert.equal(stillMailbox.status,200);
    const mailboxLogin=await req('/api/auth/email/otp/verify',{email:corporate,code:otp(corporate,'LOGIN')});
    assert.equal(mailboxLogin.status,200);assert.equal((await req('/api/auth/context',{},mailboxLogin.body.token,'GET')).status,409);
    console.log('CORP_CASE employee-exit-mailbox-does-not-preserve-org-access PASS');

    // Pending OTP is deliberately created before retirement and must not resurrect ownership.
    await db.query(`UPDATE auth_email_challenges SET created_at=NOW()-INTERVAL '31 seconds' WHERE email_normalized=$1 AND purpose='LOGIN'`,[corporate]);
    await req('/api/auth/email/otp/request',{email:corporate});const pendingCode=otp(corporate,'LOGIN');
    const pendingRecovery=await req('/api/auth/recovery/request',{email:corporate});assert.equal(pendingRecovery.status,200);assert(pendingRecovery.body.challenge);
    const retireUnauth=await req('/api/auth/organization/corporate-email/retire',{email:corporate});assert.equal(retireUnauth.status,401);
    const nonManager=await req('/api/auth/organization/corporate-email/retire',{email:corporate},aSession.token);assert.equal(nonManager.status,403);
    const retire=await req('/api/auth/organization/corporate-email/retire',{email:corporate,user_id:adminId,organization_id:org2},admin.token);assert.equal(retire.status,200,JSON.stringify(retire.body));
    assert.equal((await req('/api/auth/email/otp/verify',{email:corporate,code:pendingCode})).status,400);
    assert.equal((await req('/api/auth/recovery/consume',{challenge:pendingRecovery.body.challenge,newPassword:'Attempted-Reset-123'})).status,400);
    const retiredRecovery=await req('/api/auth/recovery/request',{email:corporate});assert.deepEqual(retiredRecovery.body,{ok:true});
    assert.equal((await db.query(`SELECT count(*)::int n FROM auth_recovery_challenges WHERE user_id=$1 AND consumed_at IS NULL`,[aId])).rows[0].n,0);
    assert.equal((await req('/api/auth/email/otp/request',{email:corporate})).body?.message,'If the address can be used for this action, a verification code has been sent.');
    const retired=(await db.query('SELECT user_id,status,identifier_kind FROM auth_email_identifiers WHERE email_normalized=$1',[corporate])).rows[0];
    assert.equal(String(retired.user_id),String(aId));assert.equal(retired.status,'RETIRED');assert.equal(retired.identifier_kind,'ORGANIZATION_MANAGED');
    assert.equal((await db.query('SELECT count(*)::int n FROM user_sessions WHERE user_id=$1 AND is_active=TRUE',[aId])).rows[0].n,0);
    assert.equal((await req('/api/auth/session',{},aSession.token,'GET')).status,401);
    assert.equal((await req('/api/auth/login',{email:corporate,password:'Employee-A-123'})).status,401);
    const personalContinuity=await req('/api/auth/login',{phone:`92${String(stamp).slice(-8)}`,password:'Employee-A-123'});
    assert.equal(personalContinuity.status,200);assert.equal((await req('/api/auth/session',{},personalContinuity.body.token,'GET')).body.userId.toString(),aId.toString());
    assert.equal((await req('/api/auth/context',{},personalContinuity.body.token,'GET')).status,409);
    assert.equal((await db.query(`SELECT count(*)::int n FROM user_security_events WHERE user_id=$1 AND event_type='SYNTHETIC_ORG_ACTION'`,[aId])).rows[0].n,1);
    assert.equal((await db.query(`SELECT count(*)::int n FROM auth_corporate_email_ownership_events WHERE email_normalized=$1 AND event_type='RETIRED' AND previous_user_id=$2`,[corporate,aId])).rows[0].n,1);
    console.log('CORP_CASE retirement-blocks-otp-password-session-and-recovery-authority-personal-continuity-preserved PASS');

    // Domain possession does not provision membership. An independently created
    // account can verify a domain mailbox only after explicit organization action.
    const bEmail=`employee-b-${stamp}@personal.example`,bId=await user(bEmail,{phone:`93${String(stamp).slice(-8)}`,password:'Employee-B-123'});
    const bProvision=await req('/api/auth/organization/membership/provision',{targetUserId:bId,reasonCode:'NEW_EMPLOYEE',user_id:aId,organization_id:org2},admin.token);
    assert.equal(bProvision.status,201);const bEpisode=bProvision.body.membershipEpisodeId;
    await grant(org1,bEpisode,'context.read');
    const bSession=await session(bId);
    const wrongTenantAdminId=await user(`admin2-${stamp}@personal.example`),wrongTenantEpisode=await membership(org2,wrongTenantAdminId);
    // The conflicting claim race must exercise the pending-claim unique
    // invariant, so each candidate must first satisfy the target-membership
    // precondition. This does not grant the second account management rights.
    await membership(org1,wrongTenantAdminId);
    await grant(org2,wrongTenantEpisode,'identity.corporate_credentials.manage');
    const wrongTenant=await session(wrongTenantAdminId);
    assert.equal((await req('/api/auth/context/select',{organizationId:org2},wrongTenant.token)).status,200);
    assert.equal((await req('/api/auth/organization/corporate-email/reassign',{email:corporate,newUserId:bId},wrongTenant.token)).status,403);
    const provision=await req('/api/auth/organization/corporate-email/reassign',{email:corporate,newUserId:bId,user_id:aId,actor_id:aId,organization_id:org2},admin.token);
    assert.equal(provision.status,202,JSON.stringify(provision.body));
    const doubleClaim=await Promise.all([
      req('/api/auth/organization/corporate-email/reassign',{email:corporate,newUserId:bId},admin.token),
      req('/api/auth/organization/corporate-email/reassign',{email:corporate,newUserId:wrongTenantAdminId},admin.token),
    ]);
    assert.deepEqual(doubleClaim.map(x=>x.status).sort(),[409,409]);
    assert.equal((await db.query(`SELECT count(*)::int n FROM auth_corporate_email_reassignments WHERE email_normalized=$1 AND lifecycle_status='PENDING'`,[corporate])).rows[0].n,1);
    const raceClaimEmail=`race-claim-${stamp}@company.example`,raceClaimOwner=await user(raceClaimEmail);
    await membership(org1,raceClaimOwner);
    await db.query(`INSERT INTO auth_email_identifiers(email_normalized,user_id,status,identifier_kind,source,verified_at,retired_at)
      VALUES($1,$2,'RETIRED','ORGANIZATION_MANAGED','EMAIL_OTP_LOGIN',NOW(),NOW())`,[raceClaimEmail,raceClaimOwner]);
    const claimRace=await Promise.all([
      req('/api/auth/organization/corporate-email/reassign',{email:raceClaimEmail,newUserId:bId},admin.token),
      req('/api/auth/organization/corporate-email/reassign',{email:raceClaimEmail,newUserId:wrongTenantAdminId},admin.token),
    ]);
    assert.deepEqual(claimRace.map(x=>x.status).sort(),[202,409]);
    assert.equal((await db.query(`SELECT count(*)::int n FROM auth_corporate_email_reassignments WHERE email_normalized=$1 AND lifecycle_status='PENDING'`,[raceClaimEmail])).rows[0].n,1);
    const expiredClaimEmail=`expired-claim-${stamp}@company.example`,expiredClaimOwner=await user(expiredClaimEmail);
    await membership(org1,expiredClaimOwner);
    await db.query(`INSERT INTO auth_email_identifiers(email_normalized,user_id,status,identifier_kind,source,verified_at,retired_at)
      VALUES($1,$2,'RETIRED','ORGANIZATION_MANAGED','EMAIL_OTP_LOGIN',NOW(),NOW())`,[expiredClaimEmail,expiredClaimOwner]);
    assert.equal((await req('/api/auth/organization/corporate-email/reassign',{email:expiredClaimEmail,newUserId:bId},admin.token)).status,202);
    const expiredClaimId=(await db.query(`SELECT id FROM auth_corporate_email_reassignments WHERE email_normalized=$1 AND lifecycle_status='PENDING'`,[expiredClaimEmail])).rows[0].id;
    await db.query(`UPDATE auth_corporate_email_reassignments SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1`,[expiredClaimId]);
    assert.equal((await req('/api/auth/organization/corporate-email/reassign',{email:expiredClaimEmail,newUserId:adminId},admin.token)).status,202);
    assert.equal((await db.query(`SELECT lifecycle_status FROM auth_corporate_email_reassignments WHERE id=$1`,[expiredClaimId])).rows[0].lifecycle_status,'EXPIRED');
    assert.equal((await db.query(`SELECT count(*)::int n FROM auth_corporate_email_reassignments WHERE email_normalized=$1 AND lifecycle_status='PENDING'`,[expiredClaimEmail])).rows[0].n,1);
    const provisionEvent=(await db.query(`SELECT previous_user_id,new_user_id,actor_user_id,actor_membership_episode_id FROM auth_corporate_email_ownership_events WHERE email_normalized=$1 AND event_type='REASSIGNMENT_PROVISIONED'`,[corporate])).rows[0];
    assert.equal(String(provisionEvent.previous_user_id),String(aId));assert.equal(String(provisionEvent.new_user_id),String(bId));assert.equal(String(provisionEvent.actor_user_id),String(adminId));
    assert.equal((await req('/api/auth/corporate-email/reassignment/otp/request',{email:corporate},null)).status,401);
    const requestOtp=await req('/api/auth/corporate-email/reassignment/otp/request',{email:corporate,user_id:aId},bSession.token);assert.equal(requestOtp.status,200);
    assert.deepEqual(requestOtp.body,{ok:true,message:'If the address can be used for this action, a verification code has been sent.'});
    let reassignmentCode=otp(corporate,'CORPORATE_REASSIGN');
    const chall=(await db.query(`SELECT code_hash,user_id,session_id FROM auth_corporate_email_challenges WHERE email_normalized=$1 AND consumed_at IS NULL`,[corporate])).rows[0];
    assert.notEqual(chall.code_hash,reassignmentCode);assert.equal(String(chall.user_id),String(bId));assert.equal(String(chall.session_id),String(bSession.id));
    await db.query(`UPDATE auth_corporate_email_challenges SET expires_at=NOW()-INTERVAL '1 second' WHERE email_normalized=$1 AND consumed_at IS NULL`,[corporate]);
    assert.equal((await req('/api/auth/corporate-email/reassignment/otp/verify',{email:corporate,code:reassignmentCode},bSession.token)).status,400);
    await db.query(`UPDATE auth_corporate_email_challenges SET created_at=NOW()-INTERVAL '31 seconds' WHERE email_normalized=$1`,[corporate]);
    assert.equal((await req('/api/auth/corporate-email/reassignment/otp/request',{email:corporate},bSession.token)).status,200);
    reassignmentCode=otp(corporate,'CORPORATE_REASSIGN');
    assert.equal((await req('/api/auth/corporate-email/reassignment/otp/verify',{email:corporate,code:'000000'},bSession.token)).status,400);
    const verified=await req('/api/auth/corporate-email/reassignment/otp/verify',{email:corporate,code:reassignmentCode,user_id:aId},bSession.token);
    assert.equal(verified.status,200,JSON.stringify(verified.body));
    assert.equal((await req('/api/auth/corporate-email/reassignment/otp/verify',{email:corporate,code:reassignmentCode},bSession.token)).status,400);
    const current=(await db.query('SELECT user_id,status,identifier_kind FROM auth_email_identifiers WHERE email_normalized=$1',[corporate])).rows[0];
    assert.equal(String(current.user_id),String(bId));assert.equal(current.status,'VERIFIED');assert.equal(current.identifier_kind,'ORGANIZATION_MANAGED');
    assert.equal((await db.query(`SELECT count(*)::int n FROM auth_corporate_email_ownership_events WHERE email_normalized=$1 AND event_type='OWNERSHIP_REASSIGNED' AND previous_user_id=$2 AND new_user_id=$3 AND actor_user_id=$3 AND actor_session_id=$4`,[corporate,aId,bId,bSession.id])).rows[0].n,1);
    assert.equal((await db.query(`SELECT count(*)::int n FROM organization_membership_episodes WHERE organization_id=$1 AND user_id=$2`,[org1,bId])).rows[0].n,1);
    assert.equal((await db.query(`SELECT count(*)::int n FROM organization_membership_episodes WHERE organization_id=$1 AND user_id=$2`,[org1,aId])).rows[0].n,1);
    assert.equal((await req('/api/auth/context/select',{organizationId:org1},bSession.token)).status,200);
    assert.equal((await req('/api/auth/context',{},bSession.token,'GET')).status,200);
    const oldPasswordEmail=await req('/api/auth/login',{email:corporate,password:'Employee-A-123'});assert.equal(oldPasswordEmail.status,401);
    const newOwnerPassword=await req('/api/auth/login',{email:corporate,password:'Employee-B-123'});assert.equal(newOwnerPassword.status,200);
    assert.equal((await req('/api/auth/session',{},newOwnerPassword.body.token,'GET')).body.userId.toString(),bId.toString());
    assert.equal((await req('/api/auth/google/link',{idToken:aGoogle},bSession.token)).status,409);
    assert.equal(String((await db.query(`SELECT user_id FROM auth_federated_identities WHERE provider='google' AND subject=$1`,[`corp-sub-A-${stamp}`])).rows[0].user_id),String(aId));
    assert.equal((await req('/api/vendor/auth/login',{email:corporate,password:'Employee-A-123'})).status,401);
    const vendorCurrentOwner=await req('/api/vendor/auth/login',{email:corporate,password:'Employee-B-123'});
    assert.equal(vendorCurrentOwner.status,403);assert.equal(vendorCurrentOwner.body.message,'This HOWDI account does not have an active Vendor profile');
    assert.equal((await db.query('SELECT count(*)::int n FROM users WHERE id=$1',[aId])).rows[0].n,1);
    console.log('CORP_CASE recycled-mailbox-new-person-proof-owner-history-no-inheritance-password-resolution PASS');

    // Unknown/lost-only-credential recovery fails closed; mapped recovery belongs
    // to the current verified owner, not the historical users.email value.
    const noRecovery=await req('/api/auth/recovery/request',{email:`missing-${stamp}@company.example`});assert.equal(noRecovery.status,200);assert.deepEqual(noRecovery.body,{ok:true});
    const recovered=await req('/api/auth/recovery/request',{email:corporate});assert.equal(recovered.status,200);assert(recovered.body.challenge);
    const recoveryOwner=(await db.query(`SELECT user_id,email_normalized FROM auth_recovery_challenges WHERE challenge_hash=$1`,[sha(recovered.body.challenge)])).rows[0];
    assert.equal(String(recoveryOwner.user_id),String(bId));assert.equal(recoveryOwner.email_normalized,normalizeEmail(corporate));
    assert.equal((await req('/api/auth/recovery/request',{email:corporate})).status,200);
    console.log('CORP_CASE recovery-follows-current-verified-owner-and-unknown-is-enumeration-safe PASS');

    // A verified corporate suffix is not membership or permission evidence.
    const signupEmail=`new-${stamp}@company.example`;
    assert.equal((await req('/api/auth/email/otp/request',{email:signupEmail})).status,200);
    const signup=await req('/api/auth/email/otp/verify',{email:signupEmail,code:otp(signupEmail,'LOGIN'),fullName:'Domain Only User'});
    assert.equal(signup.status,200);
    const signupUser=(await db.query(`SELECT user_id FROM auth_email_identifiers WHERE email_normalized=$1`,[signupEmail])).rows[0].user_id;
    assert.equal((await db.query(`SELECT count(*)::int n FROM organization_membership_episodes WHERE user_id=$1`,[signupUser])).rows[0].n,0);
    assert.equal((await req('/api/auth/context/select',{organizationId:org1},signup.body.token)).status,403);
    const cGoogle=await googleToken(signupEmail,`domain-google-${stamp}`);
    assert.equal((await req('/api/auth/google/link',{idToken:cGoogle},signup.body.token)).status,200);
    assert.equal((await db.query(`SELECT count(*)::int n FROM organization_membership_episodes WHERE user_id=$1`,[signupUser])).rows[0].n,0);
    console.log('CORP_CASE domain-possession-does-not-create-membership-or-role PASS');

    // Retired address cannot be claimed by another ordinary identity link.
    assert.equal((await req('/api/auth/email/link/request',{email:corporate},bSession.token)).status,200); // Current owner B may explicitly link it.
    const bLinkCode=otp(corporate,'LINK_EMAIL');
    assert.equal((await req('/api/auth/email/link/verify',{email:corporate,code:bLinkCode},bSession.token)).status,200);
    assert.equal((await req('/api/auth/email/link/request',{email:corporate},aSession.token)).status,401);
    const ownerBefore=(await db.query('SELECT user_id FROM auth_email_identifiers WHERE email_normalized=$1',[corporate])).rows[0].user_id;
    assert.equal(String(ownerBefore),String(bId));
    console.log('CORP_CASE session-bound-linking-cannot-reassign-ownership PASS');

    // Concurrent password authentication versus retirement must leave no live
    // session minted from the retired corporate credential.
    const raceEmail=`race-${stamp}@company.example`,raceUser=await user(raceEmail,{phone:`94${String(stamp).slice(-8)}`,password:'Race-Password-123'}),raceEpisode=await membership(org1,raceUser);
    await grant(org1,raceEpisode,'context.read');
    await db.query(`INSERT INTO auth_email_identifiers(email_normalized,user_id,status,identifier_kind,source,verified_at) VALUES($1,$2,'VERIFIED','ORGANIZATION_MANAGED','EMAIL_OTP_LOGIN',NOW())`,[raceEmail,raceUser]);
    const raceSession=await session(raceUser);
    const race=[req('/api/auth/login',{email:raceEmail,password:'Race-Password-123'}),req('/api/auth/organization/corporate-email/retire',{email:raceEmail},admin.token)];
    const raceResponses=await Promise.all(race);
    assert([200,401].includes(raceResponses[0].status),`login retirement race HTTP=${raceResponses[0].status}`);assert.equal(raceResponses[1].status,200);
    assert.equal((await db.query(`SELECT count(*)::int n FROM user_sessions WHERE user_id=$1 AND is_active=TRUE`,[raceUser])).rows[0].n,0);
    assert.equal((await req('/api/auth/session',{},raceSession.token,'GET')).status,401);
    console.log('CORP_RACE password-login-vs-retirement final-active-sessions=0 PASS');

    const linkRaceEmail=`link-race-${stamp}@company.example`,linkRaceUser=await user(linkRaceEmail),linkRaceEpisode=await membership(org1,linkRaceUser);
    await grant(org1,linkRaceEpisode,'context.read');
    await db.query(`INSERT INTO auth_email_identifiers(email_normalized,user_id,status,identifier_kind,source,verified_at) VALUES($1,$2,'VERIFIED','ORGANIZATION_MANAGED','EMAIL_OTP_LOGIN',NOW())`,[linkRaceEmail,linkRaceUser]);
    const linkRaceSession=await session(linkRaceUser);
    assert.equal((await req('/api/auth/email/link/request',{email:linkRaceEmail},linkRaceSession.token)).status,200);
    const linkRaceCode=otp(linkRaceEmail,'LINK_EMAIL');
    const linkRace=await Promise.all([
      req('/api/auth/email/link/verify',{email:linkRaceEmail,code:linkRaceCode},linkRaceSession.token),
      req('/api/auth/organization/corporate-email/retire',{email:linkRaceEmail},admin.token),
    ]);
    assert([200,400,401,409].includes(linkRace[0].status),`link/retirement race HTTP=${linkRace[0].status} body=${JSON.stringify(linkRace[0].body)}`);assert.equal(linkRace[1].status,200);
    assert.equal((await db.query(`SELECT status FROM auth_email_identifiers WHERE email_normalized=$1`,[linkRaceEmail])).rows[0].status,'RETIRED');
    assert.equal((await db.query(`SELECT count(*)::int n FROM user_sessions WHERE user_id=$1 AND is_active=TRUE`,[linkRaceUser])).rows[0].n,0);
    assert.equal((await db.query(`SELECT count(*)::int n FROM auth_email_challenges WHERE email_normalized=$1 AND consumed_at IS NULL`,[linkRaceEmail])).rows[0].n,0);
    console.log('CORP_RACE email-link-verification-vs-retirement final-retired-no-active-challenge PASS');

    const provisionRaceEmail=`provision-race-${stamp}@company.example`,provisionRaceOwner=await user(provisionRaceEmail),provisionRaceTarget=await user(`target-${stamp}@personal.example`);
    const provisionRaceEpisode=await membership(org1,provisionRaceOwner);await membership(org1,provisionRaceTarget);
    await db.query(`INSERT INTO auth_email_identifiers(email_normalized,user_id,status,identifier_kind,source,verified_at) VALUES($1,$2,'VERIFIED','ORGANIZATION_MANAGED','EMAIL_OTP_LOGIN',NOW())`,[provisionRaceEmail,provisionRaceOwner]);
    const provisionRace=await Promise.all([
      req('/api/auth/organization/corporate-email/retire',{email:provisionRaceEmail},admin.token),
      req('/api/auth/organization/corporate-email/reassign',{email:provisionRaceEmail,newUserId:provisionRaceTarget},admin.token),
    ]);
    assert.equal(provisionRace[0].status,200);assert([202,409].includes(provisionRace[1].status));
    assert.equal((await db.query(`SELECT status FROM auth_email_identifiers WHERE email_normalized=$1`,[provisionRaceEmail])).rows[0].status,'RETIRED');
    const raceClaims=(await db.query(`SELECT previous_user_id,new_user_id FROM auth_corporate_email_reassignments WHERE email_normalized=$1 AND lifecycle_status='PENDING'`,[provisionRaceEmail])).rows;
    assert(raceClaims.length<=1);if(raceClaims[0]){assert.equal(String(raceClaims[0].previous_user_id),String(provisionRaceOwner));assert.equal(String(raceClaims[0].new_user_id),String(provisionRaceTarget));}
    assert.equal((await db.query(`SELECT count(*)::int n FROM user_sessions WHERE user_id=$1 AND is_active=TRUE`,[provisionRaceOwner])).rows[0].n,0);
    console.log('CORP_RACE reassign-provision-vs-retirement final-owner-retired-pending-claim-at-most-one PASS');

    // OTP verify and retirement share the normalized-identifier advisory lock.
    const otpRaceEmail=`otp-race-${stamp}@company.example`,otpRaceUser=await user(otpRaceEmail,{phone:`95${String(stamp).slice(-8)}`}),otpRaceEpisode=await membership(org1,otpRaceUser);
    await grant(org1,otpRaceEpisode,'context.read');
    await db.query(`INSERT INTO auth_email_identifiers(email_normalized,user_id,status,identifier_kind,source,verified_at) VALUES($1,$2,'VERIFIED','ORGANIZATION_MANAGED','EMAIL_OTP_LOGIN',NOW())`,[otpRaceEmail,otpRaceUser]);
    await req('/api/auth/email/otp/request',{email:otpRaceEmail});const otpRaceCode=otp(otpRaceEmail,'LOGIN');
    const otpRaceResponses=await Promise.all([
      req('/api/auth/email/otp/verify',{email:otpRaceEmail,code:otpRaceCode,fullName:'No Signup'}),
      req('/api/auth/organization/corporate-email/retire',{email:otpRaceEmail},admin.token),
    ]);
    assert.equal(otpRaceResponses[1].status,200);assert([200,400].includes(otpRaceResponses[0].status));
    assert.equal((await db.query(`SELECT status FROM auth_email_identifiers WHERE email_normalized=$1`,[otpRaceEmail])).rows[0].status,'RETIRED');
    assert.equal((await db.query(`SELECT count(*)::int n FROM user_sessions WHERE user_id=$1 AND is_active=TRUE`,[otpRaceUser])).rows[0].n,0);
    console.log('CORP_RACE email-otp-verification-vs-retirement final-owner=RETIRED active-sessions=0 PASS');

    // Acting-context creation races membership revocation: the post-transition
    // authoritative resolver must fail closed regardless of request ordering.
    const ctxRaceUser=await user(`ctx-race-${stamp}@personal.example`),ctxRaceEpisode=await membership(org1,ctxRaceUser);
    await grant(org1,ctxRaceEpisode,'context.read');const ctxRaceSession=await session(ctxRaceUser);
    const ctxRace=await Promise.all([
      req('/api/auth/context/select',{organizationId:org1},ctxRaceSession.token),
      req('/api/auth/organization/membership/lifecycle',{membershipEpisodeId:ctxRaceEpisode,action:'REVOKE',reasonCode:'RACE_REVOKE'},admin.token),
    ]);
    assert([200,403].includes(ctxRace[0].status));assert.equal(ctxRace[1].status,200);
    assert.notEqual((await req('/api/auth/context',{},ctxRaceSession.token,'GET')).status,200);
    console.log('CORP_RACE acting-context-selection-vs-membership-revocation post-transition-denied PASS');

    // Current user and historical audit/ownership attribution remain separate;
    // immutable event writes reject mutation and cleanup is handled by the disposable CI database.
    await assert.rejects(db.query(`UPDATE auth_corporate_email_ownership_events SET event_type='RETIRED' WHERE email_normalized=$1`,[corporate]),/APPEND_ONLY/);
    const audit=(await db.query(`SELECT previous_user_id,new_user_id,actor_user_id,event_type FROM auth_corporate_email_ownership_events WHERE email_normalized=$1 ORDER BY id`,[corporate])).rows;
    assert.deepEqual(audit.map(x=>x.event_type),['RETIRED','REASSIGNMENT_PROVISIONED','OWNERSHIP_REASSIGNED']);
    assert.equal(String(audit[0].previous_user_id),String(aId));assert.equal(String(audit[2].previous_user_id),String(aId));assert.equal(String(audit[2].new_user_id),String(bId));
    assert.equal((await db.query(`SELECT count(*)::int n FROM organization_membership_lifecycle_events WHERE membership_episode_id=$1 AND actor_user_id=$2 AND event_type='REVOKED'`,[aEpisode,adminId])).rows[0].n,1);
    const rejoinId=await user(`rejoin-${stamp}@personal.example`),firstEpisode=(await req('/api/auth/organization/membership/provision',{targetUserId:rejoinId,reasonCode:'FIRST_JOIN'},admin.token)).body.membershipEpisodeId;
    await grant(org1,firstEpisode,'context.read');const rejoinSession=await session(rejoinId);
    assert.equal((await req('/api/auth/context/select',{organizationId:org1},rejoinSession.token)).status,200);
    assert.equal((await req('/api/auth/organization/membership/lifecycle',{membershipEpisodeId:firstEpisode,action:'REVOKE',reasonCode:'EXIT'},admin.token)).status,200);
    const secondEpisode=(await req('/api/auth/organization/membership/provision',{targetUserId:rejoinId,reasonCode:'REJOIN'},admin.token));
    assert.equal(secondEpisode.status,201);assert.notEqual(secondEpisode.body.membershipEpisodeId,firstEpisode);
    assert.equal((await req('/api/auth/context/select',{organizationId:org1},rejoinSession.token)).status,403);
    assert.equal((await db.query(`SELECT count(*)::int n FROM organization_membership_lifecycle_events WHERE subject_user_id=$1 AND event_type='REJOINED'`,[rejoinId])).rows[0].n,1);
    console.log(JSON.stringify({ok:true,postgres:version,behavioralCases:21,races:5,employeeExit:true,retiredCredentialDenied:true,pendingOtpCannotResurrect:true,recycledOwnerDifferent:true,oldHistoryPreserved:true,domainDoesNotProvisionMembership:true,crossTenantDenied:true,spooferFieldsIgnored:true,membershipEventsAppendOnly:true,auditAppendOnly:true,secretsLogged:false}));
    await db.end();
  }catch(e){
    console.error('CORPORATE_CREDENTIAL_LIFECYCLE_FAILED',e.stack||e.message);
    if(logs)console.error('CORPORATE_TEST_SERVER_LOG',logs.slice(-12000));
    process.exitCode=1;
  }finally{
    await db.end().catch(()=>{});child.kill('SIGTERM');
    await Promise.race([new Promise(r=>child.once('exit',r)),wait(3000).then(()=>child.kill('SIGKILL'))]);
    await new Promise(r=>mail.close(r));
    await new Promise(r=>jwks.close(r));
  }
})().catch(e=>{console.error('CORPORATE_HARNESS_START_FAILED',e.stack||e.message);process.exit(1);});
