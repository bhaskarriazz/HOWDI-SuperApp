'use strict';
const { mayAct: __mayAct } = require('./account-status.cjs');
// Batch 6 — customer-to-Admin bridge. Authenticated customers submit Boost requests and SmartView reports into the
// queues the Admin services already review, and read back their own genuine status. Read-only plan discovery.
//   GET  /api/v8/boost/eligibility
//   POST /api/v8/boost/requests                 {type, name, headline?, sub?, target?, declares?:[Claims|Minors|Health|Finance|Adult]}
//   GET  /api/v8/boost/requests                 (own)            GET /api/v8/boost/requests/BST-n  (own)
//   POST /api/v8/boost/requests/BST-n/resubmit  (only after Admin asked for changes)
//   POST /api/v8/boost/requests/BST-n/withdraw  (own pending / changes-needed / approved-not-active request; frees the target)
//   POST /api/v8/smartview/reports              {url, note?}
//   GET  /api/v8/smartview/reports              (own)            GET /api/v8/smartview/reports/RPT-n (own)
//   GET  /api/v8/subscriptions/plans            (read-only; no billing, checkout or entitlements)
// Identity is the bearer session only: any user/organization/actor field in the body or query is ignored. Prices, payment
// collection and paid promotion stay disabled; SmartView enforcement stays disabled. Admin identities are never exposed.
const { parseHost } = require('./admin-services.cjs');

const TYPES = ['Post', 'Profile', 'Vibe', 'Store'];
const FLAGS = ['Claims', 'Minors', 'Health', 'Finance', 'Adult'];
const OFFICIAL = new Set(['howdi.in', 'www.howdi.in']);
const MAX_ACTIVE = 3, MAX_PER_DAY = 10, MAX_REPORTS_PER_DAY = 5, MAX_OPEN_REPORTS = 20;
const PRIV = /^(localhost|.*\.local|.*\.internal)$|^\[?::1\]?$|^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const AUTO_FLAGS = [
  ['Claims', /\b(guaranteed?|100\s?%|risk[- ]free|best in (the )?(world|india)|no\.? ?1|#1|miracle|instant results?)\b/i],
  ['Health', /\b(cure|cures|treats?|diabet|cancer|weight loss|immunity|covid|medicine)\b/i],
  ['Finance', /\b(loan|invest(ment)?|returns?|double your|earn ₹|crypto|trading|insurance)\b/i],
  ['Minors', /\b(kids?|child(ren)?|school|students?|under ?18|minors?)\b/i],
  ['Adult', /\b(adult|18\+|casino|betting|gambl)/i],
];
const GOALS = ['reach', 'visits', 'msgs', 'store', 'followers'];
const BANNED_TARGETING = /relig|caste|health|politic|party|hindu|muslim|christian|sikh|jain|disab|cancer|diabet|\bhiv\b|pregnan|sexual|lgbt/i;
const BOOST_LABEL = { pending: 'In review', approved: 'Approved', changes_requested: 'Changes needed', rejected: 'Not approved', paused: 'Paused', stopped: 'Closed' };
const REPORT_LABEL = { open: 'In review', blocked: 'Blocked', dismissed: 'Reviewed — no action needed' };

function createCustomerBridge({ pool, sendJSON, getBody, getSessionUserFromRequest, env = process.env, fetchImpl = globalThis.fetch }) {
  const deps = { pool, sendJSON, getBody, getSessionUserFromRequest, env, fetchImpl };
  const sandboxCheckout = require('./sandbox-checkout.cjs').createSandboxCheckout(deps);
  const moveMaps = require('./move-maps.cjs').createMoveMaps(deps);
  async function initializePreviews() {
    // An unprovisioned optional preview must not interrupt existing bridge initialization.
    await sandboxCheckout.initialize().catch(() => false);
    await moveMaps.initialize().catch(() => false);
  }
  const WRITES_PER_MIN = Math.max(5, parseInt(env.HOWDI_CUSTOMER_WRITES_PER_MIN || '12', 10) || 12);
  const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const err = (res, status, code, message, extra) => sendJSON(res, status, { status: 'error', code, message, ...(extra || {}) });
  const ok = (res, body, status = 200) => { res.setHeader('Cache-Control', 'no-store'); sendJSON(res, status, { status: 'success', ...body }); };
  const dayStart = () => { const t = new Date(Date.now() + 5.5 * 3600000); t.setUTCHours(0, 0, 0, 0); return new Date(t.getTime() - 5.5 * 3600000); };
  const hits = new Map(); // in-process burst limiter per user (the DB daily limits are the durable ones)
  const burst = (uid) => { const now = Date.now(); const a = (hits.get(uid) || []).filter((x) => now - x < 60000); a.push(now); hits.set(uid, a); if (hits.size > 5000) hits.clear(); return a.length > WRITES_PER_MIN; };

  async function ensureSchema() {
    await initializePreviews();
    await pool.query(`ALTER TABLE howdi_boost_requests ADD COLUMN IF NOT EXISTS submitted_by BIGINT`);
    await pool.query(`ALTER TABLE howdi_boost_requests ADD COLUMN IF NOT EXISTS target_key VARCHAR(80)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS howdi_boost_submitter_idx ON howdi_boost_requests(submitted_by, submitted_at DESC)`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS howdi_boost_one_active_uq ON howdi_boost_requests(submitted_by, boost_type, target_key) WHERE submitted_by IS NOT NULL AND status IN ('pending','approved','changes_requested','paused')`);
    await pool.query(`ALTER TABLE howdi_sv_reports ADD COLUMN IF NOT EXISTS reporter_user_id BIGINT`);
    await pool.query(`CREATE INDEX IF NOT EXISTS howdi_sv_reporter_idx ON howdi_sv_reports(reporter_user_id, created_at DESC)`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS howdi_sv_one_open_uq ON howdi_sv_reports(reporter_user_id, domain) WHERE reporter_user_id IS NOT NULL AND status='open'`);
  }

  // ---- ownership: the target must belong to the signed-in user
  async function ownTarget(u, type, target) {
    const uid = Number(u.id);
    if (type === 'Profile') {
      const r = (await pool.query(`SELECT 1 FROM howdi_connect_profiles WHERE user_id=$1`, [uid])).rows[0];
      return r ? { key: 'profile', label: 'Your profile' } : { code: 'NOT_ELIGIBLE', message: 'Set up your HOWDI Connect profile before boosting it.' };
    }
    if (type === 'Post') {
      const id = /^\d{1,15}$/.test(String(target || '')) ? String(target) : null;
      if (!id) return { code: 'TARGET_REQUIRED', message: 'Choose which of your posts to boost.' };
      const r = (await pool.query(`SELECT visibility FROM howdi_community_posts WHERE id=$1 AND user_id=$2`, [id, uid])).rows[0];
      if (!r) return { code: 'TARGET_NOT_FOUND', message: 'That post was not found on your account.', http: 404 };
      return { key: 'post:' + id, label: 'Your post' };
    }
    if (type === 'Vibe') {
      const code = clean(target, 40);
      if (!/^[A-Za-z0-9_-]{3,40}$/.test(code)) return { code: 'TARGET_REQUIRED', message: 'Choose which of your Vibes to boost.' };
      const r = (await pool.query(`SELECT status, visibility FROM vibes WHERE vibe_code=$1 AND creator_user_id=$2`, [code, String(uid)])).rows[0];
      if (!r) return { code: 'TARGET_NOT_FOUND', message: 'That Vibe was not found on your account.', http: 404 };
      if (String(r.status).toLowerCase() !== 'published' || String(r.visibility).toLowerCase() !== 'public') return { code: 'NOT_ELIGIBLE', message: 'Only published, public Vibes can be boosted.' };
      return { key: 'vibe:' + code, label: 'Your Vibe' };
    }
    if (type === 'Store') {
      if (!u.identity_uuid) return { code: 'NOT_ELIGIBLE', message: 'You do not have a store to boost.' };
      const r = (await pool.query(`SELECT business_status FROM howdi_shop_seller_profiles_v162c WHERE seller_user_id=$1`, [u.identity_uuid]).catch(() => ({ rows: [] }))).rows[0];
      if (!r || String(r.business_status).toUpperCase() !== 'ACTIVE') return { code: 'NOT_ELIGIBLE', message: 'You do not have an active store to boost.' };
      return { key: 'store', label: 'Your store' };
    }
    return { code: 'INVALID_TYPE', message: 'Unsupported boost type.' };
  }
  async function eligibleTypes(u) {
    const out = [];
    for (const type of TYPES) {
      let eligible = false, note = null;
      if (type === 'Profile') eligible = !!(await pool.query(`SELECT 1 FROM howdi_connect_profiles WHERE user_id=$1`, [u.id])).rows[0];
      else if (type === 'Post') eligible = !!(await pool.query(`SELECT 1 FROM howdi_community_posts WHERE user_id=$1 LIMIT 1`, [u.id])).rows[0];
      else if (type === 'Vibe') eligible = !!(await pool.query(`SELECT 1 FROM vibes WHERE creator_user_id=$1 AND lower(status)='published' LIMIT 1`, [String(u.id)])).rows[0];
      else if (u.identity_uuid) eligible = !!(await pool.query(`SELECT 1 FROM howdi_shop_seller_profiles_v162c WHERE seller_user_id=$1 AND upper(business_status)='ACTIVE'`, [u.identity_uuid]).catch(() => ({ rows: [] }))).rows[0];
      if (!eligible) note = type === 'Store' ? 'Needs an active store.' : `Needs a ${type === 'Profile' ? 'Connect profile' : type === 'Post' ? 'post' : 'published Vibe'}.`;
      out.push({ type, eligible, note });
    }
    return out;
  }

  const boostDto = async (r) => {
    const ev = (await pool.query(`SELECT at,action,to_status,reason FROM howdi_boost_events WHERE code=$1 ORDER BY id`, [r.code])).rows;
    return {
      code: r.code, type: r.boost_type, name: r.name, status: r.status, status_label: BOOST_LABEL[r.status] || r.status,
      headline: r.creative && r.creative.headline || null, sub: r.creative && r.creative.sub || null, target_type: r.creative && r.creative.target_type || r.boost_type, preferences: r.creative && r.creative.prefs || null,
      flags: r.flags, submitted_at: r.submitted_at, decided_at: r.decided_at,
      message_from_review: ['changes_requested', 'rejected'].includes(r.status) ? (r.decision_reason || null) : null,
      can_resubmit: r.status === 'changes_requested',
      can_withdraw: ['pending', 'changes_requested', 'approved'].includes(r.status),
      promotion_active: false, paid_promotion: 'not_available', price: null,
      note: r.status === 'approved' ? 'Your creative is approved. Paid promotion is not available yet, so nothing is running and nothing was charged.' : null,
      timeline: ev.map((e) => ({ at: e.at, event: ({ submit: 'Submitted', resubmit: 'Resubmitted', approve: 'Approved', request_changes: 'Changes requested', reject: 'Not approved', pause: 'Paused', resume: 'Resumed', stop: 'Stopped', withdraw: 'Withdrawn by you' })[e.action] || e.action })),
    };
  };
  const derive = (text, declared) => {
    const set = new Set(declared); for (const [f, re] of AUTO_FLAGS) if (re.test(text)) set.add(f);
    return FLAGS.filter((f) => set.has(f));
  };
  function readCopy(b) {
    const name = clean(b.name, 80), headline = clean(b.headline, 90), sub = clean(b.sub, 160);
    if (name.length < 3) return { error: ['INVALID_INPUT', 'Give the boost a name of at least 3 characters.'] };
    if (/https?:\/\/|www\./i.test(name + ' ' + headline + ' ' + sub)) return { error: ['LINKS_NOT_ALLOWED', 'Links are not allowed in boost text.'] };
    return { name, headline, sub };
  }
  // Optional audience/goal/duration preferences chosen in the wizard. Stored for the reviewer; they set no price and start nothing.
  function readPrefs(raw) {
    if (raw == null) return { value: null };
    if (typeof raw !== 'object' || Array.isArray(raw)) return { error: ['INVALID_PREFERENCES', 'Audience settings are not valid.'] };
    const list = (a, max, len) => (Array.isArray(a) ? a : []).map((x) => clean(x, len)).filter(Boolean).slice(0, max);
    const out = {
      goal: GOALS.includes(raw.goal) ? raw.goal : null,
      days: [3, 7, 14].includes(Number(raw.days)) ? Number(raw.days) : null,
      mode: raw.mode === 'auto' ? 'auto' : 'custom',
      locations: list(raw.locations, 5, 30), interests: list(raw.interests, 8, 30),
      radius_km: Math.min(50, Math.max(1, parseInt(raw.radius_km, 10) || 15)),
      age_min: Math.min(65, Math.max(13, parseInt(raw.age_min, 10) || 18)), age_max: Math.min(65, Math.max(13, parseInt(raw.age_max, 10) || 45)),
    };
    if (out.age_min > out.age_max) return { error: ['INVALID_PREFERENCES', 'The minimum age is above the maximum age.'] };
    if ([...out.interests, ...out.locations].some((x) => BANNED_TARGETING.test(x))) return { error: ['PROHIBITED_TARGETING', 'HOWDI never targets by religion, caste, health or politics.'] };
    return { value: out };
  }
  const declared = (b) => (Array.isArray(b.declares) ? b.declares : []).filter((f) => FLAGS.includes(f));

  async function handle(req, res, url) {
    if (await sandboxCheckout.handle(req, res, url)) return true;
    if (await moveMaps.handle(req, res, url)) return true;
    const p = url.pathname.replace(/\/+$/, '');
    if (!(p.startsWith('/api/v8/boost/') || p === '/api/v8/boost' || p.startsWith('/api/v8/smartview/') || p === '/api/v8/subscriptions/plans')) return false;
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' }); res.end(); return true; }
    let u = null; try { u = await getSessionUserFromRequest(req); } catch { u = null; }
    const uid = Number(u && u.id);
    if (!__mayAct(u) || !Number.isSafeInteger(uid) || uid <= 0) { err(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to continue.'); return true; }
    const m = req.method;
    try {
      // ---------- plans (read-only)
      if (p === '/api/v8/subscriptions/plans') {
        if (m !== 'GET') { err(res, 405, 'METHOD_NOT_ALLOWED', 'Plans are read-only.'); return true; }
        const plans = (await pool.query(`SELECT slug,name,price_label FROM howdi_sub_plans ORDER BY sort`)).rows;
        const feats = (await pool.query(`SELECT key,label FROM howdi_sub_features ORDER BY sort`)).rows;
        const mx = (await pool.query(`SELECT plan,feature,value FROM howdi_sub_matrix`)).rows;
        ok(res, {
          billing: { available: false, note: 'Plans cannot be bought yet. This is for information only.' },
          plans: plans.map((x) => ({ slug: x.slug, name: x.name, price: x.slug === 'free' ? x.price_label : null, price_status: x.slug === 'free' ? 'free' : 'not_announced' })),
          features: feats.map((f) => ({ key: f.key, label: f.label, always_free: f.key === 'learn_earn',
            cells: plans.map((pl) => { const v = (mx.find((z) => z.plan === pl.slug && z.feature === f.key) || { value: 0 }).value; return { plan: pl.slug, access: v === 2 ? 'always_included' : v === 1 ? 'included' : 'not_included' }; }) })),
        });
        return true;
      }
      // ---------- boost
      if (p === '/api/v8/boost/eligibility' && m === 'GET') { ok(res, { types: await eligibleTypes(u), limits: { active_requests: MAX_ACTIVE, per_day: MAX_PER_DAY }, payments: { available: false, note: 'Paid promotion is not available yet. Requests are reviewed, but nothing is charged or run.' } }); return true; }
      if (p === '/api/v8/boost/requests' && m === 'GET') {
        const rows = (await pool.query(`SELECT * FROM howdi_boost_requests WHERE submitted_by=$1 ORDER BY submitted_at DESC LIMIT 50`, [uid])).rows;
        ok(res, { requests: await Promise.all(rows.map(boostDto)) }); return true;
      }
      if (p === '/api/v8/boost/requests' && m === 'POST') {
        if (burst(uid)) { err(res, 429, 'TOO_MANY_REQUESTS', 'Slow down a little and try again in a minute.'); return true; }
        const b = await getBody(req);
        const type = clean(b.type, 10); if (!TYPES.includes(type)) { err(res, 400, 'INVALID_TYPE', 'Choose Post, Profile, Vibe or Store.'); return true; }
        const copy = readCopy(b); if (copy.error) { err(res, 400, copy.error[0], copy.error[1]); return true; }
        const tg = await ownTarget(u, type, b.target); if (tg.code) { err(res, tg.http || (tg.code === 'NOT_ELIGIBLE' ? 403 : 400), tg.code, tg.message); return true; }
        const active = (await pool.query(`SELECT COUNT(*)::int n FROM howdi_boost_requests WHERE submitted_by=$1 AND status IN ('pending','changes_requested')`, [uid])).rows[0].n;
        if (active >= MAX_ACTIVE) { err(res, 429, 'TOO_MANY_OPEN', `You can have ${MAX_ACTIVE} requests in review at once.`); return true; }
        const today = (await pool.query(`SELECT COUNT(*)::int n FROM howdi_boost_requests WHERE submitted_by=$1 AND submitted_at>=$2`, [uid, dayStart()])).rows[0].n;
        if (today >= MAX_PER_DAY) { err(res, 429, 'DAILY_LIMIT', 'Daily request limit reached. Try again tomorrow.'); return true; }
        const pf = readPrefs(b.preferences); if (pf.error) { err(res, 400, pf.error[0], pf.error[1]); return true; }
        const flags = derive(`${copy.name} ${copy.headline} ${copy.sub}`, declared(b));
        const creative = { kicker: 'SPONSORED', headline: copy.headline, sub: copy.sub, target_type: type, target_label: tg.label, ...(pf.value ? { prefs: pf.value } : {}) };
        let row;
        try {
          row = (await pool.query(`INSERT INTO howdi_boost_requests(name,owner_label,owner_ref,boost_type,flags,creative,submitted_by,target_key) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8) RETURNING *`,
            [copy.name, clean(u.full_name, 120) || 'HOWDI member', 'user:' + uid, type, flags, JSON.stringify(creative), uid, tg.key])).rows[0];
        } catch (e) {
          if (e && e.code === '23505') { const ex = (await pool.query(`SELECT code FROM howdi_boost_requests WHERE submitted_by=$1 AND boost_type=$2 AND target_key=$3 AND status IN ('pending','approved','changes_requested','paused')`, [uid, type, tg.key])).rows[0]; err(res, 409, 'DUPLICATE_REQUEST', 'You already have an active request for this.', { existing: ex && ex.code }); return true; }
          throw e;
        }
        await pool.query(`INSERT INTO howdi_boost_events(code,actor,action,from_status,to_status) VALUES($1,'customer','submit',NULL,'pending')`, [row.code]);
        ok(res, { request: await boostDto(row) }, 201); return true;
      }
      const bm = p.match(/^\/api\/v8\/boost\/requests\/(BST-\d{1,8})(?:\/(resubmit|withdraw))?$/);
      if (bm) {
        const row = (await pool.query(`SELECT * FROM howdi_boost_requests WHERE code=$1 AND submitted_by=$2`, [bm[1], uid])).rows[0];
        if (!row) { err(res, 404, 'NOT_FOUND', 'Request not found.'); return true; } // another user's code is indistinguishable from a missing one
        if (!bm[2] && m === 'GET') { ok(res, { request: await boostDto(row) }); return true; }
        if (bm[2] === 'resubmit' && m === 'POST') {
          if (burst(uid)) { err(res, 429, 'TOO_MANY_REQUESTS', 'Slow down a little and try again in a minute.'); return true; }
          const b = await getBody(req); const copy = readCopy(b); if (copy.error) { err(res, 400, copy.error[0], copy.error[1]); return true; }
          if (row.status !== 'changes_requested') { err(res, 409, 'INVALID_STATE', 'This request is not waiting for changes.'); return true; }
          const targetKey = String(row.target_key || '');
          const targetRef = ['Post', 'Vibe'].includes(row.boost_type) ? targetKey.slice(row.boost_type.length + 1) : null;
          const target = await ownTarget(u, row.boost_type, targetRef);
          if (target.code || target.key !== targetKey) {
            err(res, 409, 'BOOST_TARGET_UNAVAILABLE', 'The original target is no longer eligible for review.'); return true;
          }
          const flags = derive(`${copy.name} ${copy.headline} ${copy.sub}`, declared(b));
          const creative = { ...(row.creative || {}), headline: copy.headline, sub: copy.sub };
          if (Object.hasOwn(b, 'preferences')) {
            const pf = readPrefs(b.preferences);
            if (pf.error) { err(res, 400, pf.error[0], pf.error[1]); return true; }
            if (pf.value) creative.prefs = pf.value;
            else delete creative.prefs;
          }
          const r = await pool.query(`WITH updated AS (
            UPDATE howdi_boost_requests SET name=$2, flags=$3, creative=$4::jsonb, status='pending',
              decided_at=NULL, decided_by=NULL, decision_reason=NULL, updated_at=NOW()
            WHERE code=$1 AND submitted_by=$5 AND status='changes_requested' AND target_key=$6 RETURNING *
          ), event AS (
            INSERT INTO howdi_boost_events(code,actor,action,from_status,to_status)
              SELECT code,'customer','resubmit','changes_requested','pending' FROM updated RETURNING code
          )
          SELECT updated.* FROM updated JOIN event USING (code)`, [row.code, copy.name, flags, JSON.stringify(creative), uid, targetKey]);
          if (!r.rows[0]) { err(res, 409, 'INVALID_STATE', 'This request is not waiting for changes.'); return true; }
          ok(res, { request: await boostDto(r.rows[0]) }); return true;
        }
        if (bm[2] === 'withdraw' && m === 'POST') {
          if (burst(uid)) { err(res, 429, 'TOO_MANY_REQUESTS', 'Slow down a little and try again in a minute.'); return true; }
          const r = await pool.query(`UPDATE howdi_boost_requests SET status='stopped',updated_at=NOW() WHERE code=$1 AND submitted_by=$2 AND status IN ('pending','changes_requested','approved') RETURNING *`, [row.code, uid]);
          if (!r.rows[0]) { err(res, 409, 'INVALID_STATE', 'This request can no longer be withdrawn.'); return true; }
          await pool.query(`INSERT INTO howdi_boost_events(code,actor,action,from_status,to_status) VALUES($1,'customer','withdraw',$2,'stopped')`, [row.code, row.status]);
          ok(res, { request: await boostDto(r.rows[0]) }); return true;
        }
        err(res, 405, 'METHOD_NOT_ALLOWED', 'Not supported.'); return true;
      }
      // ---------- SmartView reports
      const reportDto = (r) => ({ code: r.code, domain: r.domain, note: r.quote, status: r.status, status_label: REPORT_LABEL[r.status] || r.status, submitted_at: r.created_at, resolved_at: r.decided_at, enforcement: false });
      if (p === '/api/v8/smartview/reports' && m === 'GET') {
        const rows = (await pool.query(`SELECT code,domain,quote,status,created_at,decided_at FROM howdi_sv_reports WHERE reporter_user_id=$1 ORDER BY id DESC LIMIT 50`, [uid])).rows;
        ok(res, { reports: rows.map(reportDto), enforcement: { active: false, note: 'SmartView link blocking is not switched on yet. Reports are reviewed by the HOWDI team.' } }); return true;
      }
      if (p === '/api/v8/smartview/reports' && m === 'POST') {
        if (burst(uid)) { err(res, 429, 'TOO_MANY_REQUESTS', 'Slow down a little and try again in a minute.'); return true; }
        const b = await getBody(req);
        const host = parseHost(b.url);
        if (!host || !/^(?=.{4,253}$)([a-z0-9-]{1,63}\.)+[a-z][a-z0-9-]{1,62}$/.test(host)) { err(res, 400, 'INVALID_URL', 'Enter a web link that starts with http:// or https://.'); return true; }
        if (PRIV.test(host)) { err(res, 400, 'INVALID_URL', 'That address is not a public website.'); return true; }
        if (OFFICIAL.has(host) || host.endsWith('.howdi.in')) { err(res, 400, 'OFFICIAL_DOMAIN', 'That is an official HOWDI address.'); return true; }
        const note = clean(b.note, 200);
        const bl = (await pool.query(`SELECT 1 FROM howdi_sv_blocklist WHERE removed_at IS NULL AND ($1=domain OR $1 LIKE '%.'||domain)`, [host])).rows[0];
        if (bl) { ok(res, { already_blocked: true, message: 'Thanks — this site is already on the block list.' }); return true; }
        const open = (await pool.query(`SELECT COUNT(*)::int n FROM howdi_sv_reports WHERE reporter_user_id=$1 AND status='open'`, [uid])).rows[0].n;
        if (open >= MAX_OPEN_REPORTS) { err(res, 429, 'TOO_MANY_OPEN', 'You have many reports still in review. Please wait for them to be reviewed.'); return true; }
        const today = (await pool.query(`SELECT COUNT(*)::int n FROM howdi_sv_reports WHERE reporter_user_id=$1 AND created_at>=$2`, [uid, dayStart()])).rows[0].n;
        if (today >= MAX_REPORTS_PER_DAY) { err(res, 429, 'DAILY_LIMIT', 'Daily report limit reached. Try again tomorrow.'); return true; }
        let row;
        try { row = (await pool.query(`INSERT INTO howdi_sv_reports(domain,quote,reporter_label,reporter_user_id) VALUES($1,$2,$3,$4) RETURNING code,domain,quote,status,created_at,decided_at`, [host, note || null, 'Member', uid])).rows[0]; }
        catch (e) { if (e && e.code === '23505') { const ex = (await pool.query(`SELECT code FROM howdi_sv_reports WHERE reporter_user_id=$1 AND domain=$2 AND status='open'`, [uid, host])).rows[0]; err(res, 409, 'DUPLICATE_REPORT', 'You already reported this site and it is still being reviewed.', { existing: ex && ex.code }); return true; } throw e; }
        ok(res, { report: reportDto(row), enforcement: false }, 201); return true;
      }
      const rm = p.match(/^\/api\/v8\/smartview\/reports\/(RPT-\d{1,8})$/);
      if (rm && m === 'GET') {
        const r = (await pool.query(`SELECT code,domain,quote,status,created_at,decided_at FROM howdi_sv_reports WHERE code=$1 AND reporter_user_id=$2`, [rm[1], uid])).rows[0];
        if (!r) { err(res, 404, 'NOT_FOUND', 'Report not found.'); return true; }
        ok(res, { report: reportDto(r) }); return true;
      }
      err(res, 404, 'NOT_FOUND', 'Not found.'); return true;
    } catch (e) {
      console.error('[Customer bridge]', e && e.message);
      if (!res.headersSent) err(res, 500, 'SERVER_ERROR', 'Something went wrong. Please try again.');
      return true;
    }
  }
  return { ensureSchema, initializePreviews, handle };
}
module.exports = { createCustomerBridge };
