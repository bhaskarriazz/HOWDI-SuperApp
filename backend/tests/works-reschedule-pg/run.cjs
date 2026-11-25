#!/usr/bin/env node
// Works V8 worker journey on a real disposable PostgreSQL in preview mode (DB name ends "_preview").
//   WKRS_PG_URL=postgresql://postgres@127.0.0.1:54330/postgres node backend/tests/works-reschedule-pg/run.cjs
const {Pool}=require('pg');const {resolvePolicy}=require('../../works-v8-policy.cjs');const PP=resolvePolicy(process.env);const P={max:PP.maxRequests,cutoffH:PP.cutoffHours,expiryH:PP.expiryHours};const {spawn}=require('node:child_process');const crypto=require('node:crypto');const net=require('node:net');const path=require('node:path');
const base0=process.env.WKRS_PG_URL;if(!base0){console.error('WKRS_PG_URL required');process.exit(2);}
const withDb=(n)=>{const u=new URL(base0);u.pathname='/'+n;return u.toString();};
const sleep=(ms)=>new Promise((r)=>setTimeout(r,ms));
const freePort=()=>new Promise((ok,bad)=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});s.on('error',bad);});
let pass=0,fail=0;const t=(n,c,x)=>{if(c){pass++;}else{fail++;console.log('FAIL',n,x===undefined?'':JSON.stringify(x).slice(0,300));}};
(async()=>{
  const admin=new Pool({connectionString:withDb('postgres')});const db=`howdi_wkrs_${process.pid}_preview`;
  await admin.query(`CREATE DATABASE "${db}"`);const pool=new Pool({connectionString:withDb(db)});
  const port=await freePort();const base='http://127.0.0.1:'+port;let log='';
  const srv=spawn(process.execPath,[path.join(__dirname,'../../server.js')],{cwd:path.join(__dirname,'../..'),env:{...process.env,DATABASE_URL:withDb(db),PORT:String(port),HOST:'127.0.0.1',HOWDI_CONNECT_REF_SECRET:'wkrs',HOWDI_WORKS_PREVIEW:'1',HOWDI_PREVIEW_SANDBOX:'1',HOWDI_PREVIEW_DB_ALLOWLIST:db,NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
  srv.stdout.on('data',(d)=>{log+=d;});srv.stderr.on('data',(d)=>{log+=d;});
  let up=false;for(let i=0;i<120&&srv.exitCode===null;i++){await sleep(1000);try{if((await fetch(base+'/api/health')).ok){await sleep(3000);up=true;break;}}catch{}}
  t('server up',up,log.slice(-400));
  const api=async(m,p,tok,body)=>{const r=await fetch(base+p,{method:m,headers:{'content-type':'application/json',...(tok?{authorization:'Bearer '+tok}:{})},body:body===undefined?undefined:JSON.stringify(body)});const x=await r.text();let j=null;try{j=JSON.parse(x)}catch{}return {status:r.status,json:j,text:x};};
  let n=0;const mk=async(name)=>{n++;const tag=crypto.randomBytes(3).toString('hex');const hid='HWD-'+tag.toUpperCase()+n;const u=(await pool.query(`INSERT INTO users(full_name,email,phone,password_hash,howdi_id,master_id) VALUES($1,$2,$3,'x',$4,$5) RETURNING id`,[name,'wk'+n+tag+'@example.test','9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0'),hid,'MST-'+hid])).rows[0];const tok='tok-'+tag+crypto.randomBytes(5).toString('hex');await pool.query(`INSERT INTO user_sessions(id,user_id,session_token,is_active,created_at,last_seen_at) VALUES(gen_random_uuid(),$1,$2,TRUE,NOW(),NOW())`,[u.id,tok]);return {id:Number(u.id),tok};};
  try{
    const mkW=async(name,code,handle)=>{const W=await mk(name);await pool.query(`INSERT INTO works_workers(worker_code,full_name,phone,user_id,email,kyc_status,skill_status,account_status,active) SELECT $2,full_name,phone,id,email,'verified','verified','active',TRUE FROM users WHERE id=$1`,[W.id,code]);await pool.query(`INSERT INTO howdi_connect_profiles(user_id,public_username) VALUES($1,$2) ON CONFLICT (user_id) DO UPDATE SET public_username=EXCLUDED.public_username`,[W.id,handle]);W.wid=Number((await pool.query(`SELECT id FROM works_workers WHERE worker_code=$1`,[code])).rows[0].id);for(let d=0;d<7;d++)await pool.query(`INSERT INTO howdi_v8_works_hours(worker_id,weekday,start_min,end_min) VALUES($1,$2,540,1080)`,[W.wid,d]);return W;};
    const Wk=await mkW('Worker One','WRK-RS1','rs_worker'),Wk2=await mkW('Worker Two','WRK-RS2','rs_worker2');
    const C=await mk('Customer One'),C2=await mk('Customer Two'),X=await mk('Stranger');
    const istSlot=(dayOff,hour)=>{const d=new Date(Date.now()+dayOff*86400e3+330*60000);const day=d.toISOString().slice(0,10);return new Date(Date.parse(day+'T00:00:00Z')+(hour*60-330)*60000).toISOString();};
    const mkBooking=async(cust,wk,startsAt,state='CONFIRMED')=>{const wo=(await pool.query(`INSERT INTO works_work_orders(customer_user_id,worker_user_id,status,title,service_name,work_type,city,schedule_date,schedule_time,booking_source,active,work_code) VALUES($1,$2,'accepted','Plumbing','Plumbing','on_site','Khammam',CURRENT_DATE,CURRENT_TIME,'V8',TRUE,$3) RETURNING id`,[cust.id,wk.id,'V8-'+crypto.randomBytes(5).toString('hex').toUpperCase()])).rows[0].id;
      await pool.query(`INSERT INTO howdi_v8_works_bookings(work_order_id,worker_id,customer_user_id,state,starts_at,area,summary,amount,fee,method,pay_state,hold_txn) VALUES($1,$2,$3,$4,$5,'Wyra Road','Fix tap',500,50,'HPAY','HELD','HPW-TESTHOLD')`,[wo,wk.wid,cust.id,state,startsAt]);
      await pool.query(`INSERT INTO howdi_v8_works_private(work_order_id,address) VALUES($1,'12 Test Lane')`,[wo]);await pool.query(`INSERT INTO howdi_v8_works_consents(work_order_id,status,fields) VALUES($1,'GIVEN','["address"]'::jsonb)`,[wo]);return Number(wo);};
    const codeFor=async(cust,woid)=>{const r=await api('GET','/api/v8/works/bookings?tab=active',cust.tok);const l=(r.json&&(r.json.items||r.json.bookings))||[];return l.map((x)=>x.public_key).find(Boolean);};
    const t1=istSlot(3,10),t2=istSlot(3,14),t3=istSlot(4,11),t4=istSlot(5,12);
    const w1=await mkBooking(C,Wk,t1);const code=await codeFor(C,w1);t('booking code resolves',/^BKG-/.test(code||''),code);
    const R=(who,sub,body)=>api('POST',`/api/v8/works/bookings/${code}/${sub}`,who.tok,body||{});
    const pay0=(await pool.query(`SELECT starts_at,pay_state,hold_txn,refund_txn,release_txn FROM howdi_v8_works_bookings WHERE work_order_id=$1`,[w1])).rows[0];
    // auth + ownership
    let r=await fetch(base+`/api/v8/works/bookings/${code}/reschedule`,{method:'POST'});t('anonymous 401',r.status===401);
    r=await R(X,'reschedule',{starts_at:t2});t('stranger gets 404 (booking invisible)',r.status===404,r.status);
    r=await R(Wk,'reschedule',{starts_at:t2});t('worker cannot request a reschedule (403)',r.status===403,r.text.slice(0,120));
    r=await R(C2,'reschedule',{starts_at:t2});t('another customer 404',r.status===404);
    // validation
    r=await R(C,'reschedule',{starts_at:'nonsense'});t('bad time 400',r.status===400);
    r=await R(C,'reschedule',{starts_at:t1});t('same time 400',r.status===400&&r.json.code==='SAME_TIME',r.text.slice(0,120));
    r=await R(C,'reschedule',{starts_at:new Date(Date.now()-3600e3).toISOString()});t('past / off-slot refused',r.status===409,r.status);
    r=await R(C,'reschedule',{starts_at:t2,reason:'call me 9876543210'});t('phone in reason refused',r.status===400&&r.json.code==='PRIVATE_IN_PUBLIC');
    // conflict with another booking of the same worker
    const wOther=await mkBooking(C2,Wk,t3);
    r=await R(C,'reschedule',{starts_at:t3});t('slot held by another booking refused',r.status===409&&r.json.code==='SLOT_TAKEN',r.text.slice(0,150));
    // happy request; concurrent duplicates
    const [a,b]=await Promise.all([R(C,'reschedule',{starts_at:t2,reason:'Meeting at work'}),R(C,'reschedule',{starts_at:t4,reason:'Meeting at work'})]);
    t('exactly one concurrent request is created',[a.status,b.status].sort().join()==='200,409',[a.status,b.status,a.text.slice(0,100),b.text.slice(0,100)]);
    const okR=a.status===200?a:b;const asked=a.status===200?t2:t4;
    t('request returns pending state, booking time unchanged',okR.json.booking.reschedule.pending&&okR.json.booking.reschedule.pending.status==='pending'&&okR.json.booking.starts_at===new Date(t1).toISOString(),okR.text.slice(0,300));
    t('actions: customer can withdraw, no second request',okR.json.booking.actions.includes('cancel_reschedule')&&!okR.json.booking.actions.includes('reschedule'));
    let row=(await pool.query(`SELECT * FROM howdi_v8_works_bookings WHERE work_order_id=$1`,[w1])).rows[0];t('db: booking time NOT modified by the request',new Date(row.starts_at).toISOString()===new Date(t1).toISOString());
    r=await R(C,'reschedule',{starts_at:t4});t('second request while pending → 409',r.status===409&&r.json.code==='ALREADY_PENDING');
    // worker view
    r=await api('GET',`/api/v8/works/bookings/${code}`,Wk.tok);t('worker sees pending request + accept/decline actions',r.json.booking.reschedule.pending&&r.json.booking.actions.includes('accept_reschedule')&&r.json.booking.actions.includes('decline_reschedule'),r.text.slice(0,200));
    t('no customer private data or ids in worker reschedule payload',!/12 Test Lane/.test(JSON.stringify(r.json.booking.reschedule))&&!/"customer_user_id"|"work_order_id"/.test(r.text));
    // wrong party
    r=await R(C,'reschedule/accept');t('customer cannot accept',r.status===403);
    r=await R(Wk2,'reschedule/accept');t('unrelated worker cannot accept (404)',r.status===404);
    r=await R(X,'reschedule/decline');t('stranger cannot decline (404)',r.status===404);
    // worker conflict at acceptance time
    await mkBooking(C2,Wk,asked);
    r=await R(Wk,'reschedule/accept');t('accept refused if the slot got taken meanwhile',r.status===409&&r.json.code==='SLOT_TAKEN',r.text.slice(0,150));
    row=(await pool.query(`SELECT starts_at FROM howdi_v8_works_bookings WHERE work_order_id=$1`,[w1])).rows[0];t('time still original after refused accept',new Date(row.starts_at).toISOString()===new Date(t1).toISOString());
    r=await R(Wk,'reschedule/decline',{reason:'Not free then'});t('worker declines',r.status===200&&r.json.booking.reschedule.last.status==='declined'&&!r.json.booking.reschedule.pending,r.text.slice(0,200));
    r=await R(Wk,'reschedule/decline');t('repeat decline 409',r.status===409);
    // new request, accepted; concurrent accept
    const t5=istSlot(6,15);
    r=await R(C,'reschedule',{starts_at:t5});t('new request after decline OK',r.status===200);
    const [x1,x2]=await Promise.all([R(Wk,'reschedule/accept'),R(Wk,'reschedule/accept')]);t('exactly one accept wins',[x1.status,x2.status].sort().join()==='200,409',[x1.status,x2.status]);
    row=(await pool.query(`SELECT * FROM howdi_v8_works_bookings WHERE work_order_id=$1`,[w1])).rows[0];t('db: time moved only after acceptance',new Date(row.starts_at).toISOString()===new Date(t5).toISOString());
    t('no payment fields touched',row.pay_state===pay0.pay_state&&row.hold_txn===pay0.hold_txn&&!row.refund_txn&&!row.release_txn&&Number(row.amount)===500);
    r=await api('GET',`/api/v8/works/bookings/${code}`,C.tok);
    t('history kept: original time recorded, timeline attributed',r.json.booking.reschedule.last.status==='accepted'&&r.json.booking.reschedule.last.original_starts_at===new Date(t1).toISOString()&&r.json.booking.timeline.some((e)=>e.event==='reschedule_requested'&&e.actor==='customer')&&r.json.booking.timeline.some((e)=>e.event==='reschedule_accepted'&&e.actor==='worker'),r.text.slice(0,200));
    // limit
    // db immutability
    const upd=async(q,a)=>{try{await pool.query(q,a);return 'ok';}catch(e){return e.message;}};
    t('db: history rows cannot be deleted',/permanent/.test(await upd(`DELETE FROM howdi_v8_works_reschedules WHERE work_order_id=$1`,[w1])));
    t('db: times cannot be rewritten',/permanent/.test(await upd(`UPDATE howdi_v8_works_reschedules SET requested_starts_at=NOW() WHERE work_order_id=$1`,[w1])));
    t('db: only one pending per booking',/duplicate|unique/i.test(await upd(`INSERT INTO howdi_v8_works_reschedules(work_order_id,original_starts_at,requested_starts_at,status) VALUES($1,NOW(),NOW(),'PENDING'),($1,NOW(),NOW(),'PENDING')`,[w1])));
    // lifecycle: a booking that has moved on cannot be rescheduled, pending lapses
    const w2=await mkBooking(C,Wk2,istSlot(3,10));const c2=(await api('GET','/api/v8/works/bookings?tab=active',C.tok)).json.items.map((x)=>x.public_key).find((k)=>k!==code);
    r=await api('POST',`/api/v8/works/bookings/${c2}/reschedule`,C.tok,{starts_at:istSlot(4,10)});t('request on second booking ok',r.status===200,r.text.slice(0,120));
    await pool.query(`UPDATE howdi_v8_works_bookings SET state='EN_ROUTE' WHERE work_order_id=$1`,[w2]);
    r=await api('GET',`/api/v8/works/bookings/${c2}`,C.tok);t('pending request lapses when the booking moves on',!r.json.booking.reschedule.pending&&r.json.booking.reschedule.last.status==='cancelled',r.text.slice(0,200));
    r=await api('POST',`/api/v8/works/bookings/${c2}/reschedule`,C.tok,{starts_at:istSlot(5,10)});t('cannot reschedule once the worker is en route',r.status===409);
    await pool.query(`UPDATE howdi_v8_works_bookings SET state='CONFIRMED' WHERE work_order_id=$1`,[w2]);
    // expiry
    r=await api('POST',`/api/v8/works/bookings/${c2}/reschedule`,C.tok,{starts_at:istSlot(5,16)});
    await pool.query(`ALTER TABLE howdi_v8_works_reschedules DISABLE TRIGGER howdi_v8_works_resched_guard_trg`);await pool.query(`UPDATE howdi_v8_works_reschedules SET created_at=NOW()-interval '${P.expiryH+1} hours' WHERE work_order_id=$1 AND status='PENDING'`,[w2]);await pool.query(`ALTER TABLE howdi_v8_works_reschedules ENABLE TRIGGER howdi_v8_works_resched_guard_trg`);
    r=await api('GET',`/api/v8/works/bookings/${c2}`,C.tok);t('unanswered request expires after 24h',!r.json.booking.reschedule.pending&&r.json.booking.reschedule.last.status==='expired',r.text.slice(0,200));
    // ---- server-side enforcement at every transition (checked straight in the database, no screen read in between)
    const pend=async(w)=>(await pool.query(`SELECT status,response_note FROM howdi_v8_works_reschedules WHERE work_order_id=$1 ORDER BY id DESC LIMIT 1`,[w])).rows[0];
    const bk=async(startsAt,wk,cu)=>{const w=await mkBooking(cu,wk,startsAt);const c=(await api('GET','/api/v8/works/bookings?tab=active',cu.tok)).json.items.map((x)=>x.public_key);return {w,codes:c};};
    const Cx=await mk('Customer Three');const b3=await mkBooking(Cx,Wk2,istSlot(2,12));const cc=(await api('GET','/api/v8/works/bookings?tab=active',Cx.tok)).json.items[0].public_key;
    r=await api('POST',`/api/v8/works/bookings/${cc}/reschedule`,Cx.tok,{starts_at:istSlot(3,13)});t('request ok (customer 3)',r.status===200,r.text.slice(0,100));
    r=await api('POST',`/api/v8/works/bookings/${cc}/cancel`,Cx.tok,{});t('customer cancels the booking',r.status===200,r.text.slice(0,100));
    let pr=await pend(b3);t('db: cancelling the booking ends the pending request immediately',pr&&pr.status==='CANCELLED'&&pr.response_note==='Booking changed',pr);
    const Cy=await mk('Customer Four');const b4=await mkBooking(Cy,Wk2,istSlot(2,15));const cy=(await api('GET','/api/v8/works/bookings?tab=active',Cy.tok)).json.items[0].public_key;
    r=await api('POST',`/api/v8/works/bookings/${cy}/reschedule`,Cy.tok,{starts_at:istSlot(3,16)});
    r=await api('POST',`/api/v8/works/bookings/${cy}/worker-cancel`,Wk2.tok,{reason:'Emergency, sorry'});t('worker cancels the booking',r.status===200,r.text.slice(0,100));
    pr=await pend(b4);t('db: worker cancel ends the pending request immediately',pr&&pr.status==='CANCELLED',pr);
    const Cz=await mk('Customer Five');const b5=await mkBooking(Cz,Wk2,istSlot(2,17));const cz=(await api('GET','/api/v8/works/bookings?tab=active',Cz.tok)).json.items[0].public_key;
    await api('POST',`/api/v8/works/bookings/${cz}/reschedule`,Cz.tok,{starts_at:istSlot(4,16)});
    await pool.query(`ALTER TABLE howdi_v8_works_reschedules DISABLE TRIGGER howdi_v8_works_resched_guard_trg`);await pool.query(`UPDATE howdi_v8_works_reschedules SET created_at=NOW()-interval '${P.expiryH+1} hours' WHERE work_order_id=$1`,[b5]);await pool.query(`ALTER TABLE howdi_v8_works_reschedules ENABLE TRIGGER howdi_v8_works_resched_guard_trg`);
    r=await api('POST',`/api/v8/works/bookings/${cz}/reschedule/accept`,Wk2.tok,{});t('worker cannot accept a request older than the expiry',r.status===409,r.text.slice(0,100));
    pr=await pend(b5);t('db: stale request is expired, time unchanged',pr&&pr.status==='EXPIRED'&&new Date((await pool.query(`SELECT starts_at FROM howdi_v8_works_bookings WHERE work_order_id=$1`,[b5])).rows[0].starts_at).toISOString()===istSlot(2,17));
    // too late
    t('booking time/payment still untouched on cancelled bookings',(await pool.query(`SELECT COUNT(*)::int c FROM howdi_v8_works_bookings WHERE pay_state<>'HELD' AND method='HPAY' AND state<>'CANCELLED'`)).rows[0].c===0);
    // ---- configurable policy: boundaries for whatever values this run was started with
    console.log('policy under test',JSON.stringify(P));
    const Cc=await mk('Customer Cap');const bc=await mkBooking(Cc,Wk,istSlot(5,9));const cdc=(await api('GET','/api/v8/works/bookings?tab=active',Cc.tok)).json.items[0].public_key;
    for(let i=1;i<=P.max;i++){r=await api('POST',`/api/v8/works/bookings/${cdc}/reschedule`,Cc.tok,{starts_at:istSlot(6,9+(i%3))});t(`request ${i} of ${P.max} allowed`,r.status===200,r.text.slice(0,100));r=await api('POST',`/api/v8/works/bookings/${cdc}/reschedule/cancel`,Cc.tok,{});t(`request ${i} withdrawn`,r.status===200);}
    r=await api('POST',`/api/v8/works/bookings/${cdc}/reschedule`,Cc.tok,{starts_at:istSlot(6,12)});t(`request ${P.max+1} refused (limit ${P.max}, withdrawn ones count)`,r.status===409&&r.json.code==='LIMIT',r.text.slice(0,100));
    r=await api('GET',`/api/v8/works/bookings/${cdc}`,Cc.tok);t('can_request false once the limit is used',r.json.booking.reschedule.can_request===false&&!r.json.booking.actions.includes('reschedule'));
    if(P.cutoffH>0){
      const Cb=await mk('Customer Boundary');await mkBooking(Cb,Wk2,new Date(Date.now()+(P.cutoffH-0.25)*3600e3).toISOString());const cb=(await api('GET','/api/v8/works/bookings?tab=active',Cb.tok)).json.items[0].public_key;
      r=await api('POST',`/api/v8/works/bookings/${cb}/reschedule`,Cb.tok,{starts_at:istSlot(8,10)});t(`booking ${P.cutoffH-0.25}h away is refused (cutoff ${P.cutoffH}h)`,r.status===409&&r.json.code==='TOO_LATE',r.text.slice(0,100));
    }
    { const Ca=await mk('Customer Allowed');await mkBooking(Ca,Wk2,new Date(Date.now()+(P.cutoffH+0.5)*3600e3).toISOString());const ca=(await api('GET','/api/v8/works/bookings?tab=active',Ca.tok)).json.items[0].public_key;
      r=await api('POST',`/api/v8/works/bookings/${ca}/reschedule`,Ca.tok,{starts_at:istSlot(8,11)});t(`booking ${P.cutoffH+0.5}h away is allowed (cutoff ${P.cutoffH}h)`,r.status===200,r.text.slice(0,120)); }
    { const Ce=await mk('Customer Expiry');const be=await mkBooking(Ce,Wk,istSlot(9,9));const ce=(await api('GET','/api/v8/works/bookings?tab=active',Ce.tok)).json.items[0].public_key;
      await api('POST',`/api/v8/works/bookings/${ce}/reschedule`,Ce.tok,{starts_at:istSlot(9,12)});
      const back=async(h)=>{await pool.query(`ALTER TABLE howdi_v8_works_reschedules DISABLE TRIGGER howdi_v8_works_resched_guard_trg`);await pool.query(`UPDATE howdi_v8_works_reschedules SET created_at=NOW()-interval '${h} hours' WHERE work_order_id=$1`,[be]);await pool.query(`ALTER TABLE howdi_v8_works_reschedules ENABLE TRIGGER howdi_v8_works_resched_guard_trg`);};
      await back(P.expiryH-0.5);r=await api('GET',`/api/v8/works/bookings/${ce}`,Wk.tok);t(`request ${P.expiryH-0.5}h old is still pending (expiry ${P.expiryH}h)`,r.json.booking.reschedule.pending&&r.json.booking.actions.includes('accept_reschedule'),r.text.slice(0,150));
      await back(P.expiryH+0.5);r=await api('GET',`/api/v8/works/bookings/${ce}`,Wk.tok);t(`request ${P.expiryH+0.5}h old has expired`,!r.json.booking.reschedule.pending&&r.json.booking.reschedule.last.status==='expired',r.text.slice(0,150)); }
    // ---- Works notices list (feeds the app's notification centre; opens the right booking screen)
    { const Cn=await mk('Customer Notice');const bn=await mkBooking(Cn,Wk,istSlot(6,9));const cn=(await api('GET','/api/v8/works/bookings?tab=active',Cn.tok)).json.items[0].public_key;
      let r=await fetch(base+'/api/v8/works/notifications');t('notices: anonymous 401',r.status===401);
      await api('POST',`/api/v8/works/bookings/${cn}/reschedule`,Cn.tok,{starts_at:istSlot(7,9)});
      r=await api('GET','/api/v8/works/notifications',Wk.tok);const n=(r.json.notifications||[]).find((x)=>x.kind==='works_reschedule'&&x.booking===cn);
      t('notices: assigned worker gets the reschedule notice with the booking code and worker side',r.status===200&&n&&n.as==='worker'&&n.unread===true,r.text.slice(0,300));
      t('notices: no numeric ids, user ids or route strings in the payload',!/"id"|user_id|route|\/works\//.test(r.text));
      r=await api('GET','/api/v8/works/notifications',Cn.tok);t('notices: the customer does not get the worker’s notice',!(r.json.notifications||[]).some((x)=>x.kind==='works_reschedule'));
      r=await api('GET','/api/v8/works/notifications',Wk2.tok);t('notices: an unrelated worker sees none of it',!(r.json.notifications||[]).some((x)=>x.booking===cn));
      r=await api('POST','/api/v8/works/notifications/read',Cn.tok,{booking:cn});t('notices: another user cannot mark my notice read',r.status===200&&r.json.marked===0||r.json.marked===1&&false);
      r=await api('GET','/api/v8/works/notifications',Wk.tok);t('notices: still unread after the other user’s attempt',(r.json.notifications||[]).find((x)=>x.kind==='works_reschedule'&&x.booking===cn).unread===true);
      r=await api('POST','/api/v8/works/notifications/read',Wk.tok,{booking:'nonsense'});t('notices: bad booking code 400',r.status===400);
      r=await api('POST','/api/v8/works/notifications/read',Wk.tok,{booking:cn});t('notices: worker marks it read',r.status===200&&r.json.marked>=1);
      r=await api('GET','/api/v8/works/notifications',Wk.tok);t('notices: now read',(r.json.notifications||[]).find((x)=>x.kind==='works_reschedule'&&x.booking===cn).unread===false);
      r=await api('POST','/api/v8/works/notifications/read',Wk.tok,{all:true});t('notices: mark all ok',r.status===200);
      r=await fetch(base+'/api/v8/works/notifications/read',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});t('notices: mark read signed out 401',r.status===401); }
    t('no unhandled errors in the server log',!/TypeError|ReferenceError/.test(log),log.split('\n').filter((l)=>/TypeError|ReferenceError/.test(l)).slice(0,2));
  }catch(e){fail++;console.log('EXC',e);}
  srv.kill();await sleep(500);await pool.end();await admin.query(`DROP DATABASE IF EXISTS "${db}" WITH (FORCE)`);await admin.end();
  console.log(`works-reschedule-pg: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
