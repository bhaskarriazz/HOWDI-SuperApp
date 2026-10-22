// SR-01D (DEP-002) — the public vendor route never creates accounts, never acts for an unrelated identity and never
// activates vendor access. Real server + real PostgreSQL; synthetic accounts only.
const crypto=require('node:crypto');
const {mkAccount,api,pool}=require('./lib.cjs');
let pass=0,fail=0;
function ok(c,m){if(c)pass++;else{fail++;console.log('  FAIL',m);}}
const R='/api/vendor/auth/register';
const phone=()=>'9'+String(600000000+crypto.randomInt(0,90000000)).padStart(9,'0').slice(-9);
const tag=()=>crypto.randomBytes(3).toString('hex');
const usersWith=async(email,ph)=>Number((await pool.query('SELECT count(*)::int n FROM users WHERE LOWER(email)=LOWER($1) OR phone=$2',[email,ph])).rows[0].n);
const vendorRole=async(uid)=>(await pool.query(`SELECT ur.role_status FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND r.code='VENDOR'`,[uid])).rows[0];
const apps=async(uid)=>Number((await pool.query('SELECT count(*)::int n FROM howdi_vendor_applications WHERE user_id=$1',[uid])).rows[0].n);

(async()=>{
  // ---- a new email/phone cannot create an account (the H2 finding)
  const t=tag(), em=`sr01.vendor.${t}@example.test`, ph=phone();
  const body={ownerName:'Sr Vendor',businessName:'Sr Crafts',email:em,phone:ph,password:'Str0ng!Pass_'+t};
  const r1=await api('POST',R,{body});
  ok(r1.status===403&&r1.json&&r1.json.code==='ACCOUNT_REQUIRED',`new applicant refused with 403 ACCOUNT_REQUIRED (got ${r1.status} ${r1.text.slice(0,120)})`);
  ok(!(r1.json&&r1.json.token),'no session token is issued');
  ok(await usersWith(em,ph)===0,'no HOWDI account was created for the unverified phone');
  // replay and parallel duplicates do not create anything either
  const burst=await Promise.all([1,2,3].map(()=>api('POST',R,{body})));
  ok(burst.every(r=>r.status===403),`replayed/parallel registrations all refused (${burst.map(r=>r.status)})`);
  ok(await usersWith(em,ph)===0,'still no account after replays');
  // forged approval/verification fields are ignored
  const forged=await api('POST',R,{body:{...body,status:'APPROVED',role_status:'ACTIVE',roleStatus:'ACTIVE',verified:true,phone_verified:true,otp_verified:true,kyc_status:'VERIFIED'}});
  ok(forged.status===403,`forged verification/approval flags do not bypass the rule (got ${forged.status})`);
  ok(await usersWith(em,ph)===0,'no account after forged flags');

  // ---- someone else's identity: knowing a victim's email/phone is not enough
  const victim=await mkAccount('SrVictim');
  const v1=await api('POST',R,{body:{ownerName:'Attacker',businessName:'Hijack',email:victim.email,phone:phone(),password:'Wr0ng!Pass_'+tag()}});
  const v2=await api('POST',R,{body:{ownerName:'Attacker',businessName:'Hijack',email:`other.${tag()}@example.test`,phone:victim.phone,password:'Wr0ng!Pass_'+tag()}});
  ok(v1.status===409&&v2.status===409,`a victim's email or phone with the wrong password is refused (got ${v1.status}, ${v2.status})`);
  ok(!(v1.json&&v1.json.token)&&!(v2.json&&v2.json.token),'no session is issued for the victim');
  ok(await apps(victim.id)===0&&!(await vendorRole(victim.id)),'no application or vendor role was attached to the victim');
  const hdr=await api('POST',R,{token:victim.token,body:{ownerName:'Attacker',businessName:'Hijack',email:`other2.${tag()}@example.test`,phone:phone(),password:'Wr0ng!Pass_'+tag()}});
  ok(hdr.status===403&&await apps(victim.id)===0,'a stolen-looking bearer token in the request does not make the route act for that user');

  // ---- existing valid behaviour: the account holder who proves the password can apply; vendor stays PENDING
  // A fresh account registered through the public account API, with a password the test controls.
  const t2=tag(), em2=`sr01.owner.${t2}@example.test`, ph2=phone(), pw2='Own3r!Pass_'+tag()+'7'; // SR-05: independent of the name token
  const reg=await api('POST','/api/auth/register',{body:{full_name:'Sr Owner2 '+t2,email:em2,phone:ph2,password:pw2}});
  ok(reg.status===200||reg.status===201,`fixture: account registered through the public account API (got ${reg.status})`);
  const uid2=Number((await pool.query('SELECT id FROM users WHERE phone=$1',[ph2])).rows[0].id);
  const ap=await api('POST',R,{body:{ownerName:'Sr Owner2',businessName:'Owner Crafts',email:em2,phone:ph2,password:pw2}});
  ok(ap.status===201&&ap.json&&ap.json.roleStatus==='PENDING',`the account holder can still apply; vendor role PENDING (got ${ap.status} ${ap.text.slice(0,140)})`);
  const role=await vendorRole(uid2);
  ok(role&&role.role_status==='PENDING','VENDOR role is PENDING, never ACTIVE');
  ok(await apps(uid2)===1,'exactly one application recorded');
  const again=await api('POST',R,{body:{ownerName:'Sr Owner2',businessName:'Owner Crafts',email:em2,phone:ph2,password:pw2}});
  const roleAfter=await vendorRole(uid2);
  ok(roleAfter&&roleAfter.role_status==='PENDING',`a duplicate application cannot activate vendor access (role ${roleAfter&&roleAfter.role_status}, response ${again.status})`);
  if(await apps(uid2)>1) console.log('  NOTE pre-existing, out of SR-01 scope: a repeat application by the same holder records a second application row (approval still required)');

  // ---- a suspended account holder cannot apply even with the right password; status not revealed without the password
  const t3=tag(), em3=`sr01.susp.${t3}@example.test`, ph3=phone(), pw3='Susp3!Pass_'+tag()+'7'; // SR-05: independent of the name token
  await api('POST','/api/auth/register',{body:{full_name:'Sr Susp '+t3,email:em3,phone:ph3,password:pw3}});
  const uid3=Number((await pool.query('SELECT id FROM users WHERE phone=$1',[ph3])).rows[0].id);
  await pool.query(`UPDATE users SET account_status='SUSPENDED',is_active=FALSE WHERE id=$1`,[uid3]);
  const s1=await api('POST',R,{body:{ownerName:'S',businessName:'S',email:em3,phone:ph3,password:pw3}});
  ok(s1.status===403&&s1.json&&s1.json.code==='ACCOUNT_NOT_ACTIVE'&&!(s1.json&&s1.json.token),`suspended holder refused, no session (got ${s1.status} ${s1.json&&s1.json.code})`);
  const s2=await api('POST',R,{body:{ownerName:'S',businessName:'S',email:em3,phone:ph3,password:'Wr0ng!Pass_'+t3}});
  ok(s2.status===409,'wrong password answers 409 whatever the account status (no status oracle)');
  ok(await apps(uid3)===0,'no application for the suspended account');

  // ---- vendor login (unchanged route) still works for the pending applicant
  const vl=await api('POST','/api/vendor/auth/login',{body:{email:em2,identifier:em2,phone:ph2,password:pw2}});
  ok(vl.status!==500,`vendor login route still answers without error (got ${vl.status})`);

  console.log(`sr01-vendor-registration: ${pass} passed, ${fail} failed`);
  await pool.end();
  process.exit(fail?1:0);
})().catch(async e=>{console.log('CRASH',e&&e.stack||e);try{await pool.end();}catch{};process.exit(1);});
