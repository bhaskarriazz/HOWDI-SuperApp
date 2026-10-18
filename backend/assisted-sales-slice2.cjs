'use strict';

const crypto = require('node:crypto');
const BASE = '/api/learning/sales';
const fail = (code, status = 409) => Object.assign(new Error(code), { code, status });
const normalize = value => String(value || '').trim();
const stable = value => Array.isArray(value) ? `[${value.map(stable).join(',')}]` : value && typeof value === 'object' ? `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}` : JSON.stringify(value);
const digest = value => crypto.createHash('sha256').update(stable(value)).digest('hex');
const KEY_RE = /^[A-Za-z0-9._:-]{16,128}$/;
const SELECTOR_RE = /^(user_?id|actor_?id|owner_?id|organization_?id|org_?id|role|seller_?id|assignee_?id|prospect_?owner_?id)$/i;

function validateSavedViewConfig(name, filters, sortKey, groupKey, visibility) {
  const filterKeys=new Set(['stageKey','sourceKey','outcome','lossReasonKey','assignedToMe','followUp','createdFrom','createdTo']);
  if(!['PRIVATE','ORGANIZATION'].includes(visibility)||!name||name.length>80||!filters||Array.isArray(filters)||typeof filters!=='object'||Object.keys(filters).some(k=>!filterKeys.has(k))||!['CREATED_DESC','CREATED_ASC','FOLLOWUP_ASC','STAGE_ASC','SOURCE_ASC'].includes(sortKey)||groupKey&&!['STAGE','SOURCE','OUTCOME','LOSS_REASON'].includes(groupKey))throw fail('INVALID_SAVED_VIEW',400);
  for(const [k,v] of Object.entries(filters)){if(['stageKey','sourceKey','outcome','lossReasonKey'].includes(k)&&(!(typeof v==='string')||!v.trim()||v.length>80))throw fail('INVALID_SAVED_VIEW_FILTER',400);if(k==='outcome'&&!['OPEN','WON','LOST'].includes(String(v).toUpperCase()))throw fail('INVALID_SAVED_VIEW_FILTER',400);if(k==='assignedToMe'&&typeof v!=='boolean')throw fail('INVALID_SAVED_VIEW_FILTER',400);if(k==='followUp'&&!['ANY_DUE','TODAY','OVERDUE'].includes(v))throw fail('INVALID_SAVED_VIEW_FILTER',400);if(['createdFrom','createdTo'].includes(k)&&(!Number.isFinite(Date.parse(v))||typeof v!=='string'))throw fail('INVALID_SAVED_VIEW_FILTER',400);}
}

function createAssistedSalesSlice2({ pool, readBody, send }) {
  if (!pool || !readBody || !send) throw new TypeError('ASSISTED_SALES_SLICE2_DEPENDENCIES_REQUIRED');
  const reply = (res, status, payload) => { send(res, status, payload); return true; };

  async function actor(c, req) {
    const token = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    if (!token) throw fail('AUTH_REQUIRED', 401);
    const row = (await c.query(`SELECT s.id AS session_id,s.user_id,u.is_active,u.account_status
      FROM user_sessions s JOIN users u ON u.id=s.user_id
      WHERE s.session_token=$1 AND s.is_active=TRUE AND s.expires_at>now()
        AND u.is_active=TRUE AND u.account_status='ACTIVE' FOR SHARE OF s,u`, [token])).rows[0];
    if (!row) throw fail('AUTH_REQUIRED', 401);
    return row;
  }

  async function staff(c, req, orgId, permission) {
    const a = await actor(c, req);
    const row = (await c.query(`SELECT me.id AS membership_id,o.id AS organization_id,sc.id AS context_id
      FROM session_contexts sc JOIN organizations o ON o.id=sc.organization_id
      JOIN user_sessions s ON s.id=sc.session_id AND s.user_id=sc.user_id AND s.is_active=TRUE AND s.expires_at>now()
      JOIN users u ON u.id=sc.user_id AND u.is_active=TRUE AND u.account_status='ACTIVE'
      JOIN organization_membership_episodes me ON me.organization_id=o.id AND me.user_id=sc.user_id
        AND me.lifecycle_status='ACTIVE' AND me.effective_to IS NULL
      JOIN organization_membership_roles mr ON mr.membership_id=me.id AND mr.lifecycle_status='ACTIVE'
      JOIN organization_roles r ON r.id=mr.role_id AND r.organization_id=o.id AND r.lifecycle_status='ACTIVE'
      JOIN organization_role_permissions rp ON rp.role_id=r.id
      JOIN organization_permissions p ON p.id=rp.permission_id AND p.permission_key=$4
      WHERE sc.session_id=$1 AND sc.user_id=$2 AND sc.organization_id=$3
        AND sc.revoked_at IS NULL AND sc.expires_at>now() AND o.lifecycle_status='ACTIVE'
      LIMIT 1 FOR SHARE OF sc,s,u,o,me,mr,r,rp,p`, [a.session_id,a.user_id,orgId,permission])).rows[0];
    if (!row) throw fail('ORGANIZATION_PERMISSION_REQUIRED', 403);
    return { ...a, ...row };
  }

  async function selectedStaff(c, req, permission) {
    const a = await actor(c, req);
    const context = (await c.query(`SELECT organization_id FROM session_contexts
      WHERE session_id=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at>now()`, [a.session_id,a.user_id])).rows[0];
    if (!context) throw fail('ORGANIZATION_CONTEXT_REQUIRED', 409);
    return staff(c, req, context.organization_id, permission);
  }

  function idempotencyKey(req) {
    const key = normalize(req.headers['idempotency-key']);
    if (!KEY_RE.test(key)) throw fail('IDEMPOTENCY_KEY_REQUIRED', 400);
    return key;
  }

  async function mutate(c, a, req, operation, body, fn) {
    const key = idempotencyKey(req);
    const fingerprint = digest({ path: req.url, body });
    const lock = `assisted-sales-s2:${a.user_id}:${operation}:${key}`;
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [lock]);
    const old = (await c.query(`SELECT fingerprint,response,status FROM assisted_sales_idempotency
      WHERE actor_user_id=$1 AND operation=$2 AND key=$3 FOR UPDATE`, [a.user_id,operation,key])).rows[0];
    if (old) {
      if (old.fingerprint !== fingerprint) throw fail('IDEMPOTENCY_KEY_REUSED', 409);
      return { status: old.status, payload: old.response, replayed: true };
    }
    const result = await fn(key);
    await c.query(`INSERT INTO assisted_sales_idempotency(actor_user_id,operation,key,fingerprint,response,status)
      VALUES($1,$2,$3,$4,$5::jsonb,$6)`, [a.user_id,operation,key,fingerprint,JSON.stringify(result.payload),result.status]);
    return result;
  }

  async function handle(req, res, url) {
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const matches = path === `${BASE}/prospects` || path.startsWith(`${BASE}/prospects/`) ||
      path === `${BASE}/pipelines` || path.startsWith(`${BASE}/pipelines/`) ||
      path === `${BASE}/lead-sources` || path.startsWith(`${BASE}/lead-sources/`) ||
      path === `${BASE}/loss-reasons` || path.startsWith(`${BASE}/loss-reasons/`) ||
      path === `${BASE}/views` || path.startsWith(`${BASE}/views/`) || path === `${BASE}/reports/cases` ||
      path.startsWith(`${BASE}/queues/`) || path.startsWith(`${BASE}/activities/`) ||
      /^\/api\/learning\/sales\/cases\/[^/]+\/(?:stage|activities|conversion)$/.test(path);
    if (!matches) return false;
    const c = await pool.connect(); let inTx = false;
    try {
      await c.query('BEGIN'); inTx = true;
      const method = req.method;
      const body = method === 'GET' ? {} : await readBody(req);
      if (body && Object.keys(body).some(k => SELECTOR_RE.test(k))) throw fail('CLIENT_AUTHORITY_SELECTOR_DENIED', 403);
      let result, m;

      if (method === 'POST' && path === `${BASE}/lead-sources`) {
        const s=await selectedStaff(c,req,'sales.source.manage'),a=await actor(c,req);
        const key=normalize(body.sourceKey).toUpperCase(),label=normalize(body.displayLabel),order=body.sortOrder==null?0:Number(body.sortOrder);
        if(!/^[A-Z][A-Z0-9_]{0,39}$/.test(key)||!label||label.length>100||!Number.isInteger(order)||order<0||order>10000)throw fail('INVALID_LEAD_SOURCE',400);
        result=await mutate(c,a,req,'LEAD_SOURCE_CREATE',body,async()=>{
          const row=(await c.query(`INSERT INTO assisted_sales_lead_sources(organization_id,source_key,display_label,sort_order,created_by_user_id,created_by_membership_episode_id)
            VALUES($1,$2,$3,$4,$5,$6) RETURNING public_ref,source_key,display_label,is_active,sort_order`,[s.organization_id,key,label,order,a.user_id,s.membership_id])).rows[0];
          await c.query(`INSERT INTO assisted_sales_lead_source_events(source_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail)
            SELECT id,$2,$3,$4,'CREATED',$5::jsonb FROM assisted_sales_lead_sources WHERE public_ref=$1`,[row.public_ref,s.organization_id,a.user_id,s.membership_id,JSON.stringify({sourceKey:key})]);
          return {status:201,payload:{ok:true,source:row}};
        });
      } else if(method==='GET'&&path===`${BASE}/lead-sources`){
        const s=await selectedStaff(c,req,'sales.case.read');const rows=(await c.query('SELECT public_ref,source_key,display_label,is_active,sort_order FROM assisted_sales_lead_sources WHERE organization_id=$1 ORDER BY sort_order,source_key',[s.organization_id])).rows;result={status:200,payload:{ok:true,sources:rows}};
      } else if(method==='POST'&&(m=path.match(new RegExp(`^${BASE}/lead-sources/([^/]+)/deactivate$`)))){
        const row=(await c.query('SELECT id,organization_id,is_active FROM assisted_sales_lead_sources WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];if(!row)throw fail('LEAD_SOURCE_NOT_FOUND',404);const s=await staff(c,req,row.organization_id,'sales.source.manage'),a=await actor(c,req);
        result=await mutate(c,a,req,'LEAD_SOURCE_DEACTIVATE',body,async()=>{if(!row.is_active)return {status:200,payload:{ok:true,sourceRef:m[1],status:'INACTIVE',replayed:true}};await c.query('UPDATE assisted_sales_lead_sources SET is_active=FALSE,deactivated_at=now(),deactivated_by_user_id=$2,updated_by_user_id=$2,updated_at=now() WHERE id=$1',[row.id,a.user_id]);await c.query(`INSERT INTO assisted_sales_lead_source_events(source_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind) VALUES($1,$2,$3,$4,'DEACTIVATED')`,[row.id,s.organization_id,a.user_id,s.membership_id]);return {status:200,payload:{ok:true,sourceRef:m[1],status:'INACTIVE'}};});
      }
      else if (method === 'POST' && path === `${BASE}/prospects`) {
        const s = await selectedStaff(c, req, 'sales.case.create');
        const name = normalize(body.contactName), email = normalize(body.contactEmail).toLowerCase() || null, phone = normalize(body.contactPhone) || null;
        if (!name || name.length > 160 || (!email && !phone) || email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || phone && (phone.length > 32 || !/^[+0-9(). -]+$/.test(phone))) throw fail('INVALID_PROSPECT_CONTACT', 400);
        const a = await actor(c, req);
        let source=null;if(body.sourceRef){source=(await c.query('SELECT id,source_key,display_label FROM assisted_sales_lead_sources WHERE public_ref=$1 AND organization_id=$2 AND is_active=TRUE FOR SHARE',[normalize(body.sourceRef),s.organization_id])).rows[0];if(!source)throw fail('ACTIVE_LEAD_SOURCE_REQUIRED',409);}
        result = await mutate(c, a, req, 'PROSPECT_CREATE', body, async () => {
          const p = (await c.query(`INSERT INTO assisted_sales_prospects(organization_id,contact_name,contact_email,contact_phone,created_by_user_id,created_by_membership_episode_id,lead_source_id,source_key_snapshot,source_label_snapshot)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,public_ref,lifecycle_status`, [s.organization_id,name,email,phone,a.user_id,s.membership_id,source?.id||null,source?.source_key||null,source?.display_label||null])).rows[0];
          await c.query(`INSERT INTO assisted_sales_prospect_events(prospect_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind)
            VALUES($1,$2,$3,$4,'CREATED')`, [p.id,s.organization_id,a.user_id,s.membership_id]);
          return { status: 201, payload: { ok:true, prospectRef:p.public_ref, status:p.lifecycle_status, source:source?{key:source.source_key,label:source.display_label}:null } };
        });
      } else if (method === 'GET' && (m = path.match(new RegExp(`^${BASE}/prospects/([^/]+)$`)))) {
        const s = await selectedStaff(c, req, 'sales.case.read');
        const p = (await c.query(`SELECT public_ref,contact_name,contact_email,contact_phone,lifecycle_status,created_at,source_key_snapshot,source_label_snapshot
          FROM assisted_sales_prospects WHERE public_ref=$1 AND organization_id=$2`, [m[1],s.organization_id])).rows[0];
        if (!p) throw fail('PROSPECT_NOT_FOUND', 404);
        result = { status:200, payload:{ok:true,prospect:{prospectRef:p.public_ref,contactName:p.contact_name,contactEmail:p.contact_email,contactPhone:p.contact_phone,status:p.lifecycle_status,createdAt:p.created_at,source:p.source_key_snapshot?{key:p.source_key_snapshot,label:p.source_label_snapshot}:null}} };
      } else if(method==='POST'&&path===`${BASE}/loss-reasons`){
        const s=await selectedStaff(c,req,'sales.loss_reason.manage'),a=await actor(c,req),key=normalize(body.reasonKey).toUpperCase(),label=normalize(body.displayLabel),category=body.category==null?null:normalize(body.category).toUpperCase(),order=body.sortOrder==null?0:Number(body.sortOrder);
        if(!/^[A-Z][A-Z0-9_]{0,39}$/.test(key)||!label||label.length>100||category&&!['CUSTOMER','PRICE','COMPETITION','TIMING','CONTACT','OTHER'].includes(category)||!Number.isInteger(order)||order<0||order>10000)throw fail('INVALID_LOSS_REASON',400);
        result=await mutate(c,a,req,'LOSS_REASON_CREATE',body,async()=>{const row=(await c.query(`INSERT INTO assisted_sales_loss_reasons(organization_id,reason_key,display_label,category,sort_order,created_by_user_id,created_by_membership_episode_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING public_ref,reason_key,display_label,category,is_active,sort_order`,[s.organization_id,key,label,category,order,a.user_id,s.membership_id])).rows[0];await c.query(`INSERT INTO assisted_sales_loss_reason_events(reason_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail) SELECT id,$2,$3,$4,'CREATED',$5::jsonb FROM assisted_sales_loss_reasons WHERE public_ref=$1`,[row.public_ref,s.organization_id,a.user_id,s.membership_id,JSON.stringify({reasonKey:key,category})]);return {status:201,payload:{ok:true,reason:row}};});
      } else if(method==='GET'&&path===`${BASE}/loss-reasons`){const s=await selectedStaff(c,req,'sales.case.read');const rows=(await c.query('SELECT public_ref,reason_key,display_label,category,is_active,sort_order FROM assisted_sales_loss_reasons WHERE organization_id=$1 ORDER BY sort_order,reason_key',[s.organization_id])).rows;result={status:200,payload:{ok:true,reasons:rows}};
      } else if(method==='POST'&&(m=path.match(new RegExp(`^${BASE}/loss-reasons/([^/]+)/deactivate$`)))){const row=(await c.query('SELECT id,organization_id,is_active FROM assisted_sales_loss_reasons WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];if(!row)throw fail('LOSS_REASON_NOT_FOUND',404);const s=await staff(c,req,row.organization_id,'sales.loss_reason.manage'),a=await actor(c,req);result=await mutate(c,a,req,'LOSS_REASON_DEACTIVATE',body,async()=>{if(!row.is_active)return {status:200,payload:{ok:true,reasonRef:m[1],status:'INACTIVE',replayed:true}};await c.query('UPDATE assisted_sales_loss_reasons SET is_active=FALSE,deactivated_at=now(),deactivated_by_user_id=$2,updated_by_user_id=$2,updated_at=now() WHERE id=$1',[row.id,a.user_id]);await c.query(`INSERT INTO assisted_sales_loss_reason_events(reason_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind) VALUES($1,$2,$3,$4,'DEACTIVATED')`,[row.id,s.organization_id,a.user_id,s.membership_id]);return {status:200,payload:{ok:true,reasonRef:m[1],status:'INACTIVE'}};});
      } else if(method==='POST'&&(path===`${BASE}/pipelines`||path===`${BASE}/pipelines/drafts`)){
        const s = await selectedStaff(c, req, 'sales.pipeline.manage'); const a = await actor(c, req);
        const createDraft=path===`${BASE}/pipelines/drafts`;
        const key = normalize(body.pipelineKey).toUpperCase(), name = normalize(body.displayName), stages = body.stages;
        if (!/^[A-Z][A-Z0-9_]{0,79}$/.test(key) || !name || name.length > 120 || !Array.isArray(stages) || stages.length < 2 || stages.length > 20) throw fail('INVALID_PIPELINE', 400);
        const keys = new Set(); let initials = 0;
        for (const stage of stages) {
          stage.key = normalize(stage.key).toUpperCase(); stage.displayName = normalize(stage.displayName); stage.outcome = normalize(stage.outcome || 'OPEN').toUpperCase();
          if (!/^[A-Z][A-Z0-9_]{0,39}$/.test(stage.key) || keys.has(stage.key) || !stage.displayName || stage.displayName.length > 100 || !['OPEN','WON','LOST'].includes(stage.outcome) || !Array.isArray(stage.transitionsTo || [])) throw fail('INVALID_PIPELINE_STAGE', 400);
          keys.add(stage.key); if (stage.initial === true) initials++;
        }
        if (initials !== 1) throw fail('PIPELINE_REQUIRES_ONE_INITIAL_STAGE', 400);
        for (const stage of stages) {
          if (stage.initial && stage.outcome !== 'OPEN') throw fail('INITIAL_STAGE_MUST_BE_OPEN', 400);
          if (stage.outcome !== 'OPEN' && (stage.transitionsTo || []).length) throw fail('TERMINAL_STAGE_CANNOT_TRANSITION', 400);
          for (const to of stage.transitionsTo || []) if (!keys.has(String(to).toUpperCase()) || String(to).toUpperCase() === stage.key) throw fail('INVALID_PIPELINE_TRANSITION', 400);
        }
        const stageKeys = stages.map(x=>x.key);
        if (new Set(stages.flatMap(x=>x.transitionsTo||[]).map(x=>String(x).toUpperCase())).has(stages.find(x=>x.initial).key)) throw fail('INITIAL_STAGE_CANNOT_BE_REENTERED', 400);
        result = await mutate(c, a, req, createDraft?'PIPELINE_DRAFT_CREATE':'PIPELINE_CREATE', body, async () => {
          await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`pipeline:${s.organization_id}:${key}`]);
          const active = (await c.query(`SELECT id FROM assisted_sales_pipelines WHERE organization_id=$1 AND pipeline_key=$2 AND lifecycle_status='ACTIVE' FOR UPDATE`,[s.organization_id,key])).rows[0];
          if (active&&!createDraft) throw fail('PIPELINE_KEY_ALREADY_ACTIVE',409);
          const version = Number((await c.query('SELECT COALESCE(max(version),0)+1 n FROM assisted_sales_pipelines WHERE organization_id=$1 AND pipeline_key=$2',[s.organization_id,key])).rows[0].n);
          const pipe = (await c.query(`INSERT INTO assisted_sales_pipelines(organization_id,pipeline_key,display_name,version,lifecycle_status,created_by_user_id,created_by_membership_episode_id)
            VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,public_ref`,[s.organization_id,key,name,version,createDraft?'DRAFT':'ACTIVE',a.user_id,s.membership_id])).rows[0];
          const ids = new Map();
          for (let i=0;i<stages.length;i++) {
            const st=stages[i]; const row=(await c.query(`INSERT INTO assisted_sales_pipeline_stages(pipeline_id,stage_key,display_name,stage_order,outcome,is_initial)
              VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[pipe.id,st.key,st.displayName,i,st.outcome,st.initial===true])).rows[0]; ids.set(st.key,row.id);
          }
          for (const st of stages) for (const to of st.transitionsTo||[]) await c.query('INSERT INTO assisted_sales_stage_transitions(pipeline_id,from_stage_id,to_stage_id) VALUES($1,$2,$3)',[pipe.id,ids.get(st.key),ids.get(String(to).toUpperCase())]);
          await c.query(`INSERT INTO assisted_sales_pipeline_events(pipeline_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail)
            VALUES($1,$2,$3,$4,$5,$6::jsonb)`,[pipe.id,s.organization_id,a.user_id,s.membership_id,createDraft?'DRAFT_CREATED':'CREATED',JSON.stringify({version,stageCount:stages.length})]);
          return {status:201,payload:{ok:true,pipelineRef:pipe.public_ref,key,version,stageKeys,status:createDraft?'DRAFT':'ACTIVE'}};
        });
      } else if(method==='POST'&&(m=path.match(new RegExp(`^${BASE}/pipelines/([^/]+)/validate$`)))){
        const p=(await c.query('SELECT id,organization_id,pipeline_key,version,lifecycle_status FROM assisted_sales_pipelines WHERE public_ref=$1 FOR SHARE',[m[1]])).rows[0];if(!p)throw fail('PIPELINE_NOT_FOUND',404);const s=await staff(c,req,p.organization_id,'sales.pipeline.manage');
        if(p.lifecycle_status!=='DRAFT')throw fail('PIPELINE_NOT_DRAFT',409);
        const check=(await c.query(`SELECT count(*)::int stage_count,count(*) FILTER(WHERE is_initial)::int initial_count,
          count(*) FILTER(WHERE outcome IN ('WON','LOST') AND EXISTS(SELECT 1 FROM assisted_sales_stage_transitions t WHERE t.from_stage_id=st.id))::int bad_terminal
          FROM assisted_sales_pipeline_stages st WHERE pipeline_id=$1`,[p.id])).rows[0];
        if(check.stage_count<2||check.initial_count!==1||check.bad_terminal!==0)throw fail('PIPELINE_VALIDATION_FAILED',409);
        const bad=(await c.query(`SELECT 1 FROM assisted_sales_stage_transitions t JOIN assisted_sales_pipeline_stages f ON f.id=t.from_stage_id JOIN assisted_sales_pipeline_stages z ON z.id=t.to_stage_id WHERE t.pipeline_id=$1 AND (f.pipeline_id<>$1 OR z.pipeline_id<>$1 OR z.is_initial=TRUE) LIMIT 1`,[p.id])).rowCount;if(bad)throw fail('PIPELINE_VALIDATION_FAILED',409);
        result=await mutate(c,await actor(c,req),req,'PIPELINE_VALIDATE',body,async()=>{await c.query(`INSERT INTO assisted_sales_pipeline_events(pipeline_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail) VALUES($1,$2,$3,$4,'VALIDATED',$5::jsonb)`,[p.id,s.organization_id,(await actor(c,req)).user_id,s.membership_id,JSON.stringify({version:p.version,stageCount:check.stage_count})]);return {status:200,payload:{ok:true,pipelineRef:m[1],status:'VALIDATED',version:p.version,stageCount:check.stage_count}};});
      } else if(method==='POST'&&(m=path.match(new RegExp(`^${BASE}/pipelines/([^/]+)/publish$`)))){
        const p=(await c.query('SELECT id,organization_id,pipeline_key,version,lifecycle_status FROM assisted_sales_pipelines WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];if(!p)throw fail('PIPELINE_NOT_FOUND',404);const s=await staff(c,req,p.organization_id,'sales.pipeline.manage'),a=await actor(c,req);
        result=await mutate(c,a,req,'PIPELINE_PUBLISH',body,async()=>{
          await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`pipeline:${s.organization_id}:${p.pipeline_key}`]);
          if(p.lifecycle_status!=='DRAFT')throw fail('PIPELINE_NOT_DRAFT',409);
          const check=(await c.query(`SELECT count(*)::int stage_count,count(*) FILTER(WHERE is_initial)::int initial_count,count(*) FILTER(WHERE outcome IN ('WON','LOST') AND EXISTS(SELECT 1 FROM assisted_sales_stage_transitions t WHERE t.from_stage_id=st.id))::int bad_terminal FROM assisted_sales_pipeline_stages st WHERE pipeline_id=$1`,[p.id])).rows[0];
          const bad=(await c.query(`SELECT 1 FROM assisted_sales_stage_transitions t JOIN assisted_sales_pipeline_stages f ON f.id=t.from_stage_id JOIN assisted_sales_pipeline_stages z ON z.id=t.to_stage_id WHERE t.pipeline_id=$1 AND (f.pipeline_id<>$1 OR z.pipeline_id<>$1 OR z.is_initial=TRUE) LIMIT 1`,[p.id])).rowCount;
          if(check.stage_count<2||check.initial_count!==1||check.bad_terminal||bad)throw fail('PIPELINE_VALIDATION_FAILED',409);
          const active=(await c.query("SELECT id,version FROM assisted_sales_pipelines WHERE organization_id=$1 AND pipeline_key=$2 AND lifecycle_status='ACTIVE' FOR UPDATE",[s.organization_id,p.pipeline_key])).rows[0];
          if(active&&Number(active.version)>=Number(p.version))throw fail('STALE_PIPELINE_VERSION',409);
          if(active){await c.query("UPDATE assisted_sales_pipelines SET lifecycle_status='SUPERSEDED',deactivated_at=now(),deactivated_by_user_id=$2 WHERE id=$1",[active.id,a.user_id]);await c.query(`INSERT INTO assisted_sales_pipeline_events(pipeline_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail) VALUES($1,$2,$3,$4,'SUPERSEDED',$5::jsonb)`,[active.id,s.organization_id,a.user_id,s.membership_id,JSON.stringify({replacedBy:m[1],version:active.version})]);}
          await c.query("UPDATE assisted_sales_pipelines SET lifecycle_status='ACTIVE' WHERE id=$1",[p.id]);
          await c.query(`INSERT INTO assisted_sales_pipeline_events(pipeline_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail) VALUES($1,$2,$3,$4,'PUBLISHED',$5::jsonb)`,[p.id,s.organization_id,a.user_id,s.membership_id,JSON.stringify({version:p.version,supersededPipelineVersion:active?.version||null})]);
          return {status:200,payload:{ok:true,pipelineRef:m[1],version:p.version,status:'ACTIVE',supersededVersion:active?.version||null}};
        });
      } else if (method === 'POST' && (m = path.match(new RegExp(`^${BASE}/pipelines/([^/]+)/deactivate$`)))) {
        const p = (await c.query('SELECT id,organization_id,lifecycle_status FROM assisted_sales_pipelines WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];
        if (!p) throw fail('PIPELINE_NOT_FOUND',404);
        const s = await staff(c,req,p.organization_id,'sales.pipeline.manage'), a=await actor(c,req);
        result = await mutate(c,a,req,'PIPELINE_DEACTIVATE',body,async()=>{
          if(p.lifecycle_status==='INACTIVE') return {status:200,payload:{ok:true,pipelineRef:m[1],status:'INACTIVE',replayed:true}};
          await c.query("UPDATE assisted_sales_pipelines SET lifecycle_status='INACTIVE',deactivated_by_user_id=$2,deactivated_at=now() WHERE id=$1",[p.id,a.user_id]);
          await c.query(`INSERT INTO assisted_sales_pipeline_events(pipeline_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind)
            VALUES($1,$2,$3,$4,'DEACTIVATED')`,[p.id,s.organization_id,a.user_id,s.membership_id]);
          return {status:200,payload:{ok:true,pipelineRef:m[1],status:'INACTIVE'}};
        });
      } else if (method === 'POST' && (m = path.match(new RegExp(`^${BASE}/prospects/([^/]+)/cases$`)))) {
        const p = (await c.query('SELECT id,organization_id,lifecycle_status FROM assisted_sales_prospects WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];
        if (!p) throw fail('PROSPECT_NOT_FOUND',404);
        const s = await staff(c,req,p.organization_id,'sales.case.create'), a=await actor(c,req);
        const pipeline = (await c.query(`SELECT id,public_ref FROM assisted_sales_pipelines WHERE public_ref=$1 AND organization_id=$2 AND lifecycle_status='ACTIVE' FOR SHARE`,[body.pipelineRef,p.organization_id])).rows[0];
        if (!pipeline) throw fail('ACTIVE_PIPELINE_REQUIRED',409);
        if (p.lifecycle_status!=='OPEN') throw fail('PROSPECT_NOT_OPEN',409);
        result = await mutate(c,a,req,'PROSPECT_CASE_CREATE',body,async()=>{
          const initial=(await c.query('SELECT id,stage_key FROM assisted_sales_pipeline_stages WHERE pipeline_id=$1 AND is_initial=TRUE',[pipeline.id])).rows[0];
          if(!initial) throw fail('PIPELINE_INITIAL_STAGE_UNAVAILABLE',409);
          const source=(await c.query('SELECT lead_source_id,source_key_snapshot,source_label_snapshot FROM assisted_sales_prospects WHERE id=$1',[p.id])).rows[0];
          const row=(await c.query(`INSERT INTO assisted_sales_cases(organization_id,customer_user_id,channel,created_by_user_id,created_by_membership_episode_id,prospect_id,pipeline_id,current_stage_id,lead_source_id,source_key_snapshot,source_label_snapshot)
            VALUES($1,NULL,'ASSISTED',$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,public_ref`,[p.organization_id,a.user_id,s.membership_id,p.id,pipeline.id,initial.id,source?.lead_source_id||null,source?.source_key_snapshot||null,source?.source_label_snapshot||null])).rows[0];
          await c.query(`INSERT INTO assisted_sales_case_events(case_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,detail)
            VALUES($1,$2,$3,$4,'CASE_OPENED',$5::jsonb)`,[row.id,p.organization_id,a.user_id,s.membership_id,JSON.stringify({channel:'ASSISTED',prospectRef:m[1],pipelineRef:pipeline.public_ref})]);
          await c.query(`INSERT INTO assisted_sales_case_stage_events(case_id,organization_id,pipeline_id,from_stage_id,to_stage_id,actor_user_id,actor_membership_episode_id,idempotency_key)
            VALUES($1,$2,$3,NULL,$4,$5,$6,$7)`,[row.id,p.organization_id,pipeline.id,initial.id,a.user_id,s.membership_id,`initial-${crypto.randomUUID()}`]);
          const queue=(await c.query("INSERT INTO assisted_sales_team_queues(organization_id,queue_key,display_name) VALUES($1,'UNASSIGNED','Unassigned') ON CONFLICT(organization_id,queue_key) DO UPDATE SET is_active=TRUE RETURNING id",[p.organization_id])).rows[0];
          await c.query('INSERT INTO assisted_sales_case_assignment_current(case_id,organization_id,membership_episode_id) VALUES($1,$2,$3)',[row.id,p.organization_id,s.membership_id]);
          await c.query(`INSERT INTO assisted_sales_assignment_events(case_id,organization_id,to_membership_episode_id,actor_user_id,actor_membership_episode_id,reason)
            VALUES($1,$2,$3,$4,$5,'Assigned to creating counselor')`,[row.id,p.organization_id,s.membership_id,a.user_id,s.membership_id]);
          await c.query(`INSERT INTO assisted_sales_prospect_events(prospect_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail)
            VALUES($1,$2,$3,$4,'CASE_OPENED',$5::jsonb)`,[p.id,p.organization_id,a.user_id,s.membership_id,JSON.stringify({caseRef:row.public_ref})]);
          return {status:201,payload:{ok:true,caseRef:row.public_ref,prospectRef:m[1],pipelineRef:pipeline.public_ref,stage:initial.stage_key,channel:'ASSISTED'}};
        });
      } else if (method === 'POST' && (m = path.match(new RegExp(`^${BASE}/cases/([^/]+)/stage$`)))) {
        const a=await actor(c,req); const cr=(await c.query('SELECT * FROM assisted_sales_cases WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];
        if(!cr) throw fail('CASE_NOT_FOUND',404); const s=await staff(c,req,cr.organization_id,'sales.case.stage');
        if(!cr.pipeline_id||!cr.current_stage_id) throw fail('CASE_PIPELINE_UNASSIGNED',409);
        const target=(await c.query(`SELECT id,stage_key,outcome FROM assisted_sales_pipeline_stages WHERE pipeline_id=$1 AND stage_key=$2`,[cr.pipeline_id,normalize(body.targetStageKey).toUpperCase()])).rows[0];
        if(!target) throw fail('TARGET_STAGE_UNAVAILABLE',404);
        result=await mutate(c,a,req,'CASE_STAGE_TRANSITION',body,async key=>{
          const current=(await c.query('SELECT id,stage_key,outcome FROM assisted_sales_pipeline_stages WHERE id=$1 AND pipeline_id=$2',[cr.current_stage_id,cr.pipeline_id])).rows[0];
          const pipeline=(await c.query("SELECT lifecycle_status FROM assisted_sales_pipelines WHERE id=$1",[cr.pipeline_id])).rows[0];
          if(!current||!['ACTIVE','SUPERSEDED'].includes(pipeline?.lifecycle_status)) throw fail('PIPELINE_UNAVAILABLE',409);
          if(current.outcome!=='OPEN') throw fail('TERMINAL_CASE_CANNOT_REOPEN',409);
          const allowed=(await c.query('SELECT 1 FROM assisted_sales_stage_transitions WHERE pipeline_id=$1 AND from_stage_id=$2 AND to_stage_id=$3',[cr.pipeline_id,current.id,target.id])).rowCount;
          if(!allowed) throw fail('INVALID_STAGE_TRANSITION',409);
          let loss=null;
          if(target.outcome==='LOST'){
            if(!body.lossReasonRef)throw fail('LOSS_REASON_REQUIRED',400);
            loss=(await c.query('SELECT id,reason_key,display_label FROM assisted_sales_loss_reasons WHERE public_ref=$1 AND organization_id=$2 AND is_active=TRUE FOR SHARE',[normalize(body.lossReasonRef),cr.organization_id])).rows[0];
            if(!loss)throw fail('ACTIVE_LOSS_REASON_REQUIRED',409);
          }else if(body.lossReasonRef)throw fail('LOSS_REASON_NOT_APPLICABLE',400);
          const version=Number(cr.stage_version)+1;
          await c.query('UPDATE assisted_sales_cases SET current_stage_id=$2,stage_version=$3,loss_reason_id=$4,loss_reason_key_snapshot=$5,loss_reason_label_snapshot=$6 WHERE id=$1',[cr.id,target.id,version,loss?.id||null,loss?.reason_key||null,loss?.display_label||null]);
          await c.query(`INSERT INTO assisted_sales_case_stage_events(case_id,organization_id,pipeline_id,from_stage_id,to_stage_id,actor_user_id,actor_membership_episode_id,idempotency_key,loss_reason_id,loss_reason_key_snapshot,loss_reason_label_snapshot)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[cr.id,cr.organization_id,cr.pipeline_id,current.id,target.id,a.user_id,s.membership_id,key,loss?.id||null,loss?.reason_key||null,loss?.display_label||null]);
          return {status:200,payload:{ok:true,caseRef:m[1],fromStage:current.stage_key,toStage:target.stage_key,outcome:target.outcome,stageVersion:version,lossReason:loss?{key:loss.reason_key,label:loss.display_label}:null}};
        });
      } else if (method === 'POST' && (m = path.match(new RegExp(`^${BASE}/cases/([^/]+)/activities$`)))) {
        const cr=(await c.query('SELECT id,organization_id,current_stage_id,pipeline_id FROM assisted_sales_cases WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];
        if(!cr) throw fail('CASE_NOT_FOUND',404); const s=await staff(c,req,cr.organization_id,'sales.activity.manage'),a=await actor(c,req);
        if(cr.current_stage_id){const stage=(await c.query('SELECT outcome FROM assisted_sales_pipeline_stages WHERE id=$1',[cr.current_stage_id])).rows[0];if(stage&&stage.outcome!=='OPEN')throw fail('TERMINAL_CASE_ACTIVITY_DENIED',409);}
        const type=normalize(body.activityType).toUpperCase(), schedule=body.scheduledAt==null?null:new Date(body.scheduledAt);
        if(!['CALL','MEETING','VIRTUAL_MEETING','FOLLOW_UP','NOTE','HOME_VISIT'].includes(type)||body.scheduledAt!=null&&!Number.isFinite(schedule.getTime())||body.notes!=null&&String(body.notes).length>1200)throw fail('INVALID_ACTIVITY',400);
        result=await mutate(c,a,req,'ACTIVITY_CREATE',body,async()=>{
          const row=(await c.query(`INSERT INTO assisted_sales_activities(organization_id,case_id,assigned_membership_episode_id,activity_type,scheduled_at,notes,created_by_user_id,created_by_membership_episode_id)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING public_ref,lifecycle_status`,[s.organization_id,cr.id,s.membership_id,type,schedule,body.notes==null?null:String(body.notes),a.user_id,s.membership_id])).rows[0];
          await c.query(`INSERT INTO assisted_sales_activity_events(activity_id,case_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail)
            SELECT id,$2,$3,$4,$5,'SCHEDULED',$6::jsonb FROM assisted_sales_activities WHERE public_ref=$1`,[row.public_ref,cr.id,s.organization_id,a.user_id,s.membership_id,JSON.stringify({type,scheduledAt:schedule?.toISOString()||null})]);
          return {status:201,payload:{ok:true,activityRef:row.public_ref,status:row.lifecycle_status,activityType:type}};
        });
      } else if (method === 'POST' && (m = path.match(new RegExp(`^${BASE}/activities/([^/]+)/complete$`)))) {
        const a=await actor(c,req), act=(await c.query('SELECT * FROM assisted_sales_activities WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];
        if(!act)throw fail('ACTIVITY_NOT_FOUND',404);const s=await staff(c,req,act.organization_id,'sales.activity.manage');
        if(String(act.assigned_membership_episode_id)!==String(s.membership_id)&&String(act.created_by_membership_episode_id)!==String(s.membership_id))throw fail('ACTIVITY_OWNER_REQUIRED',403);
        result=await mutate(c,a,req,'ACTIVITY_COMPLETE',body,async()=>{
          if(act.lifecycle_status==='COMPLETED')return {status:200,payload:{ok:true,activityRef:m[1],status:'COMPLETED',replayed:true}};
          if(act.lifecycle_status!=='SCHEDULED')throw fail('ACTIVITY_NOT_SCHEDULED',409);
          const outcome=normalize(body.outcome);if(outcome.length>500)throw fail('INVALID_ACTIVITY_OUTCOME',400);
          await c.query("UPDATE assisted_sales_activities SET lifecycle_status='COMPLETED',completed_at=now(),outcome=$2 WHERE id=$1",[act.id,outcome||null]);
          await c.query(`INSERT INTO assisted_sales_activity_events(activity_id,case_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail)
            VALUES($1,$2,$3,$4,$5,'COMPLETED',$6::jsonb)`,[act.id,act.case_id,act.organization_id,a.user_id,s.membership_id,JSON.stringify({outcome:outcome||null})]);
          return {status:200,payload:{ok:true,activityRef:m[1],status:'COMPLETED'}};
        });
      } else if (method === 'GET' && (m = path.match(new RegExp(`^${BASE}/activities/([^/]+)$`)))) {
        const a=await actor(c,req);
        const row=(await c.query('SELECT organization_id FROM assisted_sales_activities WHERE public_ref=$1',[m[1]])).rows[0];
        if(!row)throw fail('ACTIVITY_NOT_FOUND',404);
        const s=await staff(c,req,row.organization_id,'sales.case.read');
        const activity=(await c.query(`SELECT a.public_ref,a.activity_type,a.lifecycle_status,a.scheduled_at,a.completed_at,a.notes,a.outcome,c.public_ref AS case_ref
          FROM assisted_sales_activities a JOIN assisted_sales_cases c ON c.id=a.case_id
          WHERE a.public_ref=$1 AND a.organization_id=$2`,[m[1],s.organization_id])).rows[0];
        if(!activity)throw fail('ACTIVITY_NOT_FOUND',404);
        result={status:200,payload:{ok:true,activity:{activityRef:activity.public_ref,caseRef:activity.case_ref,type:activity.activity_type,status:activity.lifecycle_status,scheduledAt:activity.scheduled_at,completedAt:activity.completed_at,notes:activity.notes,outcome:activity.outcome}}};
      } else if(method==='POST'&&path===`${BASE}/views`){
        const a=await actor(c,req),visibility=normalize(body.visibility||'PRIVATE').toUpperCase(),name=normalize(body.displayName),filters=body.filters==null?{}:body.filters,sortKey=normalize(body.sortKey||'CREATED_DESC').toUpperCase(),groupKey=body.groupKey==null?null:normalize(body.groupKey).toUpperCase();
        validateSavedViewConfig(name,filters,sortKey,groupKey,visibility);
        const s=await selectedStaff(c,req,visibility==='ORGANIZATION'?'sales.view.manage':'sales.case.read');
        result=await mutate(c,a,req,'SAVED_VIEW_CREATE',body,async()=>{const row=(await c.query(`INSERT INTO assisted_sales_saved_views(organization_id,owner_user_id,owner_membership_episode_id,visibility,display_name,filter_config,sort_key,group_key) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8) RETURNING public_ref,visibility,display_name,filter_config,sort_key,group_key,created_at`,[s.organization_id,a.user_id,s.membership_id,visibility,name,JSON.stringify(filters),sortKey,groupKey])).rows[0];await c.query(`INSERT INTO assisted_sales_saved_view_events(view_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail) SELECT id,$2,$3,$4,'CREATED',$5::jsonb FROM assisted_sales_saved_views WHERE public_ref=$1`,[row.public_ref,s.organization_id,a.user_id,s.membership_id,JSON.stringify({visibility,sortKey,groupKey})]);return {status:201,payload:{ok:true,view:row}};});
      } else if(method==='PATCH'&&(m=path.match(new RegExp(`^${BASE}/views/([^/]+)$`)))){
        const a=await actor(c,req),view=(await c.query('SELECT * FROM assisted_sales_saved_views WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];
        if(!view)throw fail('SAVED_VIEW_NOT_FOUND',404);
        const allowedFields=new Set(['displayName','filters','sortKey','groupKey','visibility']);
        if(!Object.keys(body).length||Object.keys(body).some(k=>!allowedFields.has(k)))throw fail('INVALID_SAVED_VIEW',400);
        const visibility=normalize(body.visibility===undefined?view.visibility:body.visibility).toUpperCase(),name=normalize(body.displayName===undefined?view.display_name:body.displayName),filters=body.filters===undefined?view.filter_config:body.filters,sortKey=normalize(body.sortKey===undefined?view.sort_key:body.sortKey).toUpperCase(),groupKey=body.groupKey===undefined?view.group_key:(body.groupKey===null?null:normalize(body.groupKey).toUpperCase());
        const needed=(view.visibility==='ORGANIZATION'||visibility==='ORGANIZATION')?'sales.view.manage':'sales.case.read';
        const s=await staff(c,req,view.organization_id,needed);
        if(view.visibility==='PRIVATE'&&(String(view.owner_user_id)!==String(a.user_id)||String(view.owner_membership_episode_id)!==String(s.membership_id)))throw fail('SAVED_VIEW_NOT_FOUND',404);
        validateSavedViewConfig(name,filters,sortKey,groupKey,visibility);
        const before={visibility:view.visibility,displayName:view.display_name,filters:view.filter_config,sortKey:view.sort_key,groupKey:view.group_key};
        result=await mutate(c,a,req,'SAVED_VIEW_UPDATE',body,async()=>{
          if(!view.is_active)throw fail('SAVED_VIEW_INACTIVE',409);
          const updated=(await c.query(`UPDATE assisted_sales_saved_views SET visibility=$2,display_name=$3,filter_config=$4::jsonb,sort_key=$5,group_key=$6,updated_at=now() WHERE id=$1 AND is_active=TRUE RETURNING public_ref,visibility,display_name,filter_config,sort_key,group_key,updated_at`,[view.id,visibility,name,JSON.stringify(filters),sortKey,groupKey])).rows[0];
          if(!updated)throw fail('SAVED_VIEW_INACTIVE',409);
          const after={visibility:updated.visibility,displayName:updated.display_name,filters:updated.filter_config,sortKey:updated.sort_key,groupKey:updated.group_key};
          await c.query(`INSERT INTO assisted_sales_saved_view_events(view_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail) VALUES($1,$2,$3,$4,'VIEW_UPDATED',$5::jsonb)`,[view.id,s.organization_id,a.user_id,s.membership_id,JSON.stringify({before,after})]);
          return {status:200,payload:{ok:true,view:updated}};
        });
      } else if(method==='POST'&&(m=path.match(new RegExp(`^${BASE}/views/([^/]+)/transfer$`)))){
        const a=await actor(c,req),view=(await c.query('SELECT * FROM assisted_sales_saved_views WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];
        if(!view)throw fail('SAVED_VIEW_NOT_FOUND',404);
        const allowed=new Set(['targetMembershipEpisodeId','expectedOwnerMembershipEpisodeId','reason']);
        if(Object.keys(body).length!==allowed.size||Object.keys(body).some(k=>!allowed.has(k)))throw fail('INVALID_SAVED_VIEW_TRANSFER',400);
        const targetEpisodeId=normalize(body.targetMembershipEpisodeId),expectedOwnerEpisodeId=normalize(body.expectedOwnerMembershipEpisodeId),reason=normalize(body.reason);
        if(!/^\d{1,18}$/.test(targetEpisodeId)||!/^\d{1,18}$/.test(expectedOwnerEpisodeId)||!reason||reason.length>500)throw fail('INVALID_SAVED_VIEW_TRANSFER',400);
        if(view.visibility!=='ORGANIZATION')throw fail('PRIVATE_VIEW_TRANSFER_NOT_ALLOWED',403);
        const s=await staff(c,req,view.organization_id,'sales.view.manage');
        result=await mutate(c,a,req,'SAVED_VIEW_TRANSFER',body,async()=>{
          if(!view.is_active)throw fail('SAVED_VIEW_INACTIVE',409);
          if(String(view.owner_membership_episode_id)!==expectedOwnerEpisodeId)throw fail('SAVED_VIEW_OWNER_CHANGED',409);
          const target=(await c.query(`SELECT me.id AS membership_episode_id,me.user_id
            FROM organization_membership_episodes me
            JOIN organizations o ON o.id=me.organization_id AND o.lifecycle_status='ACTIVE'
            JOIN users u ON u.id=me.user_id AND u.is_active=TRUE AND u.account_status='ACTIVE'
            JOIN organization_membership_roles mr ON mr.membership_id=me.id AND mr.lifecycle_status='ACTIVE'
            JOIN organization_roles r ON r.id=mr.role_id AND r.organization_id=o.id AND r.lifecycle_status='ACTIVE'
            JOIN organization_role_permissions rp ON rp.role_id=r.id
            JOIN organization_permissions p ON p.id=rp.permission_id AND p.permission_key='sales.case.read'
            WHERE me.id=$1 AND me.organization_id=$2 AND me.lifecycle_status='ACTIVE' AND me.effective_to IS NULL
            LIMIT 1 FOR SHARE OF me,o,u,mr,r,rp,p`,[targetEpisodeId,view.organization_id])).rows[0];
          if(!target)throw fail('ACTIVE_TARGET_MEMBERSHIP_REQUIRED',409);
          if(String(target.user_id)===String(view.owner_user_id))throw fail('TRANSFER_TARGET_MUST_BE_DIFFERENT_PERSON',409);
          const updated=(await c.query(`UPDATE assisted_sales_saved_views
            SET owner_user_id=$2,owner_membership_episode_id=$3,updated_at=now()
            WHERE id=$1 AND organization_id=$4 AND is_active=TRUE AND owner_membership_episode_id=$5
            RETURNING public_ref,organization_id,owner_user_id,owner_membership_episode_id,updated_at`,
            [view.id,target.user_id,target.membership_episode_id,view.organization_id,expectedOwnerEpisodeId])).rows[0];
          if(!updated)throw fail('SAVED_VIEW_OWNER_CHANGED',409);
          const audit={previousOwnerUserId:String(view.owner_user_id),previousOwnerMembershipEpisodeId:String(view.owner_membership_episode_id),newOwnerUserId:String(target.user_id),newOwnerMembershipEpisodeId:String(target.membership_episode_id),reason};
          const event=(await c.query(`INSERT INTO assisted_sales_saved_view_events(view_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail)
            VALUES($1,$2,$3,$4,'VIEW_OWNERSHIP_TRANSFERRED',$5::jsonb) RETURNING id,created_at`,[view.id,view.organization_id,a.user_id,s.membership_id,JSON.stringify(audit)])).rows[0];
          return {status:200,payload:{ok:true,viewRef:updated.public_ref,previousOwner:{userId:String(view.owner_user_id),membershipEpisodeId:String(view.owner_membership_episode_id)},owner:{userId:String(updated.owner_user_id),membershipEpisodeId:String(updated.owner_membership_episode_id)},transferredAt:event.created_at}};
        });
      } else if(method==='POST'&&(m=path.match(new RegExp(`^${BASE}/views/([^/]+)/deactivate$`)))){
        const a=await actor(c,req),view=(await c.query('SELECT * FROM assisted_sales_saved_views WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];
        if(!view)throw fail('SAVED_VIEW_NOT_FOUND',404);
        if(Object.keys(body).length)throw fail('INVALID_SAVED_VIEW_DEACTIVATION',400);
        const needed=view.visibility==='ORGANIZATION'?'sales.view.manage':'sales.case.read',s=await staff(c,req,view.organization_id,needed);
        if(view.visibility==='PRIVATE'&&(String(view.owner_user_id)!==String(a.user_id)||String(view.owner_membership_episode_id)!==String(s.membership_id)))throw fail('SAVED_VIEW_NOT_FOUND',404);
        result=await mutate(c,a,req,'SAVED_VIEW_DEACTIVATE',body,async()=>{
          if(!view.is_active)return {status:200,payload:{ok:true,viewRef:m[1],status:'INACTIVE',alreadyInactive:true}};
          await c.query('UPDATE assisted_sales_saved_views SET is_active=FALSE,updated_at=now() WHERE id=$1 AND is_active=TRUE',[view.id]);
          const snapshot={visibility:view.visibility,displayName:view.display_name,filters:view.filter_config,sortKey:view.sort_key,groupKey:view.group_key};
          await c.query(`INSERT INTO assisted_sales_saved_view_events(view_id,organization_id,actor_user_id,actor_membership_episode_id,event_kind,event_detail) VALUES($1,$2,$3,$4,'VIEW_DEACTIVATED',$5::jsonb)`,[view.id,s.organization_id,a.user_id,s.membership_id,JSON.stringify({before:snapshot})]);
          return {status:200,payload:{ok:true,viewRef:m[1],status:'INACTIVE'}};
        });
      } else if(method==='GET'&&(m=path.match(new RegExp(`^${BASE}/views/([^/]+)/history$`)))){
        const a=await actor(c,req),view=(await c.query('SELECT * FROM assisted_sales_saved_views WHERE public_ref=$1',[m[1]])).rows[0];
        if(!view)throw fail('SAVED_VIEW_NOT_FOUND',404);
        const needed=view.visibility==='ORGANIZATION'?'sales.view.manage':'sales.case.read',s=await staff(c,req,view.organization_id,needed);
        if(view.visibility==='PRIVATE'&&(String(view.owner_user_id)!==String(a.user_id)||String(view.owner_membership_episode_id)!==String(s.membership_id)))throw fail('SAVED_VIEW_NOT_FOUND',404);
        const events=(await c.query(`SELECT event_kind,event_detail,created_at FROM assisted_sales_saved_view_events WHERE view_id=$1 AND organization_id=$2 ORDER BY created_at,id`,[view.id,s.organization_id])).rows;
        result={status:200,payload:{ok:true,viewRef:view.public_ref,events}};
      } else if(method==='GET'&&path===`${BASE}/views`){const s=await selectedStaff(c,req,'sales.case.read');const rows=(await c.query(`SELECT public_ref,visibility,display_name,filter_config,sort_key,group_key,created_at FROM assisted_sales_saved_views WHERE organization_id=$1 AND is_active=TRUE AND (visibility='ORGANIZATION' OR (owner_user_id=$2 AND owner_membership_episode_id=$3)) ORDER BY created_at DESC LIMIT 100`,[s.organization_id,s.user_id,s.membership_id])).rows;result={status:200,payload:{ok:true,views:rows}};
      } else if(method==='GET'&&(m=path.match(new RegExp(`^${BASE}/views/([^/]+)/run$`))||path.match(new RegExp(`^${BASE}/views/([^/]+)$`)))){
        const s=await selectedStaff(c,req,'sales.case.read'),view=(await c.query(`SELECT * FROM assisted_sales_saved_views WHERE public_ref=$1 AND organization_id=$2 AND is_active=TRUE`,[m[1],s.organization_id])).rows[0];if(!view||view.visibility==='PRIVATE'&&(String(view.owner_user_id)!==String(s.user_id)||String(view.owner_membership_episode_id)!==String(s.membership_id)))throw fail('SAVED_VIEW_NOT_FOUND',404);
        if(path.endsWith('/run')){
          const f=view.filter_config||{},vals=[s.organization_id],pred=['c.organization_id=$1'];const bind=v=>{vals.push(v);return `$${vals.length}`;};
          if(f.stageKey)pred.push(`st.stage_key=${bind(f.stageKey)}`);if(f.sourceKey)pred.push(`c.source_key_snapshot=${bind(f.sourceKey)}`);if(f.lossReasonKey)pred.push(`c.loss_reason_key_snapshot=${bind(f.lossReasonKey)}`);if(f.outcome)pred.push(`st.outcome=${bind(String(f.outcome).toUpperCase())}`);if(f.createdFrom)pred.push(`c.created_at>=${bind(f.createdFrom)}::timestamptz`);if(f.createdTo)pred.push(`c.created_at<${bind(f.createdTo)}::timestamptz`);if(f.assignedToMe)pred.push(`a.membership_episode_id=${bind(s.membership_id)}`);
          if(f.followUp){const due=f.followUp==='TODAY'?'a2.scheduled_at::date=CURRENT_DATE':f.followUp==='OVERDUE'?'a2.scheduled_at<now()':'a2.scheduled_at IS NOT NULL';pred.push(`EXISTS(SELECT 1 FROM assisted_sales_activities a2 WHERE a2.case_id=c.id AND a2.organization_id=c.organization_id AND a2.lifecycle_status='SCHEDULED' AND a2.assigned_membership_episode_id=${bind(s.membership_id)} AND ${due})`);}
          const order={CREATED_DESC:'c.created_at DESC',CREATED_ASC:'c.created_at ASC',FOLLOWUP_ASC:'c.created_at ASC',STAGE_ASC:'st.stage_order ASC NULLS LAST',SOURCE_ASC:'c.source_key_snapshot ASC NULLS LAST'}[view.sort_key];
          const rows=(await c.query(`SELECT c.public_ref,c.status,c.created_at,st.stage_key,st.outcome,c.source_key_snapshot,c.source_label_snapshot,c.loss_reason_key_snapshot,c.loss_reason_label_snapshot FROM assisted_sales_cases c LEFT JOIN assisted_sales_pipeline_stages st ON st.id=c.current_stage_id LEFT JOIN assisted_sales_case_assignment_current a ON a.case_id=c.id WHERE ${pred.join(' AND ')} ORDER BY ${order},c.id LIMIT 100`,vals)).rows;
          result={status:200,payload:{ok:true,viewRef:view.public_ref,rows:rows.map(r=>({caseRef:r.public_ref,status:r.status,createdAt:r.created_at,stage:r.stage_key||null,outcome:r.outcome||null,source:r.source_key_snapshot?{key:r.source_key_snapshot,label:r.source_label_snapshot}:null,lossReason:r.loss_reason_key_snapshot?{key:r.loss_reason_key_snapshot,label:r.loss_reason_label_snapshot}:null}))}};
        }else result={status:200,payload:{ok:true,view:{publicRef:view.public_ref,visibility:view.visibility,displayName:view.display_name,filters:view.filter_config,sortKey:view.sort_key,groupKey:view.group_key}}};
      } else if(method==='GET'&&path===`${BASE}/reports/cases`){
        const s=await selectedStaff(c,req,'sales.report.read');await staff(c,req,s.organization_id,'sales.case.read');const dimension=normalize(url.searchParams.get('dimension')||'').toUpperCase(),maps={PIPELINE:'p.pipeline_key',STAGE:'st.stage_key',SOURCE:'COALESCE(c.source_key_snapshot,\'UNATTRIBUTED\')',OUTCOME:'COALESCE(st.outcome,\'OPEN\')',LOSS_REASON:'COALESCE(c.loss_reason_key_snapshot,\'UNSPECIFIED\')'};if(dimension&&!maps[dimension])throw fail('INVALID_REPORT_DIMENSION',400);
        const grouped=dimension?`,${maps[dimension]} AS dimension`:'';const group=dimension?`GROUP BY ${maps[dimension]} ORDER BY dimension`:'';
        const rows=(await c.query(`SELECT count(*)::int case_count,count(*) FILTER(WHERE st.outcome='WON')::int won_count,count(*) FILTER(WHERE st.outcome='LOST')::int lost_count,count(h.id)::int conversion_count${grouped} FROM assisted_sales_cases c LEFT JOIN assisted_sales_pipeline_stages st ON st.id=c.current_stage_id LEFT JOIN assisted_sales_pipelines p ON p.id=c.pipeline_id LEFT JOIN assisted_sales_conversion_handoffs h ON h.case_id=c.id WHERE c.organization_id=$1 ${group}`,[s.organization_id])).rows;
        const extra=(await c.query(`SELECT (SELECT count(*)::int FROM assisted_sales_prospects WHERE organization_id=$1)::int prospect_count,(SELECT count(*)::int FROM assisted_sales_activities WHERE organization_id=$1 AND lifecycle_status='SCHEDULED' AND scheduled_at>=now() AND scheduled_at<now()+interval '24 hours')::int followups_due_count,(SELECT count(*)::int FROM assisted_sales_activities WHERE organization_id=$1 AND lifecycle_status='SCHEDULED' AND scheduled_at<now())::int followups_overdue_count`,[s.organization_id])).rows[0];
        await c.query('INSERT INTO assisted_sales_report_events(organization_id,actor_user_id,actor_membership_episode_id,report_key,dimension_key) VALUES($1,$2,$3,\'CASE_COUNTS\',$4)',[s.organization_id,s.user_id,s.membership_id,dimension||null]);
        const total=rows.reduce((n,r)=>n+r.case_count,0),conversions=rows.reduce((n,r)=>n+r.conversion_count,0);result={status:200,payload:{ok:true,metricDefinitions:{caseCount:'cases currently visible under organization sales.case.read; one row per case',prospectCount:'organization prospects retained in the prospect table, all lifecycle states',followupsDueCount:'scheduled activities with scheduled_at from database now() through database now()+24 hours',followupsOverdueCount:'scheduled activities with scheduled_at before database now()',wonCount:'cases currently at a WON pipeline stage',lostCount:'cases currently at a LOST pipeline stage',conversionCount:'verified purchase handoffs; unique per case',conversionRate:'conversionCount / caseCount; 0 when caseCount=0'},caseCount:total,prospectCount:extra.prospect_count,followupsDueCount:extra.followups_due_count,followupsOverdueCount:extra.followups_overdue_count,wonCount:rows.reduce((n,r)=>n+r.won_count,0),lostCount:rows.reduce((n,r)=>n+r.lost_count,0),conversionCount:conversions,conversionRate:total?conversions/total:0,...(dimension?{dimension,groups:rows.map(r=>({key:r.dimension,caseCount:r.case_count,wonCount:r.won_count,lostCount:r.lost_count,conversionCount:r.conversion_count}))}:{})}};
      } else if (method === 'GET' && (m = path.match(new RegExp(`^${BASE}/queues/(MY_LEADS|UNASSIGNED_LEADS|MY_FOLLOWUPS|TODAY_FOLLOWUPS|OVERDUE_FOLLOWUPS)$`)))) {
        const s=await selectedStaff(c,req,'sales.case.read'), kind=m[1];
        if(kind==='MY_LEADS'||kind==='UNASSIGNED_LEADS'){
          const q=kind==='MY_LEADS'
            ? `SELECT c.public_ref,c.channel,c.status,c.created_at,st.stage_key FROM assisted_sales_cases c JOIN assisted_sales_case_assignment_current a ON a.case_id=c.id LEFT JOIN assisted_sales_pipeline_stages st ON st.id=c.current_stage_id WHERE c.organization_id=$1 AND a.membership_episode_id=$2 ORDER BY c.created_at DESC LIMIT 100`
            : `SELECT c.public_ref,c.channel,c.status,c.created_at,st.stage_key FROM assisted_sales_cases c LEFT JOIN assisted_sales_case_assignment_current a ON a.case_id=c.id LEFT JOIN organization_membership_episodes me ON me.id=a.membership_episode_id AND me.lifecycle_status='ACTIVE' AND me.effective_to IS NULL LEFT JOIN assisted_sales_pipeline_stages st ON st.id=c.current_stage_id WHERE c.organization_id=$1 AND (a.case_id IS NULL OR a.team_queue_id IS NOT NULL OR me.id IS NULL) ORDER BY c.created_at DESC LIMIT 100`;
          const rows=(await c.query(q,kind==='MY_LEADS'?[s.organization_id,s.membership_id]:[s.organization_id])).rows;
          result={status:200,payload:{ok:true,queue:kind,cases:rows.map(x=>({caseRef:x.public_ref,channel:x.channel,status:x.status,stage:x.stage_key||null,createdAt:x.created_at}))}};
        }else{
          const predicate=kind==='MY_FOLLOWUPS'?'a.lifecycle_status=\'SCHEDULED\'':kind==='TODAY_FOLLOWUPS'?"a.lifecycle_status='SCHEDULED' AND a.scheduled_at::date=CURRENT_DATE":"a.lifecycle_status='SCHEDULED' AND a.scheduled_at<now()";
          const rows=(await c.query(`SELECT a.public_ref,a.activity_type,a.scheduled_at,a.lifecycle_status,c.public_ref AS case_ref
            FROM assisted_sales_activities a JOIN assisted_sales_cases c ON c.id=a.case_id
            WHERE a.organization_id=$1 AND a.assigned_membership_episode_id=$2 AND ${predicate}
            ORDER BY a.scheduled_at NULLS LAST,a.created_at LIMIT 100`,[s.organization_id,s.membership_id])).rows;
          result={status:200,payload:{ok:true,queue:kind,activities:rows.map(x=>({activityRef:x.public_ref,caseRef:x.case_ref,type:x.activity_type,scheduledAt:x.scheduled_at,status:x.lifecycle_status}))}};
        }
      } else if (method === 'POST' && (m = path.match(new RegExp(`^${BASE}/cases/([^/]+)/conversion$`)))) {
        const a=await actor(c,req),cr=(await c.query('SELECT * FROM assisted_sales_cases WHERE public_ref=$1 FOR UPDATE',[m[1]])).rows[0];
        if(!cr)throw fail('CASE_NOT_FOUND',404);
        if(cr.customer_user_id==null)throw fail('CONVERSION_IDENTITY_UNRESOLVED',409);
        if(String(cr.customer_user_id)!==String(a.user_id))throw fail('CUSTOMER_SCOPE_DENIED',404);
        const quoteRef=normalize(body.quoteRef),purchaseRef=normalize(body.purchaseRef);
        const link=(await c.query(`SELECT h.id AS handoff_id,h.public_ref AS handoff_ref,h.quote_id AS handoff_quote_id,h.learn_purchase_id AS handoff_purchase_id,
            q.id AS requested_quote_id,l.learn_purchase_id AS requested_purchase_id
          FROM assisted_sales_purchase_links l JOIN assisted_sales_quotes q ON q.id=l.quote_id
          JOIN learn_lc_purchases p ON p.id=l.learn_purchase_id
          LEFT JOIN assisted_sales_conversion_handoffs h ON h.case_id=q.case_id
          WHERE q.public_ref=$1 AND p.ref=$2 AND q.case_id=$3 AND p.purchaser_id=$4 AND l.organization_id=$5`,[quoteRef,purchaseRef,cr.id,a.user_id,cr.organization_id])).rows[0];
        if(!link)throw fail('VERIFIED_PURCHASE_HANDOFF_REQUIRED',409);
        result=await mutate(c,a,req,'CASE_CONVERSION_HANDOFF',body,async()=>{
          if(link.handoff_id){
            if(String(link.requested_quote_id)!==String(link.handoff_quote_id)||String(link.requested_purchase_id)!==String(link.handoff_purchase_id))throw fail('CASE_ALREADY_CONVERTED',409);
            return {status:200,payload:{ok:true,handoffRef:link.handoff_ref,quoteRef,purchaseRef,replayed:true}};
          }
          const row=(await c.query(`INSERT INTO assisted_sales_conversion_handoffs(organization_id,case_id,quote_id,purchase_link_id,learn_purchase_id,customer_user_id)
            SELECT $1,$2,q.id,l.id,l.learn_purchase_id,$3 FROM assisted_sales_quotes q JOIN assisted_sales_purchase_links l ON l.quote_id=q.id
            JOIN learn_lc_purchases p ON p.id=l.learn_purchase_id WHERE q.public_ref=$4 AND p.ref=$5 AND q.case_id=$2
            RETURNING public_ref`,[cr.organization_id,cr.id,a.user_id,quoteRef,purchaseRef])).rows[0];
          if(!row)throw fail('VERIFIED_PURCHASE_HANDOFF_REQUIRED',409);
          return {status:201,payload:{ok:true,handoffRef:row.public_ref,quoteRef,purchaseRef,replayed:false}};
        });
      } else {
        throw fail('ROUTE_NOT_FOUND',404);
      }
      await c.query('COMMIT'); inTx=false; return reply(res,result.status,result.payload);
    } catch (e) {
      if(inTx) await c.query('ROLLBACK').catch(()=>{});
      let status=e.status||503, code=e.code||'ASSISTED_SALES_SLICE2_UNAVAILABLE';
      if(!e.status&&['23514','23505','23503','23502'].includes(e.code)){status=409;code='ASSISTED_SALES_CONFLICT';}
      if(!e.status&&['22P02','22003'].includes(e.code)){status=400;code='INVALID_INPUT';}
      if(!e.status&&['40001','40P01'].includes(e.code)){status=409;code='RETRY_REQUIRED';}
      if(status>=500)console.error('ASSISTED_SALES_SLICE2_ERROR',code);
      return reply(res,status,{ok:false,code});
    } finally { c.release(); }
  }
  return { handle };
}

module.exports = { createAssistedSalesSlice2 };
