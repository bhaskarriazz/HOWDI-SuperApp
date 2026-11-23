'use strict';
// Internal synthetic workflow only. No GPS, external provider, phone, payment or emergency dispatch.
const crypto = require('node:crypto');
const CATEGORIES = Object.freeze(['ride','parcel','goods','crops','machinery']);
const SAFE = Object.freeze({preview:true,synthetic_preview:true,live_dispatch:false,financial_operations:false});
const err = (status,code,message) => Object.assign(new Error(message),{status,code});
const need = (yes,status,code,message) => {if(!yes)throw err(status,code,message);};
const text = (v,max=300) => typeof v==='string'?v.trim().slice(0,max):'';
const id = prefix => `${prefix}-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
function validateQuote(body, now=Date.now()) {
  need(body.synthetic_preview===true,400,'SYNTHETIC_ONLY','Confirm that this request contains synthetic preview data only.');
  const category=text(body.category,30);
  need(category!=='medical',409,'MEDICAL_UNAVAILABLE','Medical transfer is unavailable. No dispatch was created. For emergencies call 108.');
  need(CATEGORIES.includes(category),400,'CATEGORY_INVALID','Choose a supported preview transport category.');
  const pickup=text(body.pickup||body.from||body.from_village),destination=text(body.destination||body.to||body.to_mandi);
  need(pickup.length>=4&&destination.length>=4&&pickup!==destination,400,'ADDRESS_REQUIRED','Enter distinct synthetic pickup and destination points.');
  const mode=body.mode||(body.scheduled_at?'scheduled':'instant');
  need(['instant','scheduled'].includes(mode),400,'MODE_INVALID','Choose instant or scheduled preview.');
  const at=body.scheduled_at?Date.parse(body.scheduled_at):null;
  need(mode!=='scheduled'||Number.isFinite(at)&&at>=now+30*60000&&at<=now+7*86400000,400,'SCHEDULE_INVALID','Schedule between 30 minutes and 7 days ahead.');
  need(!body.payment||['cash','hpay_test'].includes(body.payment),400,'PAYMENT_DISABLED','Live payment methods are unavailable.');
  const out={category,pickup,destination,mode,scheduled_at:mode==='scheduled'?new Date(at).toISOString():null,...SAFE};
  if(category==='ride') {
    out.vehicle_class=text(body.vehicle_class||'Auto',30);
    need(out.vehicle_class!=='Women Special',409,'WOMEN_SPECIAL_UNAVAILABLE','Women Special matching is unavailable until a verified female-driver-only matcher is active. No fallback or request was created.');
    need(['Auto','Cab','Bike'].includes(out.vehicle_class),400,'VEHICLE_INVALID','Choose a supported ride preview class.');
  }
  if(category==='parcel') {out.package_kind=text(body.package_kind||body.packageKind||'parcel',20);need(['docs','documents','food','parcel'].includes(out.package_kind),400,'PACKAGE_INVALID','Choose documents, food or parcel.');out.weight_kg=Number(body.weight_kg??1);need(Number.isFinite(out.weight_kg)&&out.weight_kg>0&&out.weight_kg<=10,400,'WEIGHT_INVALID','Parcel preview supports up to 10 kg.');}
  if(category==='goods') {out.vehicle_type=text(body.vehicle_type||body.vehicle_class||'mini',40);need(['mini','pickup','canter','Mini Truck','Pickup Van','Canter'].includes(out.vehicle_type),400,'VEHICLE_INVALID','Choose mini truck, pickup or canter.');out.helper_count=Number(body.helper_count??0);need([0,1,2].includes(out.helper_count),400,'HELPERS_INVALID','Choose zero, one or two helpers.');}
  if(category==='crops') {out.crop=text(body.crop||'Synthetic produce',80);out.quantity=Number(body.quantity??1);out.unit=text(body.unit||'quintal',20).toLowerCase();need(Number.isFinite(out.quantity)&&out.quantity>0&&out.quantity<=10000&&['quintal','quintals','bags','tonnes','tonne','kg'].includes(out.unit),400,'QUANTITY_INVALID','Enter a positive produce quantity and supported unit.');need(!body.cold_chain,409,'COLD_CHAIN_UNAVAILABLE','Cold-chain transport is not available.');}
  if(category==='machinery') {out.machine_kind=text(body.machine_kind||'Tractor',80);out.weight_kg=Number(body.weight_kg??1000);need(out.machine_kind.length>=2&&Number.isFinite(out.weight_kg)&&out.weight_kg>0&&out.weight_kg<=30000,400,'MACHINERY_INVALID','Enter a machine kind and weight up to 30,000 kg.');out.loading_method=text(body.loading_method||'owner',20);need(['owner','driver','ramp'].includes(out.loading_method),400,'LOADING_INVALID','Choose a supported loading method.');}
  const base={ride:4500,parcel:6500,goods:25000,crops:30000,machinery:70000}[category];
  out.estimate={amount:base,currency:'INR',unit:'paise',basis:'Synthetic fixed preview estimate; no charge or settlement'};
  return out;
}
function mayTransition(state,action,isCustomer,isProvider) {
  return action==='accept'?state==='requested'&&isProvider&&!isCustomer:
    action==='start'?state==='assigned'&&isProvider:
    action==='complete'?state==='in_transit'&&isProvider:
    action==='cancel'?['requested','assigned'].includes(state)&&(isCustomer||isProvider):false;
}
function createMovePreviewWorkflow({pool,getBody,helpers,sandboxEnabled}) {
  const {viewer,ok,fail}=helpers;let ready=false;
  const enabled=()=>ready&&process.env.HOWDI_RIDES_PREVIEW==='1'&&process.env.NODE_ENV!=='production'&&process.env.MONEY_DISABLED==='true'&&sandboxEnabled();
  async function initialize(databaseName) {ready=/_preview$/.test(String(databaseName))&&!!(await pool.query("SELECT to_regclass('public.howdi_move_preview_requests') name")).rows[0].name;return ready;}
  async function transaction(fn){const db=await pool.connect();try{await db.query('BEGIN');const out=await fn(db);await db.query('COMMIT');return out;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}}
  const one=async(db,sql,args)=>(await db.query(sql,args)).rows[0];
  async function blocked(db,a,b){return !!await one(db,'SELECT 1 FROM howdi_connect_profile_blocks WHERE (blocker_user_id=$1 AND blocked_user_id=$2) OR (blocker_user_id=$2 AND blocked_user_id=$1) LIMIT 1',[a,b]);}
  async function provider(db,uid,category){return !!await one(db,'SELECT 1 FROM howdi_move_preview_providers WHERE user_id=$1 AND approved=TRUE AND synthetic_only=TRUE AND $2=ANY(categories)',[uid,category]);}
  async function dto(db,r,uid){const {pickup_pin,delivery_pin,...safePayload}=r.payload;const own=String(r.customer_id)===String(uid),assigned=String(r.provider_id)===String(uid);return {code:r.code,category:r.category,state:r.state,scheduled_at:r.scheduled_at,created_at:r.created_at,updated_at:r.updated_at,...SAFE,...(own||assigned?{pickup:r.payload.pickup,destination:r.payload.destination,quote:safePayload}:{}),...(own&&r.category==='parcel'&&!['completed','cancelled'].includes(r.state)?{pickup_pin,delivery_pin}:{}),events:(await db.query('SELECT state,created_at AS at FROM howdi_move_preview_events WHERE request_code=$1 ORDER BY created_at',[r.code])).rows};}
  async function dtoList(db,rows,uid){const list=[];for(const r of rows)list.push(await dto(db,r,uid));return list;}
  async function activeRequests(uid) {
    const { rows } = await pool.query(`SELECT code, category, state, payload->>'destination' AS destination,
      scheduled_at, customer_id=$1 AS is_customer, COUNT(*) OVER () AS total
      FROM howdi_move_preview_requests
      WHERE synthetic_only=TRUE AND (customer_id=$1 OR provider_id=$1)
      AND state IN ('requested','assigned','in_transit')
      ORDER BY CASE state WHEN 'in_transit' THEN 0 WHEN 'assigned' THEN 1 ELSE 2 END, updated_at DESC, code
      LIMIT 100`, [uid]);
    const count = Number(rows[0]?.total || 0);
    const items = rows.map(r => ({
      code: r.code, category: r.category, state: r.state, kind: 'synthetic_request', ...SAFE,
      side: r.is_customer ? 'customer' : 'provider', destination: r.destination, scheduled_at: r.scheduled_at,
      detail_path: `/api/v8/move/requests/${r.code}`,
    }));
    return { count, items, truncated: count > items.length };
  }
  function route(pathname){const p=pathname.replace(/\/+$/,'');if(p==='/api/v8/move/metro/lines')return {p,publicMetadata:true};const tracking=p.match(/^\/api\/v8\/move\/tracking\/([A-Z0-9-]{10,80})$/);if(tracking)return {p:`/api/v8/move/requests/${tracking[1]}`};if(p==='/api/v8/move/ambulance/transfer'||p==='/api/v8/transport/medical/transfer')return {p:'/api/v8/move/medical'};const aliases={'/api/v8/move/goods':'goods','/api/v8/move/kisan/transport':'crops','/api/v8/move/machinery/carrier':'machinery'};if(aliases[p])return {p:'/api/v8/move/quotes',aliasRequestPath:'/api/v8/move/requests',category:aliases[p]};if(p.startsWith('/api/v8/move/'))return {p};if(p==='/api/v8/deliveries/quote'||p==='/api/v8/deliveries/bookings')return {p:p.endsWith('/quote')?'/api/v8/move/quotes':'/api/v8/move/requests',category:'parcel'};const m=p.match(/^\/api\/v8\/transport\/(goods|crops|machinery)\/(quote|bookings)$/);if(m)return {p:m[2]==='quote'?'/api/v8/move/quotes':'/api/v8/move/requests',category:m[1]};return null;}
  async function handle(req,res,url){const target=route(url.pathname);if(!target)return false;res.setHeader('Cache-Control','no-store');
    try{need(enabled(),404,'MOVE_PREVIEW_UNCONFIGURED','Synthetic Move workflow is not prepared on this host.');const user=await viewer(req);need(user,401,'SIGN_IN_REQUIRED','Sign in to use Move.');const uid=user.id;const body=['POST','PUT','PATCH'].includes(req.method)?await getBody(req)||{}:{};const p=target.aliasRequestPath&&body.quote_code?target.aliasRequestPath:target.p;
      if(req.method==='GET'&&p==='/api/v8/move/requests/active'){ok(res,await activeRequests(uid));return true;}
      if(p==='/api/v8/move/medical')throw err(409,'MEDICAL_UNAVAILABLE','No medical request or dispatch was created. In an emergency call 108.');
      if(req.method==='GET'&&target.publicMetadata){ok(res,{...SAFE,live_transit_feed:false,lines:[],message:'Live Metro data and ticketing are not connected on this preview host.'});return true;}
      if(req.method==='GET'&&p==='/api/v8/move/capabilities'){ok(res,{...SAFE,categories:CATEGORIES,medical:{available:false,emergency_number:'108'},provider_approval:'DBA-managed synthetic registry',scheduling:{minimum_minutes:30,maximum_days:7}});return true;}
      const result=await transaction(async db=>{
        const handle=await one(db,'SELECT public_username FROM howdi_connect_profiles WHERE user_id=$1',[uid]);need(handle?.public_username,409,'NEED_HANDLE','Choose your public @handle first.');
        if(req.method==='POST'&&p==='/api/v8/move/quotes'){const q=validateQuote({...body,category:target.category||body.category});const code=id('MVQ'),expires_at=new Date(Date.now()+10*60000).toISOString();await db.query('INSERT INTO howdi_move_preview_quotes(code,customer_id,category,payload,expires_at) VALUES($1,$2,$3,$4,$5)',[code,uid,q.category,JSON.stringify(q),expires_at]);return {quote:{code,...q,expires_at}};}
        if(req.method==='POST'&&p==='/api/v8/move/requests'){need(body.synthetic_preview===true,400,'SYNTHETIC_ONLY','Confirm synthetic preview data only.');need(/^[a-zA-Z0-9_-]{16,100}$/.test(body.request_key||''),400,'KEY_REQUIRED','Provide a retry-safe request key.');await db.query('SELECT pg_advisory_xact_lock($1)',[712221]);const old=await one(db,'SELECT * FROM howdi_move_preview_requests WHERE customer_id=$1 AND request_key=$2',[uid,body.request_key]);if(old){need(old.quote_code===body.quote_code,409,'KEY_CONFLICT','This request key belongs to a different quote.');return {request:await dto(db,old,uid),duplicate:true};}const q=await one(db,'SELECT * FROM howdi_move_preview_quotes WHERE code=$1 AND customer_id=$2',[body.quote_code,uid]);need(q,404,'QUOTE_NOT_FOUND','Quote not found.');need(!target.category||q.category===target.category,400,'CATEGORY_INVALID','Quote category does not match.');need(Date.parse(q.expires_at)>Date.now(),409,'QUOTE_EXPIRED','Preview quote expired. Request a new quote.');need(!await one(db,'SELECT 1 FROM howdi_move_preview_requests WHERE quote_code=$1',[q.code]),409,'QUOTE_USED','This quote has already been used.');const code=id('MVR');const r=await one(db,"INSERT INTO howdi_move_preview_requests(code,customer_id,quote_code,request_key,category,payload,scheduled_at) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",[code,uid,q.code,body.request_key,q.category,{...q.payload,...(q.category==='parcel'?{pickup_pin:String(crypto.randomInt(100000,1000000)),delivery_pin:String(crypto.randomInt(100000,1000000))}:{})},q.payload.scheduled_at]);await db.query("INSERT INTO howdi_move_preview_events(request_code,state) VALUES($1,'requested')",[code]);return {request:await dto(db,r,uid)};}
        if(req.method==='GET'&&p==='/api/v8/move/requests'){const rows=(await db.query('SELECT * FROM howdi_move_preview_requests WHERE customer_id=$1 OR provider_id=$1 ORDER BY created_at DESC LIMIT 100',[uid])).rows;return {requests:await dtoList(db,rows,uid)};}
        if(req.method==='GET'&&p==='/api/v8/move/provider/requests'){need(await one(db,'SELECT 1 FROM howdi_move_preview_providers WHERE user_id=$1 AND approved=TRUE AND synthetic_only=TRUE',[uid]),403,'PROVIDER_REQUIRED','An approved synthetic provider is required.');const rows=(await db.query("SELECT r.* FROM howdi_move_preview_requests r JOIN howdi_move_preview_providers p ON p.user_id=$1 AND p.approved=TRUE AND p.synthetic_only=TRUE AND r.category=ANY(p.categories) WHERE r.customer_id<>$1 AND NOT EXISTS(SELECT 1 FROM howdi_connect_profile_blocks b WHERE (b.blocker_user_id=$1 AND b.blocked_user_id=r.customer_id) OR (b.blocker_user_id=r.customer_id AND b.blocked_user_id=$1)) AND ((r.state='requested' AND r.provider_id IS NULL) OR r.provider_id=$1) ORDER BY r.created_at DESC LIMIT 100",[uid])).rows;return {requests:await dtoList(db,rows,uid)};}
        const match=p.match(/^\/api\/v8\/move\/requests\/([A-Z0-9-]{10,80})(?:\/(accept|start|complete|cancel))?$/);if(match){const r=await one(db,'SELECT * FROM howdi_move_preview_requests WHERE code=$1 FOR UPDATE',[match[1]]);const customer=r&&String(r.customer_id)===String(uid),assigned=r&&String(r.provider_id)===String(uid);need(r&&(customer||assigned||(match[2]==='accept'&&await provider(db,uid,r.category))),404,'REQUEST_NOT_FOUND','Request not found.');if(!match[2]&&req.method==='GET')return {request:await dto(db,r,uid)};need(req.method==='POST'&&match[2],405,'METHOD','Method not allowed.');need(body.synthetic_preview===true,400,'SYNTHETIC_ONLY','Confirm synthetic preview operation.');if(match[2]==='accept')need(!await blocked(db,uid,r.customer_id),404,'REQUEST_NOT_FOUND','Request not found.');const allowedProvider=await provider(db,uid,r.category);need(match[2]==='cancel'||allowedProvider,403,'PROVIDER_REQUIRED','An approved synthetic provider is required.');const providerActor=match[2]==='accept'?allowedProvider&&r.provider_id===null:assigned&&allowedProvider;need(mayTransition(r.state,match[2],customer,providerActor),409,'STATE_CONFLICT','This action is not allowed in the current preview state.');need(match[2]!=='start'||!r.scheduled_at||Date.parse(r.scheduled_at)<=Date.now(),409,'NOT_DUE','Scheduled preview transport is not due yet.');if(r.category==='parcel'&&['start','complete'].includes(match[2])){const key=match[2]==='start'?'pickup_pin':'delivery_pin';need(typeof body[key]==='string'&&body[key]===r.payload[key],409,'PIN_INVALID','Enter the synthetic verification PIN shared by the customer.');}const next={accept:'assigned',start:'in_transit',complete:'completed',cancel:'cancelled'}[match[2]];const updated=await one(db,'UPDATE howdi_move_preview_requests SET state=$2,provider_id=CASE WHEN $3 THEN $4 ELSE provider_id END,updated_at=NOW() WHERE code=$1 RETURNING *',[r.code,next,match[2]==='accept',uid]);await db.query('INSERT INTO howdi_move_preview_events(request_code,state) VALUES($1,$2)',[r.code,next]);return {request:await dto(db,updated,uid)};}
        throw err(404,'NOT_FOUND','Move preview route not found.');
      });ok(res,result);return true;
    }catch(e){if(!e.status)console.error('[Move synthetic workflow]',e.code||'ERROR',e.message);fail(res,e.status||500,e.status?e.code:'MOVE_PREVIEW_ERROR',e.status?e.message:'Unable to complete the synthetic preview request.');return true;}}
  return {initialize,handle,enabled,mapRoute:route};
}
module.exports={createMovePreviewWorkflow,validateQuote,mayTransition,CATEGORIES,SAFE};
