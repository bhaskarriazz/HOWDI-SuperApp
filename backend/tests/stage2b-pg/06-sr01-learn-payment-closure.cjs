// SR-01B (DEP-011) — legacy Learn payments are closed by code, whatever the environment says.
// Real server + real PostgreSQL. Run twice through stage2b-pg/run.cjs: once with no provider settings and once with dummy
// provider settings (see docs/security/SR01_SECURITY_REMEDIATION_EVIDENCE.md). The server is started with
// NODE_OPTIONS=--require tests/stage2b-pg/sr01-no-egress.cjs so no request can leave the machine.
const fs=require('node:fs');
const crypto=require('node:crypto');
const {mkAccount,api,pool}=require('./lib.cjs');
let pass=0,fail=0;
function ok(c,m){if(c)pass++;else{fail++;console.log('  FAIL',m);}}
const withCreds=Boolean(process.env.RAZORPAY_KEY_ID);
const closed=(r)=>r.status===503&&r.json&&r.json.code==='LEGACY_PAYMENTS_CLOSED';

(async()=>{
  console.log(`  mode: provider settings ${withCreds?'PRESENT (dummy)':'ABSENT'}`);
  const alice=await mkAccount('SrLearnA');
  const bob=await mkAccount('SrLearnB');
  const paid=(await pool.query(`INSERT INTO learning_courses(title,is_active,publish_status,price,currency,purchase_mode) VALUES('SR01 paid course',TRUE,'PUBLISHED',499,'INR','PAID') RETURNING id`)).rows[0].id;
  const free=(await pool.query(`INSERT INTO learning_courses(title,is_active,publish_status,price,currency,purchase_mode) VALUES('SR01 free course',TRUE,'PUBLISHED',0,'INR','FREE') RETURNING id`)).rows[0].id;
  // A pending purchase as an earlier build could have left it (fixture for the activation endpoints).
  const pur=(await pool.query(`INSERT INTO learning_course_purchases(purchase_code,user_id,course_id,list_price,payable_amount,currency,payment_status,purchase_status,provider_name,provider_checkout_id)
    VALUES($1,$2,$3,499,499,'INR','PENDING','PENDING','RAZORPAY','order_SR01FIXTURE') RETURNING id`,['HOWDI-LEARN-SR01-'+crypto.randomBytes(3).toString('hex'),alice.id,paid])).rows[0].id;
  const counts=async()=>({
    tx:Number((await pool.query(`SELECT count(*)::int n FROM payment_transactions WHERE customer_user_id IN ($1,$2)`,[alice.id,bob.id])).rows[0].n),
    sess:Number((await pool.query(`SELECT count(*)::int n FROM learning_payment_checkout_sessions WHERE purchase_id=$1`,[pur])).rows[0].n),
    ev:Number((await pool.query(`SELECT count(*)::int n FROM learning_payment_provider_events WHERE purchase_id=$1 OR purchase_id IS NULL`,[pur])).rows[0].n),
    ent:Number((await pool.query(`SELECT count(*)::int n FROM learning_course_entitlements WHERE course_id=$1`,[paid])).rows[0].n),
    purchasesPaid:Number((await pool.query(`SELECT count(*)::int n FROM learning_course_purchases WHERE course_id=$1`,[paid])).rows[0].n),
    state:(await pool.query(`SELECT payment_status,purchase_status,provider_checkout_id FROM learning_course_purchases WHERE id=$1`,[pur])).rows[0],
  });
  const c0=await counts();

  // ---- paid checkout cannot be initiated (alice re-tries her own course, bob starts fresh)
  for(const who of [alice,bob]){
    const r=await api('POST','/api/learning/course-purchases',{token:who.token,body:{course_id:paid,payment_method:'UPI'}});
    ok(closed(r),`paid course checkout is refused with 503 LEGACY_PAYMENTS_CLOSED (got ${r.status} ${r.json&&r.json.code})`);
  }
  const forged=await api('POST','/api/learning/course-purchases',{token:bob.token,body:{course_id:paid,payment_status:'PAID',is_free:true,purchase_mode:'FREE',price:0}});
  ok(closed(forged),'forged client flags (payment_status, is_free, purchase_mode, price) cannot turn a paid course into a free unlock');

  // ---- every payment action, every spelling, every caller
  const actions=['razorpay-order','razorpay-verify','provider-session','dev-confirm'];
  const bodies=[{},{razorpay_payment_id:'pay_SR01',razorpay_order_id:'order_SR01FIXTURE',razorpay_signature:'00'},{force:true,payment_status:'PAID',dev:true,approved:true}];
  const variants=(a)=>[`/api/learning/course-purchases/${pur}/${a}`,`/api/learning/course-purchases/${pur}/${a}/`,`/API/Learning/Course-Purchases/${pur}/${a.toUpperCase()}`,`//api//learning/course-purchases/${pur}/${a}`,`/api/learning/course-purchases/${pur}/${encodeURIComponent(a)}?mode=live`,`/api/learning/course-purchases/${pur}/%72azorpay-${a.split('-')[1]||a}`];
  for(const a of actions){
    for(const path of variants(a)){
      for(const who of [alice,bob,null]){
        const r=await api('POST',path,{token:who&&who.token,body:bodies[(path.length+(who?1:0))%bodies.length]});
        ok(!(r.status>=200&&r.status<300),`POST ${path} (${who?'signed in':'anonymous'}) never succeeds (got ${r.status})`);
        if(path.startsWith('/api/learning/course-purchases/')&&!path.includes('%72')&&!path.includes('?'))ok(closed(r),`POST ${path} → 503 LEGACY_PAYMENTS_CLOSED (got ${r.status} ${r.json&&r.json.code})`);
      }
    }
    const put=await api('PUT',`/api/learning/course-purchases/${pur}/${a}`,{token:alice.token,body:{}});
    ok(!(put.status>=200&&put.status<300),`PUT …/${a} never succeeds (got ${put.status})`);
    const ov=await api('GET',`/api/learning/course-purchases/${pur}/${a}`,{token:alice.token,headers:{'x-http-method-override':'POST'}});
    ok(!(ov.status>=200&&ov.status<300),`GET with X-HTTP-Method-Override: POST on …/${a} never succeeds (got ${ov.status})`);
  }

  // ---- callbacks / webhooks / adapter events (signed or not) cannot change payment state
  const evt={provider:'TEST',event_id:'evt_SR01',session_code:'x',purchase_id:pur,payment_status:'PAID',amount:499,currency:'INR'};
  for(const [path,headers] of [['/api/payments/adapter/events',{'x-howdi-payment-signature':'00'}],['/api/payments/adapter/events/',{}],['/api/payments/razorpay/webhook',{'x-razorpay-signature':'00'}],['/API/PAYMENTS/ADAPTER/EVENTS',{}]]){
    const r=await api('POST',path,{body:evt,headers});
    ok(closed(r),`POST ${path} → 503 LEGACY_PAYMENTS_CLOSED (got ${r.status} ${r.json&&r.json.code})`);
  }

  // ---- nothing changed
  const c1=await counts();
  ok(c1.tx===c0.tx,`no payment_transactions rows were created (${c0.tx} → ${c1.tx})`);
  ok(c1.sess===c0.sess,'no checkout sessions were created');
  ok(c1.ev===c0.ev,'no provider events were recorded or processed');
  ok(c1.ent===c0.ent,'no entitlement to the paid course was granted');
  ok(c1.purchasesPaid===c0.purchasesPaid,'no new purchase rows for the paid course');
  ok(c1.state.payment_status==='PENDING'&&c1.state.purchase_status==='PENDING'&&c1.state.provider_checkout_id==='order_SR01FIXTURE','the pending purchase is untouched');

  // ---- read-only status reflects the closure and discloses no key
  const st=await api('GET','/api/learning/razorpay/status',{token:alice.token});
  ok(st.status===200&&st.json.configured===false&&st.json.closed===true&&st.json.key_id===null,`razorpay status: configured=false, closed=true, no key id (got ${st.text.slice(0,140)})`);
  const ps=await api('GET','/api/learning/payment-provider/status',{token:alice.token});
  ok(ps.status===200&&ps.json.closed===true&&ps.json.adapter_configured===false&&ps.json.live_gateway_connected===false,`payment-provider status reports closed (got ${ps.text.slice(0,140)})`);

  // ---- non-financial Learn flows still work
  const fr=await api('POST','/api/learning/course-purchases',{token:alice.token,body:{course_id:free}});
  ok(fr.status===200&&fr.json&&fr.json.status==='success',`a free course still unlocks (got ${fr.status} ${fr.text.slice(0,120)})`);
  const ent=(await pool.query(`SELECT entitlement_status FROM learning_course_entitlements WHERE user_id=$1 AND course_id=$2`,[alice.id,free])).rows[0];
  ok(ent&&ent.entitlement_status==='ACTIVE','the free course entitlement is ACTIVE');
  const ml=await api('GET','/api/learning/my-learning',{token:alice.token});
  ok(ml.status===200,`My Learning still loads (got ${ml.status})`);

  // ---- nothing left the machine
  const egress=process.env.SR01_EGRESS_LOG&&fs.existsSync(process.env.SR01_EGRESS_LOG)?fs.readFileSync(process.env.SR01_EGRESS_LOG,'utf8').trim():'';
  ok(!egress,`no outbound provider request was attempted (${egress||'none'})`);

  console.log(`sr01-learn-payments (${withCreds?'credentials present':'credentials absent'}): ${pass} passed, ${fail} failed`);
  await pool.end();
  process.exit(fail?1:0);
})().catch(async e=>{console.log('CRASH',e&&e.stack||e);try{await pool.end();}catch{};process.exit(1);});
