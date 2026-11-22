'use strict';
// Focused PostgreSQL regression; caller supplies an authorized isolated client.
// No listener, credentials, account IDs or private row contents are printed.
const {createQ004PrivateContracts,CANONICAL_PLANS}=require('../q004-private-contracts.cjs');
module.exports=async function verifyPrivateContracts(db){
 const checks=[];const check=(name,pass)=>{checks.push({name,pass:!!pass});if(!pass)throw Error('Q004_PRIVATE_CONTRACT_ASSERTION_FAILED');};
 await db.query('BEGIN');
 try{
  await db.query('SET LOCAL ROLE howdi_b0_dba');
  const [a,b]=(await db.query(`INSERT INTO users(full_name,password_enabled,is_active,account_status) VALUES('Q004 contract A',FALSE,TRUE,'ACTIVE'),('Q004 contract B',FALSE,TRUE,'ACTIVE') RETURNING id`)).rows.map(r=>r.id);
  const category=(await db.query('SELECT id FROM support_ticket_categories WHERE is_active ORDER BY sort_order,id LIMIT 1')).rows[0].id;
  const nid=(await db.query(`INSERT INTO user_notifications(user_id,notification_type,title,message) VALUES($1,'TEST','Synthetic','Synthetic') RETURNING id`,[b])).rows[0].id;
  await db.query(`INSERT INTO subscription_billing_history(user_id,plan_code,action,amount) VALUES($1,'HOWDI_MEMBER','IMPORTED_TEST',0)`,[b]);
  await db.query('SET LOCAL ROLE howdi_b0_runtime');
  const query=async(sql,args)=>{const cmd=sql.trim().toUpperCase();if(cmd==='BEGIN')return db.query('SAVEPOINT private_contract');if(cmd==='COMMIT')return db.query('RELEASE SAVEPOINT private_contract');if(cmd==='ROLLBACK'){await db.query('ROLLBACK TO SAVEPOINT private_contract');return db.query('RELEASE SAVEPOINT private_contract');}return db.query(sql,args);};
  const pool={query,connect:async()=>({query,release(){}})},sendJSON=(res,status,body)=>{res.status=status;res.body=body;};
  const router=createQ004PrivateContracts({pool,getBody:async r=>r.body,requireSelf:async(r,res)=>{if(!r.sessionUser){sendJSON(res,401,{code:'SIGN_IN_REQUIRED'});return null;}return r.sessionUser;},sendJSON});
  const call=async(uid,method,p,body={})=>{const res={setHeader(){}};if(!await router.handle({method,sessionUser:uid,body},res,new URL(p,'http://127.0.0.1')))throw Error('Q004_PRIVATE_ROUTE_NOT_REGISTERED');return res;};
  let r=await call(a,'POST','/api/messages',{title:'Synthetic title',message:'Synthetic message',recipient:'@fixture',user_id:b});
  check('message_subject_and_title_normalized',r.status===201&&r.body.item.subject==='Synthetic title'&&r.body.item.title==='Synthetic title');check('message_account_id_not_returned',!('user_id'in r.body.item));const mid=r.body.item.id;
  r=await call(b,'GET','/api/messages/me');check('message_account_B_cannot_read_A',r.status===200&&r.body.messages.length===0);
  r=await call(b,'POST','/api/messages/'+mid+'/read');check('message_account_B_cannot_mark_A_read',r.status===404);
  r=await call(a,'POST','/api/support/tickets',{category_id:category,subject:'Synthetic help',message:'Synthetic description',user_id:b});
  check('ticket_aliases_consistent',r.status===201&&r.body.ticket.ticket_number===r.body.ticket.ticket_code&&r.body.ticket.message===r.body.ticket.description);check('ticket_public_code_random_not_account_based',/^HD-[A-F0-9]{16}$/.test(r.body.ticket.ticket_code));const tid=r.body.ticket.id;
  r=await call(b,'GET','/api/support/tickets/'+tid+'/detail');check('ticket_foreign_detail_denied',r.status===404);
  r=await call(b,'POST','/api/support/tickets/'+tid+'/messages',{message:'Synthetic reply',user_id:a});check('ticket_foreign_reply_denied',r.status===404);
  r=await call(a,'GET','/api/support/tickets/'+tid+'/detail');check('ticket_owner_reads_initial_message',r.status===200&&r.body.messages.length===1);
  r=await call(b,'POST','/api/support/tickets/'+tid+'/close');check('ticket_foreign_close_denied',r.status===404);
  r=await call(a,'POST','/api/support/tickets/'+tid+'/close');check('ticket_owner_close_preserved',r.status===200&&r.body.ticket.status==='CLOSED');
  r=await call(a,'POST','/api/support/tickets/'+tid+'/messages',{message:'Closed fixture reply'});check('closed_ticket_reply_stays_denied',r.status===400&&r.body.code==='TICKET_CLOSED');
  r=await call(a,'POST','/api/notifications/'+nid+'/read');check('notification_foreign_UUID_denied',r.status===404);
  r=await call(b,'POST','/api/notifications/'+nid+'/read');check('notification_owner_UUID_supported',r.status===200);
  r=await call(null,'GET','/api/communications/user/me');check('private_routes_require_session',r.status===401);
  r=await call(a,'GET','/api/memberships/user/me');check('membership_read_creates_no_entitlement',r.status===200&&r.body.membership===null&&r.body.organisation_access===false);
  check('billing_history_other_account_not_returned',r.body.history.length===0);
  r=await call(b,'GET','/api/subscription/user/me');check('own_historical_billing_read_without_internal_identifiers',r.status===200&&r.body.history.length===1&&r.body.history[0].action==='IMPORTED_TEST'&&!('user_id'in r.body.history[0])&&!('id'in r.body.history[0])&&(!r.body.subscription||!('id'in r.body.subscription)));
  r=await call(a,'GET','/api/memberships/plans');check('canonical_catalog_only',r.status===200&&r.body.plans.length===3&&r.body.plans.every(p=>CANONICAL_PLANS.includes(p.plan_code)));
  r=await call(a,'PUT','/api/subscription/user/me',{plan_code:'HOWDI_PREMIUM',role:'owner'});check('canonical_purchase_and_forged_org_privileges_disabled',r.status===503&&r.body.code==='MONEY_DISABLED');
  r=await call(a,'PUT','/api/subscription/user/me',{plan_code:'pro'});check('legacy_identifier_is_not_mapped_and_mutation_stays_disabled',r.status===503&&r.body.code==='MONEY_DISABLED');
  check('subscription_mutation_privilege_absent',!(await db.query(`SELECT has_table_privilege(current_user,'user_subscriptions','UPDATE') AS ok`)).rows[0].ok);
  check('historical_alternate_catalog_not_runtime_visible',!(await db.query(`SELECT has_table_privilege(current_user,'subscription_plans','SELECT') AS ok`)).rows[0].ok);
  check('billing_insert_privilege_absent',!(await db.query(`SELECT has_table_privilege(current_user,'subscription_billing_history','INSERT') AS ok`)).rows[0].ok);
  return checks;
 }finally{await db.query('ROLLBACK');}
};
