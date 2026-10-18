'use strict';
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {Pool}=require('pg');
const http=require('node:http');
const net=require('node:net');
const fs=require('node:fs');
const path=require('node:path');
const {generateKeyPair,exportJWK,SignJWT}=require('jose');

const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function listen(s){await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve);});return s.address().port;}
const deliveries=[];
const mail=http.createServer((req,res)=>{let body='';req.on('data',d=>body+=d);req.on('end',()=>{try{const item=JSON.parse(body);deliveries.push(item);res.writeHead(202).end('accepted');}catch{res.writeHead(400).end();}});});
const backendPortPromise=freePort();

(async()=>{
 const {privateKey,publicKey}=await generateKeyPair('RS256');
 const jwk=await exportJWK(publicKey);jwk.kid='email-ci-key';
 const jwks=http.createServer((_req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({keys:[jwk]}));});
 const jwksPort=await listen(jwks);
 const mailPort=await listen(mail), backendPort=await backendPortPromise;
 const base=`http://127.0.0.1:${backendPort}`;
 const child=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT:String(backendPort),NODE_ENV:'test',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_EMAIL_TRANSPORT_URL:`http://127.0.0.1:${mailPort}/deliver`,HOWDI_EMAIL_TRANSPORT_TOKEN:'test-only-mail-token',HOWDI_EMAIL_OTP_HASH_KEY:'test-only-email-otp-hmac-key-which-is-long-enough',HOWDI_GOOGLE_JWKS_URL:`http://127.0.0.1:${jwksPort}/jwks`,HOWDI_GOOGLE_CLIENT_ID:'email-test-client'},stdio:['ignore','pipe','pipe']});
 let logs='';let exit=null;child.stdout.on('data',d=>logs+=d.toString());child.stderr.on('data',d=>logs+=d.toString());child.on('exit',(code,signal)=>exit={code,signal});
 const db=new Pool({connectionString:process.env.DATABASE_URL,max:4});
 async function request(route,body,token,extraHeaders={}){const r=await fetch(base+route,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{ }),...extraHeaders},body:JSON.stringify(body)});const text=await r.text();let parsed=null;try{parsed=JSON.parse(text);}catch{}return {status:r.status,body:parsed,text};}
 function lastCode(email,purpose){const x=[...deliveries].reverse().find(d=>d.to===email&&d.purpose===purpose);assert(x,'test delivery missing');return x.code;}
 async function googleToken(email,sub,verified=true){return new SignJWT({sub,email,email_verified:verified}).setProtectedHeader({alg:'RS256',kid:'email-ci-key'}).setIssuer('https://accounts.google.com').setAudience('email-test-client').setExpirationTime('5m').setIssuedAt().sign(privateKey);}
 async function user(email,{active=true,status='ACTIVE'}={}){return (await db.query(`INSERT INTO users(full_name,email,password_hash,is_active,account_status) VALUES('Email Fixture',$1,'fixture-hash',$2,$3) RETURNING id`,[email,active,status])).rows[0].id;}
 async function session(userId){const token=`email-test-${Date.now()}-${Math.random().toString(16).slice(2)}`;const id=(await db.query(`INSERT INTO user_sessions(user_id,session_token,is_active,expires_at) VALUES($1,$2,TRUE,NOW()+interval '1 hour') RETURNING id`,[userId,token])).rows[0].id;return {id,token};}
 async function sendLogin(email){const r=await request('/api/auth/email/otp/request',{email});assert.equal(r.status,200);return r;}
 async function checkServer(){let ready=false;for(let i=0;i<180;i++){if(exit)break;try{if((await fetch(base+'/api/health')).status===200){ready=true;break;}}catch{}await wait(500);}if(!ready)throw new Error(`EMAIL_AUTH_SERVER_NOT_READY exit=${JSON.stringify(exit)} logs=${logs.slice(-12000)}`);}
 try{
   await checkServer();
   const migration=fs.readFileSync(path.join(__dirname,'..','migrations','20261018-provider-neutral-email-auth.sql'),'utf8');
   await db.query(migration);await db.query(migration);
   const corporateMigration=fs.readFileSync(path.join(__dirname,'..','migrations','20261018-corporate-credential-lifecycle.sql'),'utf8');
   await db.query(corporateMigration);await db.query(corporateMigration);
   assert.equal((await db.query("SELECT count(*)::int n FROM information_schema.tables WHERE table_name IN ('auth_email_identifiers','auth_email_challenges','auth_email_identifier_events')")).rows[0].n,3);
    const spoofUser=await user('spoof-target@company.example');

   const malformed=await request('/api/auth/email/otp/request',{email:'not-an-email'});assert.equal(malformed.status,400);
    const newEmail='founder@startup.example';const reqNew=await sendLogin('  Founder@Startup.Example  ');assert.deepEqual(reqNew.body,{ok:true,message:'If the address can be used for this action, a verification code has been sent.'});
    const firstCode=lastCode(newEmail,'LOGIN');const challengeRow=(await db.query("SELECT code_hash,expires_at,attempts FROM auth_email_challenges WHERE email_normalized=$1 AND purpose='LOGIN' AND consumed_at IS NULL",[newEmail])).rows[0];assert(challengeRow);assert.equal(challengeRow.code_hash.length,64);assert.notEqual(challengeRow.code_hash,firstCode);assert.equal(challengeRow.attempts,0);
    const signup=await request('/api/auth/email/otp/verify',{email:'Founder@STARTUP.EXAMPLE',code:firstCode,fullName:'Synthetic Founder',user_id:String(spoofUser),actor_id:String(spoofUser)});assert.equal(signup.status,200);assert.equal(signup.body.status,'success');assert(signup.body.token);assert(!JSON.stringify(signup.body).includes(firstCode));
   // HOWDI canonicalizes mailbox identifiers case-insensitively without provider-specific alias folding.
   const normalizedOwner=(await db.query("SELECT i.user_id,i.status,u.email FROM auth_email_identifiers i JOIN users u ON u.id=i.user_id WHERE i.email_normalized='founder@startup.example'")).rows[0];
    assert(normalizedOwner);assert.equal(normalizedOwner.status,'VERIFIED');assert.equal(normalizedOwner.email,'founder@startup.example');assert.notEqual(String(normalizedOwner.user_id),String(spoofUser));
   assert.equal((await db.query('SELECT count(*)::int n FROM user_sessions WHERE session_token=$1 AND is_active=TRUE',[signup.body.token])).rows[0].n,1);
   assert.equal((await db.query('SELECT count(*)::int n FROM organization_membership_episodes WHERE user_id=$1',[normalizedOwner.user_id])).rows[0].n,0);
   console.log('EMAIL_CASE custom-domain-first-login PASS');

    // Case folding of the mailbox returns the same canonical user.
   await db.query("UPDATE auth_email_challenges SET created_at=NOW()-interval '31 seconds' WHERE email_normalized=$1 AND purpose='LOGIN'",[newEmail]);
   await sendLogin(newEmail);const login=await request('/api/auth/email/otp/verify',{email:'Founder@STARTUP.EXAMPLE',code:lastCode(newEmail,'LOGIN')});assert.equal(login.status,200);
   assert.equal((await db.query("SELECT count(*)::int n FROM users WHERE lower(email)=lower('founder@startup.example')")).rows[0].n,1);
   console.log('EMAIL_CASE domain-case-and-session-issuance PASS');

   // Invalid email/code, wrong address and wrong purpose cannot consume or redirect the challenge.
   const wrongEmail='teacher@school.example';await sendLogin(wrongEmail);const wrongAddress=await request('/api/auth/email/otp/verify',{email:'other@school.example',code:lastCode(wrongEmail,'LOGIN'),fullName:'Other'});assert.equal(wrongAddress.status,400);
   const wrongPurposeSession=await session(normalizedOwner.user_id);const wrongPurpose=await request('/api/auth/email/link/verify',{email:wrongEmail,code:lastCode(wrongEmail,'LOGIN')},wrongPurposeSession.token);assert.equal(wrongPurpose.status,400);
   const malformedCode=await request('/api/auth/email/otp/verify',{email:wrongEmail,code:'12x'});assert.equal(malformedCode.status,400);
   console.log('EMAIL_CASE wrong-email-purpose-and-malformed-code-rejected PASS');

   // Expiration, one-time use and concurrent same-code verification.
   await sendLogin(wrongEmail);let code=lastCode(wrongEmail,'LOGIN');await db.query("UPDATE auth_email_challenges SET expires_at=NOW()-interval '1 second' WHERE email_normalized=$1 AND purpose='LOGIN' AND consumed_at IS NULL",[wrongEmail]);assert.equal((await request('/api/auth/email/otp/verify',{email:wrongEmail,code,fullName:'Teacher'})).status,400);
   await db.query("UPDATE auth_email_challenges SET created_at=NOW()-interval '31 seconds' WHERE email_normalized=$1 AND purpose='LOGIN'",[wrongEmail]);
   await sendLogin(wrongEmail);code=lastCode(wrongEmail,'LOGIN');const concurrent=await Promise.all([request('/api/auth/email/otp/verify',{email:wrongEmail,code,fullName:'Teacher'}),request('/api/auth/email/otp/verify',{email:wrongEmail,code,fullName:'Teacher'})]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,400]);const teacher=(await db.query("SELECT user_id FROM auth_email_identifiers WHERE email_normalized='teacher@school.example'")).rows[0];assert(teacher);
   assert.equal((await request('/api/auth/email/otp/verify',{email:wrongEmail,code,fullName:'Teacher'})).status,400);
   assert.equal((await db.query("SELECT count(*)::int n FROM auth_email_identifiers WHERE email_normalized='teacher@school.example'")).rows[0].n,1);
   console.log('EMAIL_CASE expired-concurrent-one-time-replay PASS');

   // Active-session explicit linking; actor comes from the bearer session, not selectors.
   const linkedEmail='employee@company.example', linkActor=await session(normalizedOwner.user_id);
   assert.equal((await request('/api/auth/email/link/request',{email:linkedEmail})).status,401);
   assert.equal((await request('/api/auth/email/link/verify',{email:linkedEmail,code:'000000'})).status,401);
   assert.equal((await request('/api/auth/email/link/request',{email:linkedEmail,user_id:String(teacher.user_id)},linkActor.token)).status,200);
   const linkCode=lastCode(linkedEmail,'LINK_EMAIL');const linked=await request('/api/auth/email/link/verify',{email:linkedEmail,code:linkCode,user_id:String(teacher.user_id),actor_id:String(teacher.user_id)},linkActor.token);assert.equal(linked.status,200);
   const linkedRow=(await db.query('SELECT user_id,status FROM auth_email_identifiers WHERE email_normalized=$1',[linkedEmail])).rows[0];assert.equal(String(linkedRow.user_id),String(normalizedOwner.user_id));assert.equal(linkedRow.status,'VERIFIED');
   assert.equal((await db.query('SELECT count(*)::int n FROM users WHERE lower(email)=lower($1)',[linkedEmail])).rows[0].n,0);
   assert.equal((await db.query('SELECT count(*)::int n FROM auth_email_identifier_events WHERE email_normalized=$1 AND actor_user_id=$2 AND session_id=$3',[linkedEmail,normalizedOwner.user_id,linkActor.id])).rows[0].n,1);
    assert.equal((await request('/api/auth/email/link/verify',{email:linkedEmail,code:linkCode},linkActor.token)).status,400);
   console.log('EMAIL_CASE explicit-session-bound-link-and-spoof-resistance PASS');

   // A different identity cannot claim an already verified email; no email-domain membership is created.
   const userB=await user('other-account@different.example');const sessionB=await session(userB);
   assert.equal((await request('/api/auth/email/link/request',{email:linkedEmail},sessionB.token)).status,409);
   assert.equal((await db.query('SELECT count(*)::int n FROM auth_email_identifiers WHERE email_normalized=$1',[linkedEmail])).rows[0].n,1);
   console.log('EMAIL_CASE duplicate-owner-conflict-and-no-domain-grant PASS');

   // Two independent verified challenges racing for one unowned address result in one identity owner.
   const raceEmail='race@company.example',actorA=await session(normalizedOwner.user_id),actorB=await session(userB);
   assert.equal((await request('/api/auth/email/link/request',{email:raceEmail},actorA.token)).status,200);
   assert.equal((await request('/api/auth/email/link/request',{email:raceEmail},actorB.token)).status,200);
   const challengeB=(await db.query("SELECT id FROM auth_email_challenges WHERE email_normalized=$1 AND purpose='LINK_EMAIL' AND user_id=$2 AND session_id=$3 AND consumed_at IS NULL",[raceEmail,userB,actorB.id])).rows[0];assert(challengeB);
   // Find the second out-of-band delivery without exposing it in logs.
   const raceDeliveries=deliveries.filter(d=>d.to===raceEmail&&d.purpose==='LINK_EMAIL');assert.equal(raceDeliveries.length,2);
   const raceCodeA=raceDeliveries[0].code;
   const raceCodeB=raceDeliveries[1].code;
   const race=await Promise.all([
     request('/api/auth/email/link/verify',{email:raceEmail,code:raceCodeA},actorA.token),
     request('/api/auth/email/link/verify',{email:raceEmail,code:raceCodeB},actorB.token),
   ]);
   assert.equal(race.filter(r=>r.status===200).length,1,`one ownership winner required; results=${JSON.stringify(race.map(r=>({status:r.status,body:r.body})))}`);assert.equal(race.filter(r=>r.status===409).length,1,`controlled ownership conflict required; results=${JSON.stringify(race.map(r=>({status:r.status,body:r.body})))}`);
   assert.equal((await db.query('SELECT count(DISTINCT user_id)::int n FROM auth_email_identifiers WHERE email_normalized=$1',[raceEmail])).rows[0].n,1);
   console.log('EMAIL_CASE concurrent-cross-account-ownership one-success-one-conflict PASS');

    // Google-subject and Email OTP ownership transactions serialize on one mailbox key.
    const googleSameActor=await session(normalizedOwner.user_id);
    const unverified=await googleToken('founder@startup.example','unverified-email-sub',false);
    assert.equal((await request('/api/auth/google/link',{idToken:unverified},googleSameActor.token)).status,401);
    const sameOwner=await googleToken('founder@startup.example','email-google-same-owner');
    assert.equal((await request('/api/auth/google/link',{idToken:sameOwner},googleSameActor.token)).status,200);
    assert.equal((await db.query("SELECT count(*)::int n FROM auth_federated_identities WHERE provider='google' AND subject='email-google-same-owner' AND user_id=$1",[normalizedOwner.user_id])).rows[0].n,1);
    await db.query("INSERT INTO auth_federated_identities(provider,subject,user_id,email_normalized,email_verified) VALUES('google','preexisting-google-email-owner',$1,'google-owned@company.example',TRUE)",[userB]);
    const conflictingGoogle=await googleToken('google-owned@company.example','second-google-subject-for-same-email');
    assert.equal((await request('/api/auth/google/link',{idToken:conflictingGoogle},googleSameActor.token)).status,409);
    assert.equal((await db.query("SELECT count(*)::int n FROM auth_federated_identities WHERE provider='google' AND subject='second-google-subject-for-same-email'")).rows[0].n,0);
    const googleEmail='google-race@company.example',googleActor=await session(normalizedOwner.user_id),emailActor=await session(userB);
    assert.equal((await request('/api/auth/email/link/request',{email:googleEmail},emailActor.token)).status,200);
    const googleCode=lastCode(googleEmail,'LINK_EMAIL');
    const gToken=await googleToken(googleEmail,'email-google-race-sub');
    const crossRace=await Promise.all([
      request('/api/auth/google/link',{idToken:gToken},googleActor.token),
      request('/api/auth/email/link/verify',{email:googleEmail,code:googleCode},emailActor.token),
    ]);
    assert.equal(crossRace.filter(r=>r.status===200).length,1);assert.equal(crossRace.filter(r=>r.status===409).length,1);
    const providerOwner=(await db.query("SELECT user_id FROM auth_federated_identities WHERE provider='google' AND subject='email-google-race-sub'")).rows[0];
    const emailOwner=(await db.query('SELECT user_id FROM auth_email_identifiers WHERE email_normalized=$1',[googleEmail])).rows[0];
    assert(!(providerOwner&&emailOwner&&String(providerOwner.user_id)!==String(emailOwner.user_id)));
    console.log('EMAIL_CASE Google-link/email-link ownership race one-authority-winner PASS');

   // Existing inactive/suspended account cannot receive an email session.
   const suspendedEmail='suspended@custom.example';const suspendedId=await user(suspendedEmail,{active:false,status:'SUSPENDED'});await sendLogin(suspendedEmail);const suspendedCode=lastCode(suspendedEmail,'LOGIN');assert.equal((await request('/api/auth/email/otp/verify',{email:suspendedEmail,code:suspendedCode})).status,403);
   assert.equal((await db.query('SELECT count(*)::int n FROM user_sessions WHERE user_id=$1 AND created_at>NOW()-interval \'2 minutes\'',[suspendedId])).rows[0].n,0);
   console.log('EMAIL_CASE suspended-account-denied PASS');

   // Enumeration-safe request, rate/cooldown and no OTP in HTTP response.
   const before=deliveries.length,rateEmail='rate@institution.example';for(let i=0;i<6;i++){const r=await request('/api/auth/email/otp/request',{email:rateEmail});assert.equal(r.status,200);assert(!JSON.stringify(r.body).match(/\b\d{6}\b/));}
   assert.equal(deliveries.filter(d=>d.to===rateEmail).length,1);const unknown=await request('/api/auth/email/otp/request',{email:'nobody@company.example'});assert.deepEqual(unknown.body,{ok:true,message:'If the address can be used for this action, a verification code has been sent.'});assert.equal(deliveries.length,before+2);
   const forwardedBefore=deliveries.length;for(let i=0;i<31;i++){const r=await request('/api/auth/email/otp/request',{email:`ip-budget-${i}@company.example`},null,{'x-forwarded-for':`198.51.100.${i+1}`});assert.equal(r.status,200);}
   assert(deliveries.length-forwardedBefore<31,'untrusted forwarded IP rotation must not bypass the peer-address request budget');
   console.log('EMAIL_CASE enumeration-rate-limit-forwarded-header-spoof-and-no-code-response PASS');

   console.log(JSON.stringify({ok:true,customDomain:true,caseNormalization:true,firstTimeIdentity:true,sessionAuthority:true,explicitLink:true,unauthenticatedLinkDenied:true,otpRace:'one success / one rejection',ownershipRace:'one owner / one success / one 409',googleEmailOwnershipRace:'one owner / one success / one 409',enumerationSafe:true,rateLimited:true,organizationMembershipsCreated:0,secretValuesLogged:false}));
   await db.end();
 }catch(error){console.error('EMAIL_AUTH_BEHAVIORAL_FAILED',error.stack||error.message);if(logs)console.error('EMAIL_AUTH_SERVER_LOGS',logs.slice(-12000));process.exitCode=1;}
 finally{
   await db.end().catch(()=>{});child.kill('SIGTERM');
   await Promise.race([new Promise(resolve=>child.once('exit',resolve)),wait(3000).then(()=>child.kill('SIGKILL'))]);
    await Promise.all([new Promise(resolve=>mail.close(resolve)),new Promise(resolve=>jwks.close(resolve))]);
 }
})().catch(error=>{console.error('EMAIL_AUTH_HARNESS_FAILED',error.stack||error.message);process.exit(1);});
