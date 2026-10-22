// SR-01A (DEP-012) — client-controlled value creation is closed.
// Real server + real PostgreSQL (run through stage2b-pg/run.cjs). Synthetic accounts only.
// A balance may be created only by a verified server-side event; no browser request may credit a wallet,
// mint reward points or issue a gift card. Own-balance debits and read-only wallet views keep working.
const {mkAccount,api,pool}=require('./lib.cjs');
let pass=0,fail=0;
function ok(c,m){if(c)pass++;else{fail++;console.log('  FAIL',m);}}

const num=(v)=>Number(v||0);
async function walletState(userId){
  const w=(await pool.query('SELECT * FROM user_wallets WHERE user_id=$1',[userId])).rows[0]||{};
  const sum=['balance','available_balance','wallet_balance','credit_balance','cashback_balance','total_cashback'].reduce((a,k)=>a+num(w[k]),0);
  let tx=0;
  try{tx=Number((await pool.query('SELECT count(*)::int n FROM wallet_transactions WHERE user_id=$1 OR wallet_id=$2',[userId,w.id||null])).rows[0].n);}
  catch(_){tx=Number((await pool.query('SELECT count(*)::int n FROM wallet_transactions WHERE wallet_id=$1',[w.id||null])).rows[0].n);}
  return {sum,tx,row:w};
}
async function cols(table){return new Set((await pool.query(`SELECT column_name FROM information_schema.columns WHERE table_name=$1`,[table])).rows.map(r=>r.column_name));}
async function points(userId){
  const r=(await pool.query('SELECT available_points,lifetime_points FROM user_rewards_wallet WHERE user_id=$1',[userId]).catch(()=>({rows:[]}))).rows[0]||{};
  return num(r.available_points)+num(r.lifetime_points);
}
async function giftCards(userId){return Number((await pool.query('SELECT count(*)::int n FROM user_gift_cards WHERE user_id=$1',[userId]).catch(()=>({rows:[{n:0}]}))).rows[0].n);}
const not2xx=(r)=>r.status<200||r.status>=300;

(async()=>{
  const alice=await mkAccount('SrWalletA');
  const bob=await mkAccount('SrWalletB');
  // Make sure both wallets exist through the real read path.
  ok((await api('GET','/api/wallet/me',{token:alice.token})).status===200,'GET /api/wallet/me works for the owner (read-only preserved)');
  ok((await api('GET','/api/wallet/user/me',{token:bob.token})).status===200,'GET /api/wallet/user/me works for the owner (read-only preserved)');
  const a0=await walletState(alice.id), b0=await walletState(bob.id);

  // ---- anonymous
  for(const [path,body] of [['/api/wallet/credit',{amount:500,description:'x'}],['/api/wallet/transactions',{title:'x',amount:500,direction:'CREDIT'}],['/api/rewards/earn',{points:5000,description:'x'}],['/api/gifts/issue',{amount:500}]]){
    const r=await api('POST',path,{body});
    ok(r.status===401,`anonymous POST ${path} is rejected with 401 (got ${r.status})`);
  }

  // ---- /api/wallet/credit: every shape is refused
  const creditShapes=[
    {amount:500,description:'free money'},
    {amount:'500',description:'string amount'},
    {amount:500,description:'cashback',transaction_type:'CASHBACK'},
    {amount:500,description:'refund',transaction_type:'REFUND'},
    {amount:500,description:'adjust',transactionType:'ADJUSTMENT'},
    {amount:500,description:'for bob',user_id:bob.id,userId:bob.id},
    {amount:1e9,description:'huge',reference_type:'ORDER',reference_id:'HOWDI-ORD-1'},
  ];
  for(const body of creditShapes){
    const r=await api('POST','/api/wallet/credit',{token:alice.token,body});
    ok(not2xx(r),`POST /api/wallet/credit ${JSON.stringify(body).slice(0,60)} is refused (got ${r.status})`);
    ok(r.status===403&&r.json&&r.json.code==='CLIENT_CREDIT_DISABLED',`…with 403 CLIENT_CREDIT_DISABLED (got ${r.status} ${r.json&&r.json.code})`);
  }

  // ---- /api/wallet/transactions: credit direction (explicit, lower-case, default, other balance fields) refused
  const txShapes=[
    {title:'t',amount:500,direction:'CREDIT'},
    {title:'t',amount:500,direction:'credit'},
    {title:'t',amount:500},                                   // direction defaults to CREDIT
    {title:'t',amount:500,direction:'CREDIT',transaction_type:'CASHBACK'},
    {title:'t',amount:500,direction:'CREDIT',transactionType:'HOWDI_CREDIT'},
    {title:'t',amount:500,direction:'CREDIT',user_id:bob.id},
  ];
  for(const body of txShapes){
    const r=await api('POST','/api/wallet/transactions',{token:alice.token,body});
    ok(r.status===403&&r.json&&r.json.code==='CLIENT_CREDIT_DISABLED',`POST /api/wallet/transactions ${JSON.stringify(body).slice(0,60)} → 403 CLIENT_CREDIT_DISABLED (got ${r.status} ${r.json&&r.json.code})`);
  }

  // ---- reward points and gift cards cannot be minted
  const p0=await points(alice.id), g0=await giftCards(alice.id);
  for(const body of [{points:5000,description:'mint'},{points:'5000',description:'mint',user_id:bob.id}]){
    const r=await api('POST','/api/rewards/earn',{token:alice.token,body});
    ok(r.status===403&&r.json&&r.json.code==='CLIENT_CREDIT_DISABLED',`POST /api/rewards/earn → 403 (got ${r.status})`);
  }
  for(const body of [{amount:500},{amount:500,user_id:bob.id}]){
    const r=await api('POST','/api/gifts/issue',{token:alice.token,body});
    ok(r.status===403&&r.json&&r.json.code==='CLIENT_CREDIT_DISABLED',`POST /api/gifts/issue → 403 (got ${r.status})`);
  }
  ok(await points(alice.id)===p0,'no reward points were minted');
  ok(await giftCards(alice.id)===g0,'no gift card was issued');
  const v162=await api('POST','/api/shop/v162d/rewards/event',{token:alice.token,body:{userId:alice.id,points:5000}});
  ok(v162.status===403,`legacy alias POST /api/shop/v162d/rewards/event stays refused (got ${v162.status})`);
  const sim=await api('POST','/api/wallet/add-money',{token:alice.token,body:{amount:500}});
  ok(sim.status===403,`POST /api/wallet/add-money (dev simulation) is refused without the simulation flag (got ${sim.status})`);

  // ---- nothing changed for either user
  const a1=await walletState(alice.id), b1=await walletState(bob.id);
  ok(a1.sum===a0.sum,`alice's balances unchanged (${a0.sum} → ${a1.sum})`);
  ok(a1.tx===a0.tx,`no wallet transaction rows were written for alice (${a0.tx} → ${a1.tx})`);
  ok(b1.sum===b0.sum&&b1.tx===b0.tx,"bob's wallet was not touched by alice's requests");

  // ---- legitimate behaviour preserved: own-balance debits are not caught by the credit closure and never raise a balance.
  // (Pre-existing, out of SR-01 scope: on the schema this server bootstraps, /api/wallet/debit and the DEBIT branch of
  // /api/wallet/transactions fail with 500 because wallet_transactions.wallet_id/title are NOT NULL. Recorded, not fixed here.)
  const wc=await cols('user_wallets');
  const setParts=['balance','available_balance','wallet_balance'].filter(c=>wc.has(c)).map(c=>`${c}=100`);
  await pool.query(`UPDATE user_wallets SET ${setParts.join(',')} WHERE user_id=$1`,[alice.id]);
  const s0=(await walletState(alice.id)).sum;
  const d=await api('POST','/api/wallet/debit',{token:alice.token,body:{amount:10,description:'test spend'}});
  ok(d.status!==403,`own-balance debit is not refused by the credit closure (got ${d.status})`);
  const dt=await api('POST','/api/wallet/transactions',{token:alice.token,body:{title:'spend',amount:5,direction:'DEBIT'}});
  ok(dt.status!==403,`DEBIT through /api/wallet/transactions is not refused by the credit closure (got ${dt.status})`);
  ok((await walletState(alice.id)).sum<=s0,'debits never increase a balance');
  const over=await api('POST','/api/wallet/debit',{token:alice.token,body:{amount:100000}});
  ok(not2xx(over),'debit beyond balance is refused');
  ok((await api('GET','/api/wallet/me',{token:alice.token})).status===200,'read-only wallet view still works after debit attempts');

  // ---- duplicate / replayed server-side event cannot credit twice (cashback transfer is idempotent on its source rows)
  const cc=await cols('user_cashback');
  if(cc.size){
    await pool.query(`INSERT INTO user_cashback(user_id,title,amount,status,reference_id) VALUES($1,'SR01 fixture',7,'AVAILABLE','SR01-EVT-1')`,[bob.id]);
    const before=(await walletState(bob.id)).sum;
    const t1=await api('POST','/api/wallet/transfer-cashback',{token:bob.token,body:{}});
    const t2=await api('POST','/api/wallet/transfer-cashback',{token:bob.token,body:{}});
    const after=(await walletState(bob.id)).sum;
    ok(!(t1.status>=200&&t1.status<300&&t2.status>=200&&t2.status<300),`a replayed transfer never succeeds twice (got ${t1.status}, ${t2.status})`);
    ok(after-before<=7&&after-before>=0,`at most one credit of 7 landed (delta ${after-before})`);
    if(t1.status>=500) console.log('  NOTE pre-existing: transfer-cashback answers '+t1.status+' on this schema (out of SR-01 scope)');
    const t3=await api('POST','/api/wallet/transfer-cashback',{token:alice.token,body:{user_id:bob.id}});
    ok(not2xx(t3),'another user cannot transfer bob\'s cashback by naming him');
  } else ok(true,'user_cashback table absent on this schema; transfer path not reachable');

  console.log(`sr01-wallet: ${pass} passed, ${fail} failed`);
  await pool.end();
  process.exit(fail?1:0);
})().catch(async e=>{console.log('CRASH',e&&e.stack||e);try{await pool.end();}catch{};process.exit(1);});
