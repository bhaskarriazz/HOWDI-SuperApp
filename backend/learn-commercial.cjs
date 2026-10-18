'use strict';
// Slice 1: explicit verified imports and unused-component cancellation only.
// No gateway, HPay, collection, credit-spend or refund-dispatch dependency exists.
const crypto = require('node:crypto');
const canonical = x => Array.isArray(x)?x.map(canonical):x && typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hash = x => crypto.createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const err = (code, status=409) => Object.assign(new Error(code), {code,status});
const need = (ok, code, status) => { if (!ok) throw err(code,status); };
const money = x => { need(typeof x==='string' && /^\d{1,15}$/.test(x),'INVALID_MINOR_UNITS',400); return BigInt(x); };
const decimalMinor = x => { const m=String(x).match(/^(\d+)(?:\.(\d{1,2}))?$/); need(m,'INVALID_STORED_AMOUNT');return BigInt(m[1])*100n+BigInt((m[2]||'').padEnd(2,'0')); };
const approvedPolicy=p=>p && typeof p.approved_ref==='string' && p.approved_ref.length>0 && typeof p.tax_policy_ref==='string' && p.tax_policy_ref.length>0
  && p.tax_treatment==='REFUND_ORIGINAL_ALLOCATION' && p.unused_rule==='FULL_UNUSED_VALUE'
  && Object.keys(p).every(k=>['approved_ref','tax_policy_ref','tax_treatment','unused_rule'].includes(k));
function allocate(total, weights) {
  const t=money(String(total)), ws=weights.map(x=>money(String(x))), sum=ws.reduce((a,b)=>a+b,0n);
  need(ws.length>0 && sum>0n,'ALLOCATION_WEIGHTS_REQUIRED',400);
  const out=ws.map(w=>t*w/sum), order=ws.map((w,i)=>({i,r:t*w%sum})).sort((a,b)=>a.r===b.r?a.i-b.i:a.r>b.r?-1:1);
  let rem=t-out.reduce((a,b)=>a+b,0n); for(let i=0;rem>0n;i++,rem--)out[order[i].i]++;
  return out.map(String);
}
async function assertLegacyActivation(db, purchaseId) {
  if(!(await db.query("SELECT to_regclass('learn_lc_legacy_links') AS t")).rows[0].t)return;
  const r=(await db.query(`SELECT count(*)::int total,count(e.id)::int ended FROM learn_lc_legacy_links l
    LEFT JOIN learn_lc_events e ON e.component_id=l.component_id AND e.kind='APPLIED' WHERE l.legacy_purchase_id=$1`,[purchaseId])).rows[0];
  need(!r.total || r.ended<r.total,'COMMERCIAL_ADJUSTMENT_REQUIRED');
}
async function assertLegacyAccess(db,userId,courseId){
  if(!(await db.query("SELECT to_regclass('learn_lc_legacy_links') AS t")).rows[0].t)return;
  const ent=(await db.query('SELECT purchase_id FROM learning_course_entitlements WHERE user_id=$1 AND course_id=$2',[userId,courseId])).rows[0];
  if(ent?.purchase_id)await assertLegacyActivation(db,ent.purchase_id);
}
function createLearnCommercial({pool,readBody,send,resolveUser}) {
  async function actor(c,req) {
    const m=String(req.headers.authorization||'').match(/^Bearer (.+)$/);
    need(m,'SESSION_REQUIRED',401);
    const a=(await c.query(`SELECT s.id session_id,u.id FROM user_sessions s JOIN users u ON u.id=s.user_id
      WHERE s.session_token=$1 AND s.is_active AND s.expires_at>now() AND u.is_active AND u.account_status='ACTIVE'
      FOR SHARE OF u,s`,[m[1]])).rows[0]; need(a,'SESSION_REQUIRED',401); return a;
  }
  async function component(c,ref) {
    // Funding -> component -> legacy purchase -> entitlement is the shared lock
    // order. Imports also take funding first, avoiding import/accept deadlocks.
    const funding=(await c.query('SELECT f.transaction_id FROM learn_lc_funding f JOIN learn_lc_components c ON c.id=f.component_id WHERE c.ref=$1',[ref])).rows[0];
    if(funding)await c.query('SELECT id FROM payment_transactions WHERE id=$1 FOR UPDATE',[funding.transaction_id]);
    const row=(await c.query(`SELECT c.*,b.learner_id,b.adult_evidence,i.purchase_id,p.purchaser_id,p.currency,p.policy,
      l.legacy_purchase_id,f.id funding_id,f.transaction_id,f.payer_id,f.amount funded
      FROM learn_lc_components c JOIN learn_lc_beneficiaries b ON b.id=c.beneficiary_id JOIN learn_lc_items i ON i.id=b.item_id
      JOIN learn_lc_purchases p ON p.id=i.purchase_id LEFT JOIN learn_lc_legacy_links l ON l.component_id=c.id
      LEFT JOIN learn_lc_funding f ON f.component_id=c.id WHERE c.ref=$1 FOR UPDATE OF c`,[ref])).rows[0];
    need(row,'NOT_FOUND',404); return row;
  }
  async function state(c,r) {
    const evidence=(await c.query('SELECT id,source_ref,units,disposition FROM learn_lc_evidence WHERE component_id=$1 ORDER BY source_ref',[r.id])).rows;
    const ended=!!(await c.query("SELECT 1 FROM learn_lc_events WHERE component_id=$1 AND kind='APPLIED'",[r.id])).rowCount;
    return {evidence,ended};
  }
  function policy(r) {
    need(approvedPolicy(r.policy),'POLICY_CONFIGURATION_REQUIRED');
    need(r.adult_evidence,'AUTHORITY_UNRESOLVED');
    need(r.legacy_purchase_id && r.funding_id,'LEGACY_MAPPING_UNRESOLVED');
  }
  async function validate(c,r) {
    policy(r); const s=await state(c,r); need(!s.ended,'COMPONENT_ALREADY_ADJUSTED');
    need(!s.evidence.some(e=>e.disposition==='UNRESOLVED_ACTIVITY'),'DELIVERY_EVIDENCE_UNRESOLVED');
    // No elapsed-time heuristic. Slice 1 supports entirely unused components only.
    need(s.evidence.length===0,'COMPONENT_CONSUMED');
    const legacy=(await c.query('SELECT * FROM learning_course_purchases WHERE id=$1 FOR UPDATE',[r.legacy_purchase_id])).rows[0];
    need(legacy && String(legacy.user_id)===String(r.learner_id) && legacy.course_id===r.course_id && legacy.payment_status==='PAID' && legacy.purchase_status==='ACTIVE','LEGACY_MAPPING_UNRESOLVED');
    const value=BigInt(r.gross)-BigInt(r.discount)+BigInt(r.tax);
    need(value===BigInt(r.funded),'FUNDING_ALLOCATION_MISMATCH');
    return {value,snapshot:hash({component:r.id,policy:r.policy,evidence:s.evidence,value:String(value)})};
  }
  const participant=(a,r)=>[r.purchaser_id,r.payer_id,r.learner_id].map(String).includes(String(a.id));
  async function adjustment(c,ref,a) {
    const x=(await c.query('SELECT * FROM learn_lc_adjustments WHERE ref=$1',[ref])).rows[0]; need(x,'NOT_FOUND',404);
    const r=await component(c,(await c.query('SELECT ref FROM learn_lc_components WHERE id=$1',[x.component_id])).rows[0].ref);
    need(participant(a,r),'NOT_FOUND',404); return {x,r};
  }
  async function project(c,r) {
    // Only exact verified legacy sources are affected. Subscription access stays live.
    const ent=(await c.query('SELECT * FROM learning_course_entitlements WHERE user_id=$1 AND course_id=$2 FOR UPDATE',[r.learner_id,r.course_id])).rows[0];
    const subscription=(await c.query(`SELECT s.id,s.ends_at FROM learning_access_subscriptions s JOIN learning_access_plan_courses pc ON pc.plan_id=s.plan_id
      WHERE s.user_id=$1 AND pc.course_id=$2 AND s.status='ACTIVE' AND s.starts_at<=now() AND (s.ends_at IS NULL OR s.ends_at>now()) ORDER BY s.ends_at DESC NULLS FIRST,s.id LIMIT 1 FOR SHARE OF s,pc`,[r.learner_id,r.course_id])).rows[0];
    const remaining=(await c.query(`SELECT l.legacy_purchase_id FROM learn_lc_components c JOIN learn_lc_beneficiaries b ON b.id=c.beneficiary_id JOIN learn_lc_legacy_links l ON l.component_id=c.id
      WHERE b.learner_id=$1 AND c.course_id=$2 AND NOT EXISTS(SELECT 1 FROM learn_lc_events e WHERE e.component_id=c.id AND e.kind='APPLIED') ORDER BY c.id LIMIT 1`,[r.learner_id,r.course_id])).rows[0];
    if(remaining){
      need(ent && (ent.purchase_id===r.legacy_purchase_id || ent.purchase_id===remaining.legacy_purchase_id || ent.source==='SUBSCRIPTION'),'ACCESS_SOURCE_UNRESOLVED');
      if(ent.purchase_id!==remaining.legacy_purchase_id)await c.query("UPDATE learning_course_entitlements SET purchase_id=$2,source='PURCHASE',entitlement_status='ACTIVE',revoked_at=NULL,updated_at=now() WHERE id=$1",[ent.id,remaining.legacy_purchase_id]);
      return;
    }
    if(subscription){need(ent,'ACCESS_SOURCE_UNRESOLVED');await c.query("UPDATE learning_course_entitlements SET purchase_id=NULL,source='SUBSCRIPTION',learning_subscription_id=$2,ends_at=$3,entitlement_status='ACTIVE',revoked_at=NULL,updated_at=now() WHERE id=$1",[ent.id,subscription.id,subscription.ends_at]);return;}
    need(ent && ent.purchase_id===r.legacy_purchase_id && ['PURCHASE','ADMIN_RECONCILIATION'].includes(ent.source),'ACCESS_SOURCE_UNRESOLVED');
    await c.query("UPDATE learning_course_entitlements SET entitlement_status='REVOKED',revoked_at=now(),updated_at=now() WHERE id=$1",[ent.id]);
    await c.query(`INSERT INTO learning_course_entitlement_events(purchase_id,entitlement_id,user_id,course_id,event_type,actor,note)
      VALUES($1,$2,$3,$4,'COMMERCIAL_COMPONENT_CANCELLED','LEARN_COMMERCIAL','Verified unused component cancellation')`,[r.legacy_purchase_id,ent.id,r.learner_id,r.course_id]);
  }
  // Trusted operator-only import. No customer can assert payer/adult/policy authority.
  async function importPurchase(c,b,adminId) {
    need(approvedPolicy(b.policy),'POLICY_CONFIGURATION_REQUIRED');
    need(b.currency==='INR' && Array.isArray(b.items) && b.items.length>0,'INVALID_IMPORT',400);
    need(b.purchaser_adult_evidence,'AUTHORITY_UNRESOLVED');
    const purchaser=(await c.query("SELECT id FROM users WHERE id=$1 AND is_active AND account_status='ACTIVE'",[b.purchaser_id])).rows[0];need(purchaser,'AUTHORITY_UNRESOLVED');
    const prepared=[],legacyIds=new Set();let total=0n;
    // Lock all funding records in the same order across imports and acceptances.
    const txIds=[...new Set(b.items.flatMap(i=>i.beneficiaries||[]).map(x=>String(x.transaction_id)))].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1);
    for(const id of txIds)await c.query('SELECT id FROM payment_transactions WHERE id=$1 FOR UPDATE',[id]);
    for(const item of b.items){
      const g=money(item.gross),d=money(item.discount),t=money(item.tax);need(d<=g,'INVALID_ALLOCATION',400);
      need(Array.isArray(item.beneficiaries)&&item.beneficiaries.length>0,'INVALID_ALLOCATION',400);
      const gs=allocate(String(g),item.beneficiaries.map(x=>x.weight)),ds=allocate(String(d),item.beneficiaries.map(x=>x.weight)),ts=allocate(String(t),item.beneficiaries.map(x=>x.weight));
      const ben=[];
      for(let n=0;n<item.beneficiaries.length;n++){
        const x=item.beneficiaries[n];need(x.adult_evidence && x.payer_adult_evidence && x.mapping_evidence && x.delivery_baseline_ref && x.guardian_required===false,'AUTHORITY_UNRESOLVED');
        need(Array.isArray(x.components)&&x.components.length>0,'INVALID_ALLOCATION',400);
        const legacy=(await c.query('SELECT * FROM learning_course_purchases WHERE id=$1 FOR UPDATE',[x.legacy_purchase_id])).rows[0];
        need(legacy && String(legacy.user_id)===String(x.learner_id) && String(legacy.payment_transaction_id)===String(x.transaction_id) && legacy.payment_status==='PAID' && legacy.purchase_status==='ACTIVE','LEGACY_MAPPING_UNRESOLVED');
        need(!legacyIds.has(legacy.id),'LEGACY_ALREADY_MAPPED');legacyIds.add(legacy.id);
        need(!(await c.query('SELECT 1 FROM learn_lc_legacy_links WHERE legacy_purchase_id=$1',[legacy.id])).rowCount,'LEGACY_ALREADY_MAPPED');
        const tx=(await c.query('SELECT * FROM payment_transactions WHERE id=$1',[x.transaction_id])).rows[0];
        need(tx && tx.status==='PAID' && tx.currency==='INR' && tx.customer_user_id && String(tx.customer_user_id)===String(x.payer_id),'FUNDING_UNVERIFIED');
        const val=BigInt(gs[n])-BigInt(ds[n])+BigInt(ts[n]);
        need(val===decimalMinor(legacy.payable_amount),'LEGACY_AMOUNT_MISMATCH');
        const already=BigInt((await c.query('SELECT COALESCE(sum(amount),0)::text n FROM learn_lc_funding WHERE transaction_id=$1',[tx.id])).rows[0].n);
        need(already+val<=decimalMinor(tx.amount),'FUNDING_CAP_EXCEEDED');
        const cs=x.components, cg=allocate(gs[n],cs.map(y=>y.weight)),cd=allocate(ds[n],cs.map(y=>y.weight)),ct=allocate(ts[n],cs.map(y=>y.weight));
        for(let j=0;j<cs.length;j++){need(cs[j].period && money(cs[j].units)>0n,'COMPONENT_INVALID',400);need(BigInt(cd[j])<=BigInt(cg[j]),'INVALID_ALLOCATION',400);}
        ben.push({x,legacy,gs:gs[n],ds:ds[n],ts:ts[n],cg,cd,ct});
      }
      prepared.push({item,ben});total+=g-d+t;
    }
    const p=(await c.query('INSERT INTO learn_lc_purchases(purchaser_id,currency,total,policy,operator_ref,purchaser_adult_evidence) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[b.purchaser_id,b.currency,String(total),b.policy,String(adminId),b.purchaser_adult_evidence])).rows[0];
    const refs=[];
    for(let i=0;i<prepared.length;i++){
      const {item,ben}=prepared[i];const it=(await c.query('INSERT INTO learn_lc_items(purchase_id,ordinal,gross,discount,tax) VALUES($1,$2,$3,$4,$5) RETURNING id',[p.id,i,item.gross,item.discount,item.tax])).rows[0];
      for(let n=0;n<ben.length;n++){
        const {x,legacy,cg,cd,ct}=ben[n];const ba=(await c.query('INSERT INTO learn_lc_beneficiaries(item_id,learner_id,adult_evidence,ordinal) VALUES($1,$2,$3,$4) RETURNING id',[it.id,x.learner_id,x.adult_evidence,n])).rows[0];
        for(let j=0;j<x.components.length;j++){
          const cc=x.components[j];const comp=(await c.query('INSERT INTO learn_lc_components(beneficiary_id,course_id,period,ordinal,units,gross,discount,tax) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[ba.id,legacy.course_id,cc.period,j,cc.units,cg[j],cd[j],ct[j]])).rows[0];
          await c.query('INSERT INTO learn_lc_episodes(component_id) VALUES($1)',[comp.id]);
          await c.query('INSERT INTO learn_lc_legacy_links(component_id,legacy_purchase_id,mapping_evidence) VALUES($1,$2,$3)',[comp.id,legacy.id,JSON.stringify({mapping:x.mapping_evidence,deliveryBaseline:x.delivery_baseline_ref})]);
          await c.query('INSERT INTO learn_lc_funding(component_id,transaction_id,payer_id,payer_adult_evidence,amount) VALUES($1,$2,$3,$4,$5)',[comp.id,x.transaction_id,x.payer_id,x.payer_adult_evidence,String(BigInt(cg[j])-BigInt(cd[j])+BigInt(ct[j]))]);
          // Existing delivery must be explicitly reconciled by the operator. It is never inferred from time.
          if(cc.delivered_units && money(cc.delivered_units)>0n){need(money(cc.delivered_units)<=money(cc.units),'DELIVERY_EXCEEDS_COMPONENT');await c.query('INSERT INTO learn_lc_evidence(component_id,source_ref,units,admin_ref) VALUES($1,$2,$3,$4)',[comp.id,`${x.delivery_baseline_ref}:${j}`,cc.delivered_units,String(adminId)]);}
          refs.push(comp.ref);
        }
      }
    }
    // Recheck aggregate caps after all rows: several beneficiaries may share funding.
    for(const id of txIds){const r=(await c.query(`SELECT (SELECT COALESCE(sum(amount),0) FROM learn_lc_funding WHERE transaction_id=t.id)::text allocated,amount FROM payment_transactions t WHERE id=$1`,[id])).rows[0];need(BigInt(r.allocated)<=decimalMinor(r.amount),'FUNDING_CAP_EXCEEDED');}
    return {purchase:p.ref,components:refs,total:String(total)};
  }
  async function handle(req,res,url){
    const adminPath='/api/admin/learning/commercial/import',deliveryPath='/api/admin/learning/commercial/delivery';
    const isAdmin=[adminPath,deliveryPath].includes(url.pathname);
    const root='/api/learning/commercial'; if(!isAdmin && !url.pathname.startsWith(root+'/'))return false;
    const c=await pool.connect();let inTx=false;
    try{
      await c.query('BEGIN');inTx=true;
      let a;if(isAdmin){need(req.adminSession,'ADMIN_SESSION_REQUIRED',401);a={id:null};}else a=await actor(c,req);
      let b=req.method==='POST'?await readBody(req):{};
      need(b && typeof b==='object' && !Array.isArray(b),'INVALID_INPUT',400);
      if(!isAdmin)need(![...Object.keys(b),...url.searchParams.keys()].some(k=>/^(user_?id|actor_?id|learner_?id|payer_?id|owner_?id|role)$/i.test(k)),'CLIENT_IDENTITY_SELECTOR_DENIED',403);
      // Admin import idempotency uses the verified purchaser FK, with the actual
      // independent Admin-session authority included in the operation namespace.
      if(isAdmin)a.id=url.pathname===adminPath?b.purchaser_id:null;
      let fp,key,op=url.pathname;
      if(isAdmin)op+=`:admin:${req.adminSession.username}`;
      if(url.pathname===deliveryPath){const owner=(await c.query(`SELECT p.purchaser_id FROM learn_lc_components c JOIN learn_lc_beneficiaries b ON b.id=c.beneficiary_id JOIN learn_lc_items i ON i.id=b.item_id JOIN learn_lc_purchases p ON p.id=i.purchase_id WHERE c.ref=$1`,[b.component])).rows[0];need(owner,'NOT_FOUND',404);a.id=owner.purchaser_id;}
      if(req.method==='POST'){
        key=String(req.headers['idempotency-key']||'');need(/^[\w-]{16,128}$/.test(key),'IDEMPOTENCY_KEY_REQUIRED',400);
        if(a.id){fp=hash(b);await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`${a.id}:${op}:${key}`]);
          const old=(await c.query('SELECT * FROM learn_lc_idempotency WHERE actor_id=$1 AND operation=$2 AND key=$3',[a.id,op,key])).rows[0];
          if(old){need(old.fingerprint===fp,'IDEMPOTENCY_KEY_REUSED');await c.query('COMMIT');inTx=false;send(res,old.status,old.response);return true;}}
      }
      let result,status=200;
      if(url.pathname===adminPath && req.method==='POST'){result=await importPurchase(c,b,req.adminSession.id);status=201;}
      else if(url.pathname===deliveryPath && req.method==='POST'){
        const r=await component(c,b.component),s=await state(c,r);need(!s.ended,'COMPONENT_ALREADY_ADJUSTED');
        need(typeof b.source_ref==='string' && b.source_ref.length>0,'DELIVERY_EVIDENCE_UNRESOLVED',400);const units=money(b.units);
        need(units>0n && units+s.evidence.reduce((n,x)=>n+BigInt(x.units),0n)<=BigInt(r.units),'DELIVERY_EXCEEDS_COMPONENT');
        await c.query('INSERT INTO learn_lc_evidence(component_id,source_ref,units,admin_ref) VALUES($1,$2,$3,$4)',[r.id,b.source_ref,String(units),String(req.adminSession.id)]);
        result={recorded:true};status=201;
      }
      else if(req.method==='GET' && url.pathname.startsWith(root+'/purchases/')){
        const p=(await c.query('SELECT * FROM learn_lc_purchases WHERE ref=$1',[url.pathname.slice((root+'/purchases/').length)])).rows[0];need(p,'NOT_FOUND',404);
        // Commercial purchase view is purchaser-only; no academic progress is exposed.
        need(String(p.purchaser_id)===String(a.id),'NOT_FOUND',404);
        const rows=(await c.query(`SELECT c.ref,c.period,c.gross,c.discount,c.tax,EXISTS(SELECT 1 FROM learn_lc_events e WHERE e.component_id=c.id AND e.kind='APPLIED') ended
          FROM learn_lc_components c JOIN learn_lc_beneficiaries b ON b.id=c.beneficiary_id JOIN learn_lc_items i ON i.id=b.item_id WHERE i.purchase_id=$1 ORDER BY i.ordinal,b.ordinal,c.ordinal`,[p.id])).rows;
        result={purchase:p.ref,currency:p.currency,total:p.total,components:rows};
      } else if(req.method==='POST' && url.pathname===root+'/adjustments'){
        need(b.operation==='CANCEL_UNUSED','OPERATION_DISABLED',403);const r=await component(c,b.component);need(String(r.purchaser_id)===String(a.id),'NOT_FOUND',404);await validate(c,r);
        const x=(await c.query("INSERT INTO learn_lc_adjustments(purchase_id,requester_id,component_id,operation) VALUES($1,$2,$3,'CANCEL_UNUSED') RETURNING ref",[r.purchase_id,a.id,r.id])).rows[0];result={adjustment:x.ref};status=201;
      } else {
        const m=url.pathname.match(/^\/api\/learning\/commercial\/adjustments\/(LCA-[0-9a-f]+)(?:\/(quotes|consents|accept|withdraw))?$/);need(m,'NOT_FOUND',404);
        const {x,r}=await adjustment(c,m[1],a);const terminal=(await c.query('SELECT kind FROM learn_lc_events WHERE adjustment_id=$1',[x.id])).rows[0];
        if(req.method==='GET'&&!m[2])result={adjustment:x.ref,state:terminal?.kind||'REQUESTED',external_execution:false};
        else {
          need(req.method==='POST','NOT_FOUND',404);need(!terminal,'ADJUSTMENT_TERMINAL');
          if(m[2]==='withdraw'){need(String(x.requester_id)===String(a.id),'NOT_FOUND',404);await c.query("INSERT INTO learn_lc_events(adjustment_id,component_id,actor_id,kind) VALUES($1,$2,$3,'WITHDRAWN')",[x.id,r.id,a.id]);result={adjustment:x.ref,state:'WITHDRAWN'};}
          else if(m[2]==='quotes'){
            need(String(x.requester_id)===String(a.id),'NOT_FOUND',404);const v=await validate(c,r);
            const q=(await c.query(`INSERT INTO learn_lc_quotes(adjustment_id,amount,fingerprint,expires_at,valuation) VALUES($1,$2,$3,now()+interval '15 minutes',$4) RETURNING ref,expires_at`,[x.id,String(v.value),v.snapshot,{policy:r.policy,kind:'FULL_UNUSED_COMPONENT',gross:r.gross,discount:r.discount,tax:r.tax,rounding:'LARGEST_REMAINDER_STABLE_ORDINAL'}])).rows[0];result={quote:q.ref,amount:String(v.value),expires_at:q.expires_at,settlement:'REFUND_OBLIGATION_ONLY'};status=201;
          } else {
            const q=(await c.query('SELECT * FROM learn_lc_quotes WHERE ref=$1 AND adjustment_id=$2 AND expires_at>now()',[b.quote,x.id])).rows[0];need(q,'QUOTE_EXPIRED_OR_UNKNOWN');const v=await validate(c,r);need(q.fingerprint===v.snapshot,'VALUATION_STALE');
            if(m[2]==='consents'){
              await c.query('INSERT INTO learn_lc_consents(quote_id,actor_id,session_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[q.id,a.id,a.session_id]);result={consented:true,quote:q.ref};
            }else if(m[2]==='accept'){
              need(String(x.requester_id)===String(a.id),'NOT_FOUND',404);
              const required=[...new Set([r.purchaser_id,r.payer_id,r.learner_id].map(String))].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1);
              for(const id of required){
                const consent=(await c.query(`SELECT 1 FROM learn_lc_consents z JOIN users u ON u.id=z.actor_id JOIN user_sessions s ON s.id=z.session_id
                  WHERE z.quote_id=$1 AND z.actor_id=$2 AND u.is_active AND u.account_status='ACTIVE' AND s.user_id=u.id AND s.is_active AND s.expires_at>now() FOR SHARE OF u,s`,[q.id,id])).rows[0];need(consent,'CONSENT_REQUIRED');
              }
              const tx=(await c.query('SELECT * FROM payment_transactions WHERE id=$1 FOR UPDATE',[r.transaction_id])).rows[0];need(tx && tx.status==='PAID','FUNDING_UNVERIFIED');
              const used=BigInt((await c.query('SELECT COALESCE(sum(amount),0)::text n FROM learn_lc_ledger WHERE funding_id=$1',[r.funding_id])).rows[0].n);
              const reserved=BigInt((await c.query(`SELECT COALESCE(sum(amount),0)::text n FROM learn_lc_ledger WHERE funding_id IN(SELECT id FROM learn_lc_funding WHERE transaction_id=$1)`,[tx.id])).rows[0].n);
              const refunds=(await c.query("SELECT COALESCE(sum(amount),0)::text n FROM payment_refunds WHERE transaction_id=$1 AND status IN('REQUESTED','APPROVED','PROCESSED')",[tx.id])).rows[0].n;
              need(used+v.value<=BigInt(r.funded) && reserved+v.value+decimalMinor(refunds)<=decimalMinor(tx.amount),'REFUND_CAP_EXCEEDED');
              await c.query("INSERT INTO learn_lc_events(adjustment_id,quote_id,component_id,actor_id,kind) VALUES($1,$2,$3,$4,'APPLIED')",[x.id,q.id,r.id,a.id]);
              await c.query("INSERT INTO learn_lc_ledger(adjustment_id,funding_id,amount,kind) VALUES($1,$2,$3,'REFUND_OBLIGATION')",[x.id,r.funding_id,String(v.value)]);
              await project(c,r);result={adjustment:x.ref,state:'APPLIED',amount:String(v.value),settlement:'REFUND_OBLIGATION_RECORDED',external_execution:false};
            }else throw err('NOT_FOUND',404);
          }
        }
      }
      const response={ok:true,...result};if(req.method==='POST'&&a.id)await c.query('INSERT INTO learn_lc_idempotency(actor_id,operation,key,fingerprint,response,status) VALUES($1,$2,$3,$4,$5,$6)',[a.id,op,key,fp,response,status]);
      await c.query('COMMIT');inTx=false;send(res,status,response);
    }catch(e){if(inTx)await c.query('ROLLBACK');if(!e.status && ['23514','23505','23503','23502'].includes(e.code)){e.status=409;e.code='COMMERCIAL_CONSTRAINT_CONFLICT';}if(!e.status && ['22P02','22003'].includes(e.code)){e.status=400;e.code='INVALID_INPUT';}if(!e.status && ['40001','40P01'].includes(e.code)){e.status=409;e.code='RETRY_REQUIRED';}if(!e.status)console.error('LEARN_COMMERCIAL_INTERNAL',e.code||'ERROR',String(e.stack||'').split('\n').slice(1,3).join('\n'));send(res,e.status||503,{ok:false,code:e.status?e.code:'COMMERCIAL_UNAVAILABLE'});}
    finally{c.release();}return true;
  }
  // Existing enrollment rows are historical and deliberately remain present.
  // Fence only explicitly mapped course access; unmapped courses retain their
  // original handlers. A mapped legacy write holds the same funding/component
  // locks until its result is known, so cancellation cannot race past it.
  async function guard(req,res,url){
    let course=url.pathname.match(/^\/api\/learning\/course\/([0-9a-f-]{36})\/(?:player|journey|progress|lesson\/[^/]+\/(?:open|complete))\/?$/i)?.[1];
    if(!course && /^\/api\/learning\/practice-proof(?:\/\d+)?\/?$/.test(url.pathname))course=url.searchParams.get('course_id');
    const v8=url.pathname.match(/^\/api\/v8\/learn\/lessons\/(LSN-[0-9A-F]{12})\/complete$/);
    if(v8 && (await pool.query("SELECT to_regclass('learn_lc_legacy_links') AS t")).rows[0].t)course=(await pool.query(`SELECT m.course_id FROM howdi_v8_refs2 r JOIN learning_course_lessons l ON l.id=r.entity_key::uuid JOIN learning_course_modules m ON m.id=l.module_id WHERE r.public_code=$1 AND r.entity_type='LLSN'`,[v8[1]])).rows[0]?.course_id;
    if(!course || !/^[0-9a-f-]{36}$/i.test(course))return false;
    if(!(await pool.query("SELECT to_regclass('learn_lc_legacy_links') AS t")).rows[0].t)return false;
    const u=await resolveUser(req);if(!u)return false;
    const rows=(await pool.query(`SELECT c.id,f.transaction_id FROM learn_lc_components c JOIN learn_lc_beneficiaries b ON b.id=c.beneficiary_id
      JOIN learn_lc_funding f ON f.component_id=c.id WHERE b.learner_id=$1 AND c.course_id=$2 ORDER BY c.id`,[u.id,course])).rows;if(!rows.length)return false;
    const c=await pool.connect();
    try{
      await c.query('BEGIN');
      for(const tx of [...new Set(rows.map(r=>r.transaction_id))].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1))await c.query('SELECT id FROM payment_transactions WHERE id=$1 FOR UPDATE',[tx]);
      await c.query('SELECT id FROM learn_lc_components WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',[rows.map(r=>r.id)]);
      const live=(await c.query(`SELECT c.id FROM learn_lc_components c WHERE c.id=ANY($1::uuid[]) AND NOT EXISTS(SELECT 1 FROM learn_lc_events e WHERE e.component_id=c.id AND e.kind='APPLIED')`,[rows.map(r=>r.id)])).rows;
      const subscription=!!(await c.query(`SELECT 1 FROM learning_access_subscriptions s JOIN learning_access_plan_courses pc ON pc.plan_id=s.plan_id
        WHERE s.user_id=$1 AND pc.course_id=$2 AND s.status='ACTIVE' AND s.starts_at<=now() AND (s.ends_at IS NULL OR s.ends_at>now())`,[u.id,course])).rowCount;
      if(!live.length&&!subscription){await c.query('ROLLBACK');send(res,403,{status:'error',code:'COMMERCIAL_ACCESS_ENDED',message:'This purchase no longer grants course access.'});return true;}
      // Persist an uncertainty marker BEFORE a legacy write. It is not billed
      // consumption. Even a crash between its separate legacy writes must fail
      // closed for unused valuation until the delivery mapping is reviewed.
      if(req.method!=='GET')for(const r of live)await c.query(`INSERT INTO learn_lc_evidence(component_id,source_ref,units,admin_ref,disposition)
        VALUES($1,$2,1,$3,'UNRESOLVED_ACTIVITY') ON CONFLICT(source_ref) DO NOTHING`,[r.id,`legacy-write-attempt:${r.id}`,`RUNTIME_USER:${u.id}`]);
      await c.query('COMMIT');return false;
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }
  // Trusted in-process adapter for an already consented assisted/self-service
  // quote. It deliberately accepts the caller's transaction client so quote,
  // Learn allocation and immutable sales attribution commit or roll back as one.
  async function importAcceptedSale(client,payload,operatorRef){return importPurchase(client,payload,operatorRef);}
  return {handle,guard,importAcceptedSale};
}
module.exports={createLearnCommercial,allocate,assertLegacyActivation,assertLegacyAccess};
