// Q-010-R2 N1 — the legacy Security Center "End session" must never report a sign-out that did not happen.
// Canonical session contract: GET /api/auth/sessions/me (opaque refs) + POST /api/auth/sessions/revoke { ref }, both on
// user_sessions — the only table getSessionUserFromRequest authenticates against. The legacy
// POST /api/security/sessions/:id/end only touched user_device_sessions, so the "ended" device kept working.
const {pool,api,mkAccount}=require('./lib.cjs');
let pass=0,fail=0;
const t=(name,cond,extra)=>{if(cond){pass++;console.log('ok  ',name);}else{fail++;console.log('FAIL',name,extra===undefined?'':JSON.stringify(extra).slice(0,300));}};
const login=async(u,ua)=>{const r=await api('POST','/api/auth/login',{body:{email:u.email,password:u.password},headers:ua?{'user-agent':ua}:{}});return r.status===200&&r.json?r.json.token:null;};
const authed=async(token)=>(await api('GET','/api/auth/sessions/me',{token})).status;

(async()=>{
  const owner=await mkAccount('Q010SessOwner');
  const phone=await login(owner,'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile');
  const laptop=await login(owner,'Mozilla/5.0 (Windows NT 10.0) Firefox/121');
  t('setup: two extra sign-ins for the same account',!!phone&&!!laptop);

  // A legacy register row exists for the laptop (as an older client would have created it).
  const legacy=(await pool.query(`INSERT INTO user_device_sessions(user_id,device_name,device_type,is_current) VALUES($1,'Old laptop','DESKTOP',FALSE) RETURNING id`,[owner.id])).rows[0].id;

  // 1. Legacy end route: anonymous refused, signed-in caller gets an honest 410 — never a fake success.
  t('legacy end route refuses an anonymous caller (401)',(await api('POST',`/api/security/sessions/${legacy}/end`,{body:{}})).status===401);
  const old=await api('POST',`/api/security/sessions/${legacy}/end`,{token:phone,body:{}});
  t('legacy end route no longer reports a sign-out (410, USE_AUTH_SESSIONS_REVOKE)',old.status===410&&old.json&&old.json.code==='USE_AUTH_SESSIONS_REVOKE',old);
  t('legacy end route response carries no session row, id or token',!/"session"|"id"|token|user_id/.test(old.text),old.text);
  t('legacy register row is left untouched (no silent half-action)',(await pool.query(`SELECT is_active FROM user_device_sessions WHERE id=$1`,[legacy])).rows[0].is_active===true);
  t('the laptop still authenticates — the legacy route did not pretend otherwise',(await authed(laptop))===200);

  // 2. Canonical revoke (what the legacy screen now calls): the ended session cannot authenticate anywhere.
  const list=await api('GET','/api/auth/sessions/me',{token:laptop});
  const laptopRef=(list.json&&list.json.sessions||[]).find(s=>s.current)?.ref;
  t('canonical list returns an opaque ref for the laptop',/^[A-Za-z0-9_-]{22}$/.test(String(laptopRef||'')),list.json);
  const rv=await api('POST','/api/auth/sessions/revoke',{token:phone,body:{ref:laptopRef}});
  t('owner ends the laptop session through the canonical route (200)',rv.status===200,rv);
  t('ENDED SESSION CANNOT AUTHENTICATE: session list refuses it (401)',(await authed(laptop))===401);
  t('ENDED SESSION CANNOT AUTHENTICATE: another protected route refuses it (401)',(await api('GET','/api/onboarding/state',{token:laptop})).status===401);
  t('ENDED SESSION CANNOT AUTHENTICATE: the ended token cannot revoke other devices',(await api('POST','/api/auth/sessions/revoke',{token:laptop,body:{ref:'A'.repeat(22)}})).status===401);
  const row=(await pool.query(`SELECT COUNT(*)::int n FROM user_sessions WHERE user_id=$1 AND is_active=FALSE AND revoked_reason='SIGNED_OUT_BY_OWNER'`,[owner.id])).rows[0].n;
  t('the revocation is persisted on user_sessions with a reason',row===1,row);
  t('the device that ended it keeps working',(await authed(phone))===200);
  t('the ended device is gone from the canonical list',!((await api('GET','/api/auth/sessions/me',{token:phone})).json.sessions||[]).some(s=>s.ref===laptopRef));

  // 3. Isolation: another account cannot end this account's session through either route.
  const other=await mkAccount('Q010SessOther');
  const phoneRef=((await api('GET','/api/auth/sessions/me',{token:phone})).json.sessions||[]).find(s=>s.current).ref;
  t('another account cannot revoke this account\'s session (404)',(await api('POST','/api/auth/sessions/revoke',{token:other.token,body:{ref:phoneRef}})).status===404);
  t('another account gets no success from the legacy route either (410)',(await api('POST',`/api/security/sessions/${legacy}/end`,{token:other.token,body:{}})).status===410);
  t('this account\'s session survives both attempts',(await authed(phone))===200);

  console.log(`q010r2-session-revocation: ${pass} passed, ${fail} failed`);
  await pool.end();
  process.exit(fail?1:0);
})().catch(async e=>{console.log('CRASH',e&&e.stack||e);try{await pool.end();}catch{};process.exit(1);});
