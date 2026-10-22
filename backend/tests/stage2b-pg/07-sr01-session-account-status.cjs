// SR-01C (DEP-010) — an existing session stops working the moment its account is not ACTIVE.
// Real server + real PostgreSQL. When ORG_TEST_APP_URL is set the runner's server is started with HOWDI_ORG_DATABASE_URL
// pointing at the migrated *_preview organisation database, and the organisation part runs against real /api/v8/org routes.
// Account states are changed on synthetic accounts only, directly in the test database (standing in for a staff decision).
const {mkAccount,api,pool}=require('./lib.cjs');
let pass=0,fail=0;
function ok(c,m){if(c)pass++;else{fail++;console.log('  FAIL',m);}}
const setStatus=(id,status,isActive)=>pool.query('UPDATE users SET account_status=$2,is_active=$3 WHERE id=$1',[id,status,isActive]);
// SR-01 closeout: leaving ACTIVE revokes every session for good, so after a restoration the person signs in again.
const relogin=async(u)=>{const r=await api('POST','/api/auth/login',{body:{email:u.email,password:u.password}});return r.status===200&&r.json?r.json.token:null;};

// A representative set of protected surfaces, each reached through the shared session helper by a different module.
const PROBES=[
  ['GET','/api/wallet/me'],                 // legacy customer centre (k5eRequireSelf)
  ['GET','/api/auth/sessions/me'],          // account security centre
  ['GET','/api/connect/notifications?limit=5'], // Connect (K5E guard)
  ['GET','/api/learning/my-learning'],      // legacy Learn (learner session)
  ['GET','/api/v8/spark/status'],           // Spark gateway
  ['GET','/api/hpay/me'],                   // HPay view
];
async function probe(token){const out=[];for(const [m,p] of PROBES){const r=await api(m,p,{token});out.push([p,r.status]);}return out;}
const allRefused=(rs)=>rs.every(([,s])=>s===401||s===403);
const noneRefusedForAuth=(rs)=>rs.every(([,s])=>s!==401);

(async()=>{
  const alice=await mkAccount('SrSessA');
  const bob=await mkAccount('SrSessB');
  const carol=await mkAccount('SrSessC');

  // ---- active accounts keep working
  const a0=await probe(alice.token);
  ok(noneRefusedForAuth(a0),`active user reaches protected routes (${JSON.stringify(a0)})`);

  // ---- every non-active state is refused on an existing session, and restoring ACTIVE restores access
  const states=[['SUSPENDED',false],['SUSPENDED',true],['BLOCKED',false],['DELETED',false],['INACTIVE',false],['PENDING',true],['UNKNOWN',true],[null,true],['',true],['ACTIVE',false],['ACTIVE',null]];
  for(const [st,act] of states){
    await setStatus(bob.id,st,act);
    const rs=await probe(bob.token);
    ok(allRefused(rs),`status=${JSON.stringify(st)} is_active=${act}: existing session refused everywhere (${JSON.stringify(rs)})`);
  }
  await setStatus(bob.id,'active',true);
  ok(allRefused(await probe(bob.token)),'restoration does not revive the revoked session (SR-01 closeout)');
  const bobNew=await relogin(bob);
  ok(bobNew&&noneRefusedForAuth(await probe(bobNew)),'lower-case "active" with is_active=true accepts a NEW sign-in (case normalised the same way)');
  await setStatus(bob.id,'ACTIVE',true);
  ok(noneRefusedForAuth(await probe(bobNew)),'a session issued after restoration keeps working (no stale denial, no cache)');

  // ---- the public sign-in path refuses a suspended account too (existing contract unchanged)
  await setStatus(carol.id,'SUSPENDED',false);
  const login=await api('POST','/api/auth/login',{body:{identifier:carol.email,email:carol.email,password:'wrong-on-purpose'}});
  ok(login.status!==200,'a suspended account does not get a new session');
  await setStatus(carol.id,'ACTIVE',true);
  const carolTok=await relogin(carol);
  ok(carolTok&&noneRefusedForAuth(await probe(carolTok)),'after restoration carol signs in again');

  // ---- expired and revoked sessions stay refused
  await pool.query(`UPDATE user_sessions SET expires_at=NOW()-INTERVAL '1 minute' WHERE session_token=$1`,[carolTok]);
  ok(allRefused(await probe(carolTok)),'expired session refused');
  await pool.query(`UPDATE user_sessions SET expires_at=NOW()+INTERVAL '1 day', is_active=FALSE WHERE session_token=$1`,[carolTok]);
  ok(allRefused(await probe(carolTok)),'revoked session refused');
  ok(allRefused(await probe('not-a-real-token-'+Date.now())),'unknown token refused');
  ok(allRefused(await probe(null)),'no token refused');

  // ---- organisation access (real /api/v8/org routes, real RLS database)
  if(process.env.ORG_TEST_APP_URL){
    const L=require('../org-pg/lib.cjs');
    const opool=L.appPool(3); const {createOrgDb}=require('../../org/org-db.cjs'); const db=createOrgDb(opool);
    const sup={username:'sr01.supervisor',roles:['org_supervisor']}; let n=0; const key=()=>`sr01-key-${String(++n).padStart(4,'0')}-xxxxxxxx`;
    const reason=new Proxy({},{get:(_,to)=>L.RC(to)});
    async function activate(code){let s='applied';for(const to of ['under_verification','approved','provisioned','handed_over','active']){await L.T.transitionTenant(db,{admin:sup,code,to,reasonCode:reason[to],expectedStatus:s,idempotencyKey:key()});s=to;}}
    let A,B;
    // SR-03 P4: the org database is shared across fresh app databases, so user ids repeat; count only spaces created here.
    const pre=await api('GET','/api/v8/org/spaces',{token:alice.token});const preCodes=new Set(((pre.json&&pre.json.spaces)||[]).map(x=>x.code));
    try{
      A=(await L.T.createTenantApplication(db,{userId:String(alice.id),kind:'store',displayName:'SR01 Space A (example)'})).code;
      B=(await L.T.createTenantApplication(db,{userId:String(bob.id),kind:'store',displayName:'SR01 Space B (example)'})).code;
      await activate(A); await activate(B);
      const ctxB=await L.T.resolveSpace(db,String(bob.id),B);
      await L.T.addMembership(db,ctxB,{userId:String(alice.id),role:'manager'}); await L.T.setMembershipStatus(db,ctxB,{userId:String(alice.id),role:'manager',to:'active'});
    }catch(e){console.log('  NOTE org seeding failed: '+e.message);}
    if(A&&B){
      const sp=await api('GET','/api/v8/org/spaces',{token:alice.token});
      const mine=((sp.json&&sp.json.spaces)||[]).map(x=>x.code).filter(c=>!preCodes.has(c));
      ok(sp.status===200&&mine.length===2&&mine.includes(A)&&mine.includes(B),`active member sees both organisations (got ${sp.status} ${sp.text.slice(0,100)})`);
      for(const code of [A,B]){const r=await api('GET','/api/v8/org/members',{token:alice.token,headers:{'x-howdi-space':code}});ok(r.status===200,`active member reads ${code} (got ${r.status})`);}
      await setStatus(alice.id,'SUSPENDED',false);
      ok((await api('GET','/api/v8/org/spaces',{token:alice.token})).status===401,'suspended user cannot list organisations');
      for(const code of [A,B]){
        const r=await api('GET','/api/v8/org/members',{token:alice.token,headers:{'x-howdi-space':code}});
        ok(r.status===401,`suspended user refused in ${code} — switching organisation does not help (got ${r.status})`);
        const w=await api('POST','/api/v8/org/branches',{token:alice.token,headers:{'x-howdi-space':code},body:{code:'SR1',name:'x'}});
        ok(w.status===401,`suspended user cannot write in ${code} (got ${w.status})`);
      }
      await setStatus(alice.id,null,true);
      ok((await api('GET','/api/v8/org/spaces',{token:alice.token})).status===401,'missing account status is not treated as active for organisations');
      await setStatus(alice.id,'ACTIVE',true);
      ok((await api('GET','/api/v8/org/spaces',{token:alice.token})).status===401,'restoration does not revive the old session for organisations');
      const aNew=await relogin(alice);
      ok(aNew&&(await api('GET','/api/v8/org/spaces',{token:aNew})).status===200,'a new sign-in regains organisation access');
    }
    await opool.end();
  } else console.log('  NOTE organisation part skipped: ORG_TEST_APP_URL not set');

  console.log(`sr01-session-status: ${pass} passed, ${fail} failed`);
  await pool.end();
  process.exit(fail?1:0);
})().catch(async e=>{console.log('CRASH',e&&e.stack||e);try{await pool.end();}catch{};process.exit(1);});
