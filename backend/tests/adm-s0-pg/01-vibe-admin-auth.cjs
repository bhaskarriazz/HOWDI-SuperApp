// ADM-S0: the six Vibe Admin commerce routes must verify a real, unexpired, unrevoked admin SESSION (same infrastructure as /api/admin/*).
// Real HTTP against the real server + real SQL. Synthetic credentials only.
const crypto=require('node:crypto');const {Pool}=require('pg');
const BASE=process.env.ADM_S0_BASE_URL,PGURL=process.env.ADM_S0_PG_URL;
const U=process.env.ADM_S0_ADMIN_USER,P=process.env.ADM_S0_ADMIN_PASS,NOCONF=process.env.ADM_S0_NO_AUTH_CONFIG==='1';
const pool=new Pool({connectionString:PGURL,max:2});
let pass=0,fail=0;const ok=(name,cond,extra='')=>{if(cond){pass++;console.log('PASS  '+name);}else{fail++;console.log('FAIL  '+name+(extra?'  -- '+extra:''));}};
const ROUTES=[
  ['POST','/api/v1/vibes/admin/commerce/cart-abandonment-scan'],
  ['GET','/api/v1/vibes/admin/commerce-integrity/dashboard'],
  ['POST','/api/v1/vibes/admin/commerce-integrity/scan'],
  ['PATCH','/api/v1/vibes/admin/commerce-integrity/cases/00000000-0000-4000-8000-000000000001'],
  ['GET','/api/v1/vibes/admin/commerce-integrity/health'],
  ['POST','/api/v1/vibes/admin/commerce/reconcile-orders'],
];
const WATCH=['vibe_commerce_cart_sessions','vibe_commerce_integrity_runs','vibe_commerce_integrity_cases','vibe_commerce_integrity_audit','vibe_commerce_daily_rollups','vibe_commerce_conversion_events','vibe_order_attribution','vibe_order_attribution_events','vibe_admin_actions'];
async function fingerprint(){
  const out={};
  for(const t of WATCH){
    const ex=(await pool.query('SELECT to_regclass($1) r',['public.'+t])).rows[0].r;
    if(!ex){out[t]='absent';continue;}
    const r=await pool.query(`SELECT count(*)::int c, COALESCE(md5(string_agg(x::text,'|' ORDER BY x::text)),'') h FROM ${t} x`);
    out[t]=r.rows[0].c+':'+r.rows[0].h;
  }
  return out;
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
async function call(method,path,{token,authz,body}={}){
  const headers={'Content-Type':'application/json'};
  if(token!==undefined)headers['x-howdi-admin-token']=token;
  if(authz)headers['Authorization']=authz;
  const r=await fetch(BASE+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(body||{})});
  let j=null;try{j=await r.json();}catch{}
  return {status:r.status,body:j};
}
async function login(){const r=await call('POST','/api/admin/login',{body:{username:U,password:P}});return {status:r.status,token:r.body&&r.body.token};}
(async()=>{
  try{
    let valid=null,expired=null,revoked=null;
    if(!NOCONF){
      const a=await login();ok('synthetic login yields a session',a.status===200&&!!a.token,'status '+a.status);valid=a.token;
      const b=await login();expired=b.token;
      await pool.query(`UPDATE howdi_admin_sessions SET expires_at=NOW()-INTERVAL '1 hour' WHERE token_hash=$1`,[crypto.createHash('sha256').update(expired).digest('hex')]);
      const c=await login();revoked=c.token;
      await pool.query(`UPDATE howdi_admin_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason='adm-s0 test' WHERE token_hash=$1`,[crypto.createHash('sha256').update(revoked).digest('hex')]);
    }else{
      const a=await call('POST','/api/admin/login',{body:{username:'admin',password:'admin'}});
      ok('no auth configured: login is not available (fail-closed)',a.status===503||a.status===401,'status '+a.status);
    }
    const forged='howdi-admin-'+crypto.randomBytes(32).toString('hex');
    const denyCases=[['no header',{}],['arbitrary non-empty token',{token:'x'}],['arbitrary token "undefined"',{token:'undefined'}],['well-formed but never-issued token',{token:forged}],['customer Bearer only',{authz:'Bearer customer-synthetic-token'}],['empty-looking whitespace token',{token:'   '}]];
    if(!NOCONF){denyCases.push(['expired session token',{token:expired}]);denyCases.push(['revoked session token',{token:revoked}]);denyCases.push(['valid token sent only in Authorization header',{authz:'Bearer '+valid}]);}
    // seed one abandonable cart so a bypass of cart-abandonment-scan would visibly mutate data
    let seeded=false;
    try{await pool.query(`DELETE FROM vibe_commerce_cart_sessions WHERE session_id LIKE 'adm-s0-seed-%'`);}catch(e){} // idempotent re-runs
    try{await pool.query(`INSERT INTO vibe_commerce_cart_sessions(session_id,status,vibe_item_count,last_activity_at) VALUES($1,'ACTIVE',1,NOW()-INTERVAL '5 hours')`,['adm-s0-seed-'+crypto.randomBytes(4).toString('hex')]);seeded=true;}catch(e){console.log('note: could not seed cart row: '+e.message.slice(0,90));}
    const before=await fingerprint();
    for(const [method,path] of ROUTES){
      for(const [label,creds] of denyCases){
        const r=await call(method,path,creds);
        ok(`${method} ${path.replace('/api/v1/vibes/admin/','')} — ${label} → 401`,r.status===401,'got '+r.status+' '+JSON.stringify(r.body).slice(0,80));
      }
    }
    const afterDenied=await fingerprint();
    ok('rejected requests made NO database mutation (fingerprint of all tables the six routes can write)',same(before,afterDenied),JSON.stringify({before,afterDenied}).slice(0,300));
    if(seeded){const r=await pool.query(`SELECT count(*)::int c FROM vibe_commerce_cart_sessions WHERE status='ACTIVE' AND session_id LIKE 'adm-s0-seed-%'`);ok('seeded abandonable cart is still ACTIVE after all rejected requests',r.rows[0].c===1);}
    // audit hygiene: denials must not store the presented token
    try{const a=await pool.query(`SELECT metadata::text m,path FROM howdi_admin_security_audit WHERE created_at>NOW()-INTERVAL '10 minutes'`);const leak=a.rows.some(x=>/howdi-admin-[0-9a-f]{20}|customer-synthetic-token|undefined/.test((x.m||'')));ok('audit rows for denials do not contain presented token material',!leak);}catch(e){ok('audit table readable',false,e.message);}
    if(!NOCONF){
      // valid session accepted
      const results={};
      for(const [method,path] of ROUTES){const r=await call(method,path,{token:valid});results[method+' '+path]=r.status;ok(`${method} ${path.replace('/api/v1/vibes/admin/','')} — valid admin session is accepted (not 401/403)`,r.status!==401&&r.status!==403,'got '+r.status);}
      if(seeded){const r=await pool.query(`SELECT count(*)::int c FROM vibe_commerce_cart_sessions WHERE status='ABANDONED' AND session_id LIKE 'adm-s0-seed-%'`);ok('valid session: cart-abandonment-scan performed its permitted write',r.rows[0].c===1);}
      // existing behaviour on the namespace's central gate is unchanged
      const g=await call('GET','/api/v1/vibes/admin/dashboard',{token:'x'});ok('blanket-gated sibling route still denies arbitrary token',g.status===401,'got '+g.status);
      const g2=await call('GET','/api/v1/vibes/admin/dashboard',{token:valid});ok('blanket-gated sibling route accepts valid session',g2.status!==401,'got '+g2.status);
      const a2=await call('GET','/api/admin/users',{token:'x'});ok('/api/admin/* central gate still denies arbitrary token',a2.status===401,'got '+a2.status);
    }
  }catch(e){fail++;console.log('FAIL  suite crashed: '+(e&&e.stack||e));}
  console.log(`\nADM-S0 suite: ${pass} passed, ${fail} failed`);
  await pool.end();process.exit(fail?1:0);
})();
