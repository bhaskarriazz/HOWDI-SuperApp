// CB-01 C — password sign-in with the public @username (real HTTP + real PostgreSQL).
// Email / mobile sign-in unchanged; one shared SR-02 throttle budget per account; generic failures; no internal ids for others.
const {pool,api,mkUser}=require('../k5e-pg/lib.cjs');
const sr02=require('../../security-sr02.cjs');
let pass=0,fail=0;function ok(c,m){if(c)pass++;else{fail++;console.log('  FAIL',m);}}
const login=(body)=>api('POST','/api/auth/login',{body});
(async()=>{
  const tag=Date.now().toString(36).slice(-5)+Math.floor(Math.random()*1000);
  const A=await mkUser('Login Asha','asha.'+tag,'HWD-LA'+tag);
  const B=await mkUser('Login Bilal','bilal_'+tag,'HWD-LB'+tag);
  const D=await mkUser('Digits Only','d'+tag,'HWD-LD'+tag);
  const pw='Correct-horse-'+tag+'-9';
  for(const u of [A,B,D])await pool.query('UPDATE users SET password_hash=$2 WHERE id=$1',[u.id,await sr02.hashPassword(pw)]);
  const A_email=(await pool.query('SELECT email,phone FROM users WHERE id=$1',[A.id])).rows[0];
  const generic=(r)=>r.status===401&&r.json&&r.json.message==='Invalid email/phone or password';

  // username forms (UI sends {username} for a bare handle and {email} for "@handle")
  let r=await login({username:'asha.'+tag,password:pw});ok(r.status===200,'username sign-in -> 200 (got '+r.status+' '+r.text.slice(0,120)+')');
  const tok=r.json&&(r.json.token||r.json.session_token||r.json.sessionToken);
  ok(!!tok,'username sign-in issues a session');
  ok(String(r.json?.user?.id??r.json?.user?.userId??'')===''||Number(r.json?.user?.id)===A.id,'session belongs to the handle owner');
  r=await login({email:'@asha.'+tag,password:pw});ok(r.status===200,'"@handle" via email field -> 200');
  r=await login({username:'@ASHA.'+tag.toUpperCase(),password:pw});ok(r.status===200,'handle is case-insensitive');
  // email + phone unchanged
  r=await login({email:A_email.email,password:pw});ok(r.status===200,'email sign-in unchanged');
  r=await login({phone:A_email.phone,password:pw});ok(r.status===200,'mobile sign-in unchanged');
  // failures are generic and identical for wrong password / unknown handle / malformed handle
  const wrong=await login({username:'bilal_'+tag,password:'Wrong-pass-123456'});
  const unknown=await login({username:'nobody_'+tag,password:'Wrong-pass-123456'});
  const weird=await login({username:'no',password:'Wrong-pass-123456'});
  ok(generic(wrong)&&generic(unknown)&&generic(weird),'wrong pw / unknown / malformed handle -> same generic 401');
  ok(wrong.text===unknown.text&&unknown.text===weird.text,'byte-identical failure bodies');
  ok(!/HWD-|howdi_id|master_id|identity_uuid/.test(wrong.text+unknown.text),'failures expose no internal ids');
  // a digits-only value is never treated as a handle (phone semantics preserved)
  r=await login({username:'1234567890',password:pw});ok(generic(r),'digits-only value is not a handle');
  // shared throttle budget: failures via the handle lock the same account for email too
  const Bmail=(await pool.query('SELECT email FROM users WHERE id=$1',[B.id])).rows[0].email;
  for(let i=0;i<4;i++)await login({username:'bilal_'+tag,password:'Wrong-pass-123456'});
  r=await login({email:Bmail,password:pw});ok(r.status===429&&r.json.code==='TOO_MANY_ATTEMPTS','handle failures count against the same account budget (got '+r.status+')');
  r=await login({username:'@bilal_'+tag,password:pw});ok(r.status===429,'locked for the handle form as well');
  // SR-05 password rules untouched: login does not change policy; registration-time policy is separate
  ok((await pool.query('SELECT password_hash FROM users WHERE id=$1',[A.id])).rows[0].password_hash.startsWith('scrypt'),'password stays salted scrypt');
  // inactive accounts cannot sign in by handle
  await pool.query("UPDATE users SET is_active=FALSE WHERE id=$1",[D.id]);
  r=await login({username:'d'+tag,password:pw});ok(r.status!==200,'inactive account refused by handle (got '+r.status+')');
  console.log(`username-sign-in: ${pass} passed, ${fail} failed`);await pool.end();process.exit(fail?1:0);
})().catch(e=>{console.log('CRASH',e);process.exit(1);});
