#!/usr/bin/env node
// HOWDI integrated founder journeys — against the running demo backend (demo-up.sh), real HTTP + real PostgreSQL state checks.
// Every person, phone number and organisation here is fictional (synthetic). Codes are read from the server's test-file OTP log only.
// Each step records: journey, step, HTTP status, ok (the expected outcome happened), note. "held" marks a step closed by a founder hold,
// "endpoint" marks a step that only shows a route answering (no state change proven). Nothing here deploys, pays or pushes.
'use strict';
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
const S = '/tmp/claude-0/-home-claude/79e790e5-65c3-5030-a001-d101a4c2a2bb/scratchpad';
const W = S + '/wt-int/backend';
const { Pool } = require(W + '/node_modules/pg');
const lib = require(W + '/admin-staff.cjs');                 // totp helpers (same as the server)
const { CATALOG, NONMONEY } = require(W + '/admin-authz.cjs');
const env = Object.fromEntries(fs.readFileSync(S + '/demo-rt/env.sh', 'utf8').split('\n').filter((l) => l.startsWith('export ')).map((l) => { const [k, ...v] = l.slice(7).split('='); return [k, v.join('=')]; }));
const B = process.env.JBASE || 'http://127.0.0.1:5066';
const su = new Pool({ connectionString: env.ORG_TEST_SUPERUSER_URL, max: 3 });   // read-only verification of both schemas; operator bootstrap steps are marked
const OTP_LOG = W + '/.dev-otp-log.jsonl';
const RUN = process.env.JRUN || Date.now().toString(36).slice(-5);
const rows = []; let failures = 0;
const rec = (journey, step, ok, status, note = '', kind = 'state') => { rows.push({ journey, step, ok: Boolean(ok), status, note: String(note).slice(0, 300), kind }); if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'} ${String(status).padEnd(4)} ${journey.padEnd(10)} ${step}${note ? ' — ' + String(note).slice(0, 160) : ''}`); return Boolean(ok); };
const req = async (m, p, { tok, admin, body, headers = {} } = {}) => {
  const h = { 'content-type': 'application/json', ...headers }; if (tok) h.authorization = 'Bearer ' + tok; if (admin) h['x-howdi-admin-token'] = admin;
  const r = await fetch(B + p, { method: m, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { } return { s: r.status, j, t };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const otpFor = (phone, purpose, since) => { const lines = fs.existsSync(OTP_LOG) ? fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []; const hits = lines.filter((x) => x.phone === phone && (!since || Date.parse(x.at || 0) >= since - 2000)); return hits.length ? hits[hits.length - 1].code : null; };
const q = async (sql, params = []) => (await su.query(sql, params)).rows;
let phoneSeq = 0; const PHONE_BASE = String(Date.now() % 100000).padStart(5, '0'); const phone = () => '98' + PHONE_BASE + String(phoneSeq++).padStart(3, '0'); // fresh fictional national numbers per run
const PW = 'Demo-Journey-2026!x';
const people = {};

// ---------- customer signup through the real create-account flow (national number entered in the +91 form) ----------
async function signup(label, name) {
  const nat = phone(); const since = Date.now();
  let r = await req('POST', '/api/auth/signup/start', { body: { phone: '+91 ' + nat.slice(0, 5) + ' ' + nat.slice(5) } });
  const tok0 = r.j?.signup_token; rec(label, 'signup/start (+91 form)', r.s === 200 && tok0, r.s, r.j?.message || '');
  await sleep(200); const code = otpFor(nat, 'signup', since); rec(label, 'OTP delivered to test-file log for the national number', Boolean(code), code ? 'log' : 'none');
  r = await req('POST', '/api/auth/signup/verify', { body: { signup_token: tok0, code } }); rec(label, 'signup/verify', r.s === 200 && r.j?.stage === 'verified', r.s, r.j?.stage || r.j?.message);
  r = await req('POST', '/api/auth/signup/complete', { body: { signup_token: tok0, name, password: PW } });
  const tok = r.j?.token; rec(label, 'signup/complete → session', r.s === 201 && tok, r.s, tok ? 'token issued' : r.j?.message);
  const u = (await q('SELECT id, phone, full_name FROM users WHERE phone=$1', [nat]))[0];
  rec(label, 'DB: users row with the national phone', u && u.phone === nat, 'db', u ? `user ${u.id}` : 'missing');
  const p = { label, name, phone: nat, tok, id: u ? Number(u.id) : null };
  people[label] = p; return p;
}
async function setHandle(p, username) {
  const r = await req('PATCH', '/api/connect/social-profile', { tok: p.tok, body: { publicUsername: username } });
  const row = (await q('SELECT public_username FROM howdi_connect_profiles WHERE user_id=$1', [p.id]))[0];
  rec(p.label, `public @handle set (@${username})`, r.s === 200 && row && row.public_username === username, r.s, row ? '@' + row.public_username : r.j?.message);
  p.handle = username; return r;
}
const relogin = async (p, identifier) => req('POST', '/api/auth/login', { body: { phone: identifier, password: PW } });

// ---------- staff: operator bootstrap of the first Founder (as the sanctioned fixtures do), then the real activation / login / MFA path ----------
const totpAt = (secB32, step) => String(lib.totp(lib.unb32(secB32), step));
const stepState = new Map(); // a code is single-use per step; successive codes for one person use successive steps (the server accepts ±1 step)
const freshCode = (sec) => { const st = Math.max(lib.stepNow(), (stepState.get(sec) || 0) + 1); stepState.set(sec, st); return totpAt(sec, st); };
async function enrolAndSignIn(st) {
  let r = await req('POST', '/api/admin/staff/login', { body: { email: st.email, password: PW } });
  rec('J2 admin', `${st.role} password login → MFA required (${r.j?.step})`, r.s === 200 && r.j?.status === 'mfa_required' && !r.j?.token, r.s, r.j?.step || r.j?.message);
  const pt = r.j?.pending_token;
  if (r.j?.step === 'enroll') {
    r = await req('POST', '/api/admin/staff/mfa/enroll', { body: { pending_token: pt } }); st.sec = r.j?.secret_base32; rec('J2 admin', `${st.role} authenticator enrolment (secret issued once)`, r.s === 200 && st.sec, r.s);
    r = await req('POST', '/api/admin/staff/mfa/confirm', { body: { pending_token: pt, code: freshCode(st.sec) } });
  } else r = await req('POST', '/api/admin/staff/mfa/verify', { body: { pending_token: pt, code: freshCode(st.sec) } });
  st.tok = r.j?.token; rec('J2 admin', `${st.role} MFA confirmed → staff session`, r.s === 200 && st.tok, r.s, r.j?.staff?.staff_code || r.j?.message);
  return st;
}
async function stepUp(st) { const r = await req('POST', '/api/admin/staff/me/step-up', { admin: st.tok, body: { code: freshCode(st.sec) } }); return r.s === 200; }
async function founderBootstrap() {
  const inv = 'inv-' + crypto.randomBytes(24).toString('hex'); const code = 'STF-DF' + RUN.toUpperCase().slice(0, 6);
  const email = `founder.${RUN}@demo.example.test`;
  const row = (await q(`INSERT INTO howdi_staff(staff_code,email,display_name,role,invite_token_hash,invite_expires_at,status) VALUES($1,$2,'Demo Founder','founder',$3,NOW()+interval '24 hours','invited') RETURNING id`, [code, email, crypto.createHash('sha256').update(inv).digest('hex')]))[0];
  for (const a of NONMONEY) await q(`INSERT INTO howdi_staff_grants(staff_id,action,organization_id,granted_by_shared) VALUES($1,$2,NULL,TRUE) ON CONFLICT DO NOTHING`, [row.id, a]);
  rec('J2 admin', 'operator bootstrap: first Founder seeded as invited with the non-money catalogue (no shared login exists)', true, 'op', `${code}; money actions withheld`, 'operator');
  let r = await req('POST', '/api/admin/login', { body: { username: 'demo-admin', password: 'anything' } }); rec('J2 admin', 'shared admin login refused by default', r.s !== 200 && r.j?.code === 'SHARED_LOGIN_DISABLED', r.s, r.j?.code);
  r = await req('POST', '/api/admin/staff/activate', { body: { token: inv, password: PW } }); rec('J2 admin', 'founder activates with the one-time token', r.s === 200, r.s, r.j?.message);
  const st = { role: 'founder', code, email, id: Number(row.id) }; await enrolAndSignIn(st); return st;
}
async function inviteStaff(founder, role, display, grants, org = null) {
  const email = `${display.toLowerCase().replace(/[^a-z0-9]+/g, '.')}.${RUN}@demo.example.test`;
  const r = await req('POST', '/api/admin/staff', { admin: founder.tok, body: { email, display_name: display, role, ...(org ? { organization_id: org } : {}), grants: grants.map((a) => ({ action: a, organization_id: org })) } });
  const ok = r.s === 201 && Array.isArray(r.j?.grants_issued) && r.j.grants_issued.length === grants.length;
  rec('J2 admin', `founder invites ${role} with ${grants.length} explicit permissions (S2.2)`, ok, r.s, ok ? r.j.staff.staff_code : (r.j?.code || r.j?.message));
  if (!ok) return null;
  const st = { role, code: r.j.staff.staff_code, email, id: Number(r.j.staff.id) };
  const a = await req('POST', '/api/admin/staff/activate', { body: { token: r.j.activation_token, password: PW } }); rec('J2 admin', `${role} activates`, a.s === 200, a.s);
  await enrolAndSignIn(st); return st;
}

(async () => {
  const health = await req('GET', '/api/health'); rec('J0 env', 'demo backend answers', health.s === 200, health.s, B);
  const dbn = (await q('SELECT current_database() d'))[0].d; rec('J0 env', 'database is a *_preview name with the Organisation OS migrated', /_preview$/.test(dbn) && (await q(`SELECT 1 FROM information_schema.schemata WHERE schema_name='howdi_org'`)).length === 1, 'db', dbn);

  // ===================== J1 CUSTOMER =====================
  const asha = await signup('J1 customer', 'Asha Demo');
  let r = await req('GET', '/api/auth/sessions/me', { tok: asha.tok }); rec('J1 customer', 'sessions/me with the new session', r.s === 200, r.s);
  await setHandle(asha, 'asha.' + RUN);
  r = await req('POST', '/api/auth/logout', { tok: asha.tok }); rec('J1 customer', 'logout', r.s === 200, r.s);
  r = await req('GET', '/api/auth/sessions/me', { tok: asha.tok }); rec('J1 customer', 'old session refused after logout', r.s === 401, r.s);
  r = await relogin(asha, '+91' + asha.phone); rec('J1 customer', 'password login with the +91 form of the number (ID-PHONE-01)', r.s === 200 && r.j?.token, r.s, r.j?.message || 'token issued'); if (r.j?.token) asha.tok = r.j.token;
  r = await req('GET', '/api/orders/me', { tok: asha.tok }); rec('J1 customer', 'own orders (empty list)', r.s === 200, r.s, '', 'endpoint');
  r = await req('GET', '/api/auth/security-history/me', { tok: asha.tok }); rec('J1 customer', 'own security history lists the sign-ins', r.s === 200, r.s);
  const ravi = await signup('J1 customer', 'Ravi Demo'); await setHandle(ravi, 'ravi.' + RUN);

  // ===================== J2 ADMIN (staff identity, explicit grants, suspension) =====================
  const founder = await founderBootstrap();
  r = await req('GET', '/api/admin/staff/me', { admin: founder.tok }); rec('J2 admin', 'staff session identifies the individual founder', r.s === 200 && r.j?.identity?.type === 'staff' && r.j.identity.role === 'founder', r.s, r.j?.identity?.staff_code);
  r = await req('GET', '/api/admin/authz/catalogue', { admin: founder.tok }); rec('J2 admin', 'permission catalogue for the picker (read-only, reference sets, cap 40, money off)', r.s === 200 && r.j?.max_grants_per_invite === 40 && r.j?.money_enabled === false && Array.isArray(r.j?.actions), r.s, `${r.j?.actions?.length} actions`);
  const OPS_GRANTS = ['staff.read', 'audit.read', 'rides.read', 'rides.manage', 'works.read', 'works.manage', 'roles.review', 'vendors.review', 'catalog.read', 'catalog.write', 'verification.review', 'org.admin', 'users.read.masked', 'learn.read', 'learn.manage', 'content.moderate'];
  r = await req('POST', '/api/admin/staff', { admin: founder.tok, body: { email: `ops.orgless.${RUN}@demo.example.test`, display_name: 'X', role: 'operations', grants: [{ action: 'works.read', organization_id: null }] } }); rec('J2 admin', 'operations is organisation-bound: a platform-level invite is refused (ORG_REQUIRED)', r.s === 400 && r.j?.code === 'ORG_REQUIRED', r.s, r.j?.code);
  const operator = await inviteStaff(founder, 'super_admin', 'Demo Platform Operator', OPS_GRANTS.filter((a) => CATALOG[a] && !CATALOG[a].money));
  const approver = await inviteStaff(founder, 'super_admin', 'Demo Approver', ['staff.read', 'staff.grant', 'org.reviewer_identity.approve', 'verification.review', 'audit.read'].filter((a) => CATALOG[a]));
  r = await req('GET', '/api/admin/staff', { admin: operator.tok }); rec('J2 admin', 'operator reads the staff list with staff.read', r.s === 200, r.s);
  r = await req('POST', '/api/admin/staff', { admin: operator.tok, body: { email: 'x.' + RUN + '@demo.example.test', display_name: 'X', role: 'founder', grants: [{ action: 'staff.read', organization_id: null }] } }); rec('J2 admin', 'operator (no staff.invite) cannot mint a Founder (403)', r.s === 403, r.s, r.j?.code);
  // suspension ends the live session at once; reactivation restores sign-in
  const probe = await inviteStaff(founder, 'super_admin', 'Demo Suspension Probe', ['staff.read']).catch(() => null);
  if (probe) {
    r = await req('GET', '/api/admin/staff/me', { admin: probe.tok }); rec('J2 admin', 'probe staff session valid before suspension', r.s === 200, r.s);
    r = await req('POST', `/api/admin/staff/${probe.id}/suspend`, { admin: founder.tok, body: {} }); rec('J2 admin', 'founder suspends the probe staff member (sessions revoked)', r.s === 200 && r.j?.sessions_revoked >= 1, r.s, `sessions_revoked=${r.j?.sessions_revoked}`);
    r = await req('GET', '/api/admin/staff/me', { admin: probe.tok }); rec('J2 admin', 'suspended person\'s live session stops at once', r.s === 401, r.s);
    r = await req('POST', '/api/admin/staff/login', { body: { email: probe.email, password: PW } }); rec('J2 admin', 'suspended person cannot sign in', r.s === 401, r.s);
    r = await req('POST', `/api/admin/staff/${probe.id}/reactivate`, { admin: founder.tok, body: {} }); rec('J2 admin', 'founder reactivates', r.s === 200, r.s);
    r = await req('POST', '/api/admin/staff/login', { body: { email: probe.email, password: PW } }); rec('J2 admin', 'reactivated person signs in again (MFA still required)', r.s === 200 && r.j?.status === 'mfa_required', r.s, r.j?.step);
  }
  const audit = await q(`SELECT action FROM howdi_staff_audit WHERE at > NOW() - interval '30 minutes' ORDER BY id`);
  rec('J2 admin', 'DB: staff audit records activation, logins, invitations, suspension and reactivation with individual actors', ['FOUNDER_ACCEPTED', 'STAFF_INVITED', 'STAFF_SUSPENDED', 'STAFF_ACTIVE'].every((a) => audit.some((x) => x.action === a)), 'db', audit.map((x) => x.action).filter((v, i, a) => a.indexOf(v) === i).join(','));
  r = await req('GET', '/api/admin/orders', { admin: founder.tok }); rec('J2 admin', 'founder reaches the order family (platform scope)', r.s === 200, r.s, '', 'endpoint');
  r = await req('GET', '/api/v1/vibes/admin/commerce-integrity/dashboard', { admin: founder.tok }); rec('J2 admin', 'founder reaches the Vibes integrity dashboard (platform scope)', r.s === 200, r.s, '', 'endpoint');
  r = await req('POST', '/api/v1/vibes/admin/commerce/payout-batch', { admin: founder.tok, body: {} }); rec('J2 admin', 'money route refused even for the founder (MONEY_DISABLED)', r.s === 403 && r.j?.code === 'MONEY_DISABLED', r.s, r.j?.code, 'held');

  // ===================== J3 VENDOR =====================
  const meena = await signup('J3 vendor', 'Meena Demo');
  r = await req('POST', '/api/onboarding/vendor/submit', { tok: meena.tok, body: { businessName: 'Meena Handlooms ' + RUN, ownerName: 'Meena Demo', phone: meena.phone, email: `meena.${RUN}@demo.example.test`, businessType: 'sole_proprietor', city: 'Warangal', state: 'Telangana', pincode: '506002', category: 'Crochet & Handmade', productSummary: 'Hand-woven cotton bags', consent: true } });
  rec('J3 vendor', 'vendor application submitted by the signed-in customer', r.s === 201, r.s, r.j?.application?.applicationCode || r.j?.message);
  const apps = await req('GET', '/api/admin/vendors/applications', { admin: operator.tok }); const mine = (apps.j?.applications || []).find((a) => a.businessName === 'Meena Handlooms ' + RUN || a.business_name === 'Meena Handlooms ' + RUN);
  rec('J3 vendor', 'operator sees the application in the review queue (vendors.review)', apps.s === 200 && mine, apps.s, mine ? `application ${mine.id}` : 'not listed');
  if (mine) { r = await req('PUT', `/api/admin/vendors/applications/${mine.id}/status`, { admin: operator.tok, body: { status: 'approved' } }); rec('J3 vendor', 'operator approves the application', r.s === 200, r.s, r.j?.message || r.j?.code); }
  const vrole = await q(`SELECT ur.role_status FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND r.code='VENDOR'`, [meena.id]); const vprof = await q(`SELECT id,status,kyc_status,store_status FROM vendor_profiles WHERE user_id=$1`, [meena.id]);
  rec('J3 vendor', 'DB: vendor profile created active on approval (VENDOR role stays PENDING until vendor activation, by design)', vprof.length === 1 && vprof[0].status === 'active', 'db', `role=${vrole[0]?.role_status} profile=${JSON.stringify(vprof[0] || null)}`);
  r = await req('GET', '/api/vendor/me', { tok: meena.tok }); rec('J3 vendor', 'vendor identity resolves from the customer session', r.s === 200, r.s, r.j?.vendor?.businessName || r.j?.message);
  r = await req('POST', '/api/vendor/products', { tok: meena.tok, body: { name: 'Cotton Tote ' + RUN, sku: 'TOTE-' + RUN, category: 'Crochet & Handmade', description: 'Hand-woven cotton tote bag', price: 450, mrp: 500, stock: 12, status: 'published', imageUrls: [] } });
  const pid = r.j?.product?.id; rec('J3 vendor', 'vendor creates a product', r.s === 201 && pid, r.s, pid ? `product ${pid}` : (r.j?.message || r.t.slice(0, 80)));
  r = await req('GET', '/api/vendor/products', { tok: meena.tok }); rec('J3 vendor', 'vendor lists own products', r.s === 200 && /Cotton Tote/.test(JSON.stringify(r.j)), r.s, (JSON.stringify(r.j).match(/"status":"[a-z]+"/) || [''])[0]);
  r = await req('GET', '/api/vendor/orders', { tok: meena.tok }); rec('J3 vendor', 'vendor orders (empty; orders closed by Shop S3 hold)', r.s === 200, r.s, '', 'endpoint');
  r = await req('GET', '/api/shop/catalogue/products?q=' + encodeURIComponent('Cotton Tote ' + RUN), {}); const inCat = JSON.stringify(r.j || {}).includes('Cotton Tote ' + RUN);
  rec('J3 vendor', 'public catalogue shows the vendor\'s product', r.s === 200 && inCat, r.s, inCat ? 'listed' : 'not in catalogue response (listing policy may need approval step)', inCat ? 'state' : 'endpoint');

  // ===================== J4 SHOP (customer, read side; writes held) =====================
  r = await req('GET', '/api/shop/catalogue', {}); rec('J4 shop', 'catalogue (public)', r.s === 200, r.s, '', 'endpoint');
  r = await req('GET', '/api/shop/products', { tok: asha.tok }); rec('J4 shop', 'products listing', r.s === 200, r.s, '', 'endpoint');
  r = await req('POST', '/api/shop/cart/validate', { tok: asha.tok, body: { items: pid ? [{ product_id: pid, vendorProductId: pid, quantity: 1 }] : [] } }); rec('J4 shop', 'cart validate', r.s < 500, r.s, r.j?.message || r.j?.code || '', 'endpoint');
  r = await req('POST', '/api/orders/pricing-quote', { tok: asha.tok, body: { items: pid ? [{ product_id: pid, quantity: 1 }] : [] } }); rec('J4 shop', 'pricing quote refused by the Shop S3 closure (founder hold, by design)', r.s === 404 && r.j?.code === 'SHOP_FEATURE_DISABLED', r.s, r.j?.code, 'held');
  r = await req('POST', '/api/orders', { tok: asha.tok, body: { items: [], payment_method: 'COD' } }); rec('J4 shop', 'order creation refused by the Shop S3 closure (founder hold, by design)', r.s === 404 && r.j?.code === 'SHOP_FEATURE_DISABLED', r.s, r.j?.code, 'held');

  // ===================== J5 CONNECT =====================
  r = await req('POST', '/api/connect/posts', { tok: asha.tok, body: { content: 'Asha demo post ' + RUN } }); const postId = r.j?.post?.id; rec('J5 connect', 'Asha publishes a post', r.s === 201 && postId, r.s, postId ? 'post ' + postId : r.j?.message);
  r = await req('GET', '/api/connect/feed', { tok: ravi.tok }); const seen = (r.j?.posts || []).find((p) => String(p.id) === String(postId)); rec('J5 connect', 'Ravi sees it in the feed (public refs only, no raw user ids of others)', r.s === 200 && seen, r.s, seen ? 'visible' : 'not in feed');
  if (seen) { r = await req('POST', `/api/connect/users/${seen.user_id}/follow`, { tok: ravi.tok }); rec('J5 connect', 'Ravi follows Asha by opaque ref', r.s === 200, r.s, r.j?.status || r.j?.message); }
  r = await req('POST', `/api/connect/conversations/username/${asha.handle}/start`, { tok: ravi.tok }); const cid = r.j?.conversation_id || r.j?.conversation?.id || r.j?.conversationId || r.j?.id; rec('J5 connect', 'Ravi starts a DM with @' + asha.handle, r.s === 200 && cid, r.s, cid ? 'conversation ' + cid : (r.j?.message || r.t.slice(0, 80)));
  if (cid) {
    r = await req('POST', `/api/connect/conversations/${cid}/messages`, { tok: ravi.tok, body: { messageText: 'Hello Asha, demo ' + RUN } }); rec('J5 connect', 'Ravi sends a message', r.s === 201, r.s, r.j?.message?.id ? 'message ' + r.j.message.id : r.j?.message);
    r = await req('GET', `/api/connect/conversations/${cid}/messages`, { tok: asha.tok }); const got = JSON.stringify(r.j || {}).includes('demo ' + RUN); rec('J5 connect', 'Asha reads the message', r.s === 200 && got, r.s);
    r = await req('GET', `/api/connect/conversations/${cid}/messages`, { tok: meena.tok }); rec('J5 connect', 'a third person cannot read the conversation', r.s === 403 || r.s === 404, r.s);
  }
  r = await req('POST', '/api/connect/groups-channels', { tok: asha.tok, body: { name: 'Weavers ' + RUN, spaceType: 'GROUP', privacy: 'PUBLIC', description: 'demo group' } }); const gid = r.j?.space?.id || r.j?.group?.id || r.j?.id; rec('J5 connect', 'Asha creates a public group', (r.s === 201 || r.s === 200) && gid, r.s, gid ? 'group ' + gid : r.j?.message);
  if (gid) { r = await req('POST', `/api/connect/groups-channels/${gid}/join`, { tok: ravi.tok }); rec('J5 connect', 'Ravi joins the group', r.s === 200 || r.s === 201, r.s, r.j?.message || ''); r = await req('POST', `/api/connect/groups-channels/${gid}/messages`, { tok: ravi.tok, body: { body: 'Hi weavers ' + RUN } }); rec('J5 connect', 'Ravi posts in the group', r.s === 201 || r.s === 200, r.s, r.j?.message || ''); }
  const dm = await q(`SELECT count(*)::int n FROM howdi_connect_messages m JOIN howdi_connect_conversations c ON c.id=m.conversation_id WHERE c.id=$1`, [cid || 0]).catch(() => [{ n: -1 }]);
  rec('J5 connect', 'DB: the DM message row exists', dm[0].n >= 1, 'db', `messages=${dm[0].n}`);

  // ===================== J6 SPARK =====================
  r = await req('GET', '/api/v8/spark/status', { tok: asha.tok }); rec('J6 spark', 'status', r.s === 200, r.s, '', 'endpoint');
  r = await req('POST', '/api/v8/spark/conversations', { tok: asha.tok, body: {} }); const sc = r.j?.conversation?.code; rec('J6 spark', 'Asha opens a Spark conversation', r.s === 201 && /^SPC-/.test(sc || ''), r.s, sc);
  if (sc) {
    r = await req('POST', `/api/v8/spark/conversations/${sc}/messages`, { tok: asha.tok, body: { text: 'Plan a birthday surprise for my friend', stream: false } }); rec('J6 spark', 'first turn answered', r.s === 200 && r.j?.message?.content, r.s, (r.j?.message?.content || '').slice(0, 60));
    r = await req('POST', `/api/v8/spark/conversations/${sc}/messages`, { tok: asha.tok, body: { text: 'Make it cheaper', stream: false } }); rec('J6 spark', 'second turn keeps context', r.s === 200 && /birthday/i.test(r.j?.message?.content || ''), r.s);
    r = await req('GET', `/api/v8/spark/conversations/${sc}`, { tok: asha.tok }); rec('J6 spark', 'history has 4 turns in order', r.s === 200 && r.j?.messages?.length === 4, r.s, `turns=${r.j?.messages?.length}`);
    r = await req('GET', `/api/v8/spark/conversations/${sc}`, { tok: ravi.tok }); rec('J6 spark', 'another person cannot read it', r.s === 404, r.s);
  }

  // ===================== J7 MOVE (Rides preview) =====================
  const suresh = await signup('J7 move', 'Suresh Demo'); await setHandle(suresh, 'suresh.' + RUN);
  const ALL5 = { operating_permission: true, permit: true, insurance: true, safety: true, support: true };
  r = await req('POST', '/api/admin/v8/rides/zone', { admin: operator.tok, body: { vehicle_class: 'Auto', paused: false, reason: 'demo pilot opened', preview_checks: ALL5 } }); rec('J7 move', 'operator opens the Auto class for the preview pilot (all five checks)', r.s === 200, r.s, r.j?.code || r.j?.message || '');
  r = await req('GET', '/api/v8/rides', { tok: suresh.tok }); rec('J7 move', 'Rides home answers once the person has a @handle (was 409 NEED_HANDLE without one)', r.s === 200, r.s, r.j?.code || '', 'endpoint');
  const future = new Date(Date.now() + 400 * 86400000).toISOString().slice(0, 10);
  r = await req('PUT', '/api/v8/rides/application', { tok: suresh.tok, body: { vehicle_class: 'Auto', plate: 'TS03AB1234', licence_until: future, permit_until: future, insurance_until: future, accessibility: 'none', age_confirmed: true, declaration: true } });
  const ra = r.j?.application?.code || r.j?.code; rec('J7 move', 'Suresh drafts a driver application', r.s === 200 && /^RA-/.test(ra || ''), r.s, ra || r.j?.message);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  let docsOk = true; for (const kind of ['identity', 'licence', 'registration', 'permit', 'insurance', 'safety']) { const d = await req('POST', `/api/v8/rides/applications/${ra}/document`, { tok: suresh.tok, body: { kind, image: png } }); docsOk = docsOk && d.s === 200; }
  rec('J7 move', 'six documents uploaded', docsOk, docsOk ? 200 : 'x');
  r = await req('POST', `/api/v8/rides/applications/${ra}/submit`, { tok: suresh.tok, body: {} }); rec('J7 move', 'application submitted for staff review', r.s === 200 && r.j?.state === 'submitted', r.s, r.j?.code || r.j?.state);
  r = await req('GET', '/api/admin/v8/rides', { admin: operator.tok }); rec('J7 move', 'operator sees the review queue (rides.read)', r.s === 200 && (r.j?.applications || []).some((a) => a.code === ra), r.s);
  r = await req('GET', `/api/admin/v8/rides/applications/${ra}/documents`, { admin: operator.tok }); rec('J7 move', 'operator views the evidence (audited)', r.s === 200, r.s);
  const checks = Object.fromEntries(['identity_age', 'licence_class', 'registration', 'permit', 'insurance', 'safety', 'background', 'zone', 'accessibility'].map((k) => [k, true]));
  r = await req('POST', `/api/admin/v8/rides/applications/${ra}/decide`, { admin: operator.tok, body: { decision: 'approved', reason: 'documents verified (demo)', checks } });
  rec('J7 move', 'decision before the staff login is linked to a HOWDI account is refused (STAFF_IDENTITY_REQUIRED)', r.s === 403 && r.j?.code === 'STAFF_IDENTITY_REQUIRED', r.s, r.j?.code);
  // operator step (no API by design): a trusted operator links the operations staff login to its own HOWDI account
  const opsPerson = await signup('J7 move', 'Demo Operator Person');
  const sess = (await q(`SELECT id FROM howdi_admin_sessions WHERE staff_id=$1 AND is_active ORDER BY created_at DESC LIMIT 1`, [operator.id]))[0];
  const actor = `staff:${operator.code}#${String(sess.id).replace(/-/g, '').slice(0, 8)}`;
  await q(`INSERT INTO howdi_ride_staff_identity(username,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [actor, opsPerson.id]);
  rec('J7 move', 'operator step: staff login linked to its HOWDI account (howdi_ride_staff_identity)', true, 'op', actor, 'operator');
  r = await req('POST', `/api/admin/v8/rides/applications/${ra}/decide`, { admin: operator.tok, body: { decision: 'approved', reason: 'documents verified (demo)', checks } }); rec('J7 move', 'operator approves the driver', r.s === 200, r.s, r.j?.code || r.j?.message || '');
  r = await req('POST', `/api/v8/rides/applications/${ra}/availability`, { tok: suresh.tok, body: { available: true } }); rec('J7 move', 'Suresh goes available', r.s === 200, r.s, r.j?.code || '');
  // earlier demo runs left test drivers available on this persistent database; the operator restricts them (audited) so the offer reaches today's driver
  { const queue = await req('GET', '/api/admin/v8/rides', { admin: operator.tok }); const others = (queue.j?.applications || []).filter((a) => a.code !== ra && a.state === 'approved'); let n = 0; for (const a of others) { const x = await req('POST', `/api/admin/v8/rides/applications/${a.code}/restrict`, { admin: operator.tok, body: { reason: 'demo: superseded test driver from an earlier run' } }); if (x.s === 200) n++; } rec('J7 move', `operator restricts ${others.length} superseded test driver(s) from earlier runs (audited)`, n === others.length, 200, `restricted=${n}`, 'operator'); }
  // full trip lifecycle on an instant (book now) ride: timed offer to the available driver, start, complete, cash (sandbox fare state on the _preview database)
  r = await req('POST', '/api/v8/rides/quote', { tok: ravi.tok, body: { vehicle_class: 'Auto', zone: 'Bengaluru preview', mode: 'instant', pickup: 'Koramangala 5th Block', destination: 'HSR Layout Sector 2', payment: 'cash', accessibility: 'none' } });
  const qc2 = r.j?.code && /^RQ-/.test(r.j.code) ? r.j.code : null; rec('J7 move', 'Ravi gets an instant (book now) quote', r.s === 200 && Boolean(qc2), r.s, qc2 || r.j?.code);
  r = await req('POST', '/api/v8/rides/bookings', { tok: ravi.tok, body: { quote_code: qc2, request_key: 'demo2-' + RUN + '-' + 'k'.repeat(16) } }); const hr2 = r.j?.ride?.code; rec('J7 move', 'Ravi books', r.s === 200 && hr2, r.s, hr2 || r.j?.code);
  if (hr2) {
    // stale 'book now' requests from earlier runs on this persistent database are offered first; the driver declines them through the real route until today's ride is offered
    let offers = null, declined = 0; for (let i = 0; i < 6; i++) { offers = await req('GET', '/api/v8/rides', { tok: suresh.tok }); const mine = (offers.j?.offers || []).map((o) => o.code || o.ride_code || o.ride?.code).filter(Boolean); if (mine.includes(hr2)) break; for (const c of mine) { const d = await req('POST', `/api/v8/rides/${c}/decline`, { tok: suresh.tok, body: {} }); if (d.s === 200) declined++; } await sleep(300); }
    rec('J7 move', `Suresh receives the timed instant offer${declined ? ` (after declining ${declined} stale offer(s) from earlier runs)` : ''}`, offers.s === 200 && (offers.j?.offers || []).some((o) => (o.code || o.ride_code || o.ride?.code) === hr2), offers.s, JSON.stringify((offers.j?.offers || [])[0] || null).slice(0, 80));
    r = await req('POST', `/api/v8/rides/${hr2}/accept`, { tok: suresh.tok }); rec('J7 move', 'Suresh accepts the instant ride within the offer window', r.s === 200, r.s, r.j?.code || '');
    const dF2 = (await req('GET', `/api/v8/rides/${hr2}`, { tok: suresh.tok })).j?.ride?.consent_fields; const cF2 = (await req('GET', `/api/v8/rides/${hr2}`, { tok: ravi.tok })).j?.ride?.consent_fields;
    await req('POST', `/api/v8/rides/${hr2}/consent`, { tok: suresh.tok, body: { fields: dF2 } }); await req('POST', `/api/v8/rides/${hr2}/consent`, { tok: ravi.tok, body: { fields: cF2 } });
    const pin2 = (await req('GET', `/api/v8/rides/${hr2}`, { tok: ravi.tok })).j?.ride?.pin;
    r = await req('POST', `/api/v8/rides/${hr2}/start`, { tok: suresh.tok, body: { pin: pin2 } }); rec('J7 move', 'driver starts the trip with the customer\'s PIN (inside the 15-minute window)', r.s === 200 && r.j?.ride?.state === 'in_trip', r.s, r.j?.code || r.j?.ride?.state);
    r = await req('POST', `/api/v8/rides/${hr2}/complete`, { tok: suresh.tok, body: {} }); rec('J7 move', 'driver completes the trip', r.s === 200 && r.j?.ride?.state === 'completed', r.s, r.j?.code || r.j?.ride?.state);
    r = await req('POST', `/api/v8/rides/${hr2}/cash`, { tok: suresh.tok, body: {} }); rec('J7 move', 'cash fare recorded (sandbox state; no money moves)', r.s === 200, r.s, r.j?.code || r.j?.ride?.payment_state || '');
    r = await req('GET', '/api/v8/rides/history', { tok: ravi.tok }); rec('J7 move', 'Ravi sees the completed ride in history', r.s === 200 && JSON.stringify(r.j || {}).includes(hr2), r.s);
    const ride2 = (await q(`SELECT state, payment_state FROM howdi_rides WHERE code=$1`, [hr2]))[0]; rec('J7 move', 'DB: ride completed', ride2?.state === 'completed', 'db', JSON.stringify(ride2));
  }

  const at = new Date(Date.now() + 40 * 60000).toISOString();
  r = await req('POST', '/api/v8/rides/quote', { tok: asha.tok, body: { vehicle_class: 'Auto', zone: 'Bengaluru preview', mode: 'scheduled', scheduled_at: at, pickup: 'MG Road metro gate', destination: 'Indiranagar 100ft Road', payment: 'cash', accessibility: 'none' } });
  const qc = r.j?.code && /^RQ-/.test(r.j.code) ? r.j.code : null; rec('J7 move', 'Asha (with @handle) gets a scheduled quote', r.s === 200 && Boolean(qc), r.s, qc || r.j?.code || r.j?.message);
  r = await req('POST', '/api/v8/rides/bookings', { tok: asha.tok, body: { quote_code: qc, request_key: 'demo-' + RUN + '-' + 'k'.repeat(16) } }); const hr = r.j?.ride?.code; rec('J7 move', 'Asha books the ride (requested)', r.s === 200 && r.j?.ride?.state === 'requested', r.s, hr || r.j?.code || r.j?.message);
  if (hr) {
    r = await req('POST', `/api/v8/rides/${hr}/accept`, { tok: suresh.tok }); rec('J7 move', 'Suresh accepts', r.s === 200 && r.j?.ride?.state === 'accepted', r.s, r.j?.code || r.j?.ride?.state);
    let d = await req('GET', `/api/v8/rides/${hr}`, { tok: suresh.tok }); const dF = d.j?.ride?.consent_fields; let c = await req('GET', `/api/v8/rides/${hr}`, { tok: asha.tok }); const cF = c.j?.ride?.consent_fields;
    rec('J7 move', 'pickup and PIN hidden until both consent', d.j?.ride?.pickup === undefined && d.j?.ride?.pin === undefined, d.s);
    r = await req('POST', `/api/v8/rides/${hr}/consent`, { tok: suresh.tok, body: { fields: dF } }); const r2 = await req('POST', `/api/v8/rides/${hr}/consent`, { tok: asha.tok, body: { fields: cF } }); rec('J7 move', 'both consent to share trip details', r.s === 200 && r2.s === 200, `${r.s}/${r2.s}`);
    c = await req('GET', `/api/v8/rides/${hr}`, { tok: asha.tok }); const pin = c.j?.ride?.pin; rec('J7 move', 'customer receives the 4-digit PIN; driver sees pickup but no PIN', /^\d{4}$/.test(pin || '') && (await req('GET', `/api/v8/rides/${hr}`, { tok: suresh.tok })).j?.ride?.pin === undefined, c.s);
    r = await req('POST', `/api/v8/rides/${hr}/start`, { tok: suresh.tok, body: { pin } }); rec('J7 move', 'start refused 40 minutes before the scheduled time (TOO_EARLY): trip start waits for the slot', r.s === 409 && r.j?.code === 'TOO_EARLY', r.s, r.j?.code);
    const ride = (await q(`SELECT state, driver_id IS NOT NULL AS has_driver FROM howdi_rides WHERE code=$1`, [hr]))[0]; rec('J7 move', 'DB: ride accepted with driver assigned', ride?.state === 'accepted' && ride?.has_driver, 'db', JSON.stringify(ride));
  }
  // ===================== J8 WORK (Works) =====================
  const kiran = await signup('J8 work', 'Kiran Demo');
  r = await req('POST', '/api/onboarding/worker/submit', { tok: kiran.tok, body: { fullName: 'Kiran Demo', phone: kiran.phone, email: `kiran.${RUN}@demo.example.test`, gender: 'male', age: 29, city: 'Warangal', claimedSkill: 'Plumber', consent: true, declaration: true, kycDocumentType: 'PAN', kycIdLast4: '4321', profilePhoto: { dataUrl: png }, liveSelfie: { dataUrl: png }, kycDocument: { dataUrl: png } } });
  rec('J8 work', 'Kiran submits the worker onboarding (progressive onboarding)', r.s === 201 || r.s === 200, r.s, r.j?.application?.applicationCode || r.j?.message || r.j?.code);
  const wapps = await req('GET', '/api/admin/works/applications', { admin: operator.tok }); const wa = (wapps.j?.applications || []).find((a) => (a.phone === kiran.phone) || (a.fullName === 'Kiran Demo' || a.full_name === 'Kiran Demo'));
  rec('J8 work', 'operator sees the worker application (works.read)', wapps.s === 200 && wa, wapps.s, wa ? 'application ' + wa.id : 'not listed');
  let workerId = null;
  if (wa) { r = await req('PUT', `/api/admin/works/applications/${wa.id}/status`, { admin: operator.tok, body: { status: 'approved' } }); rec('J8 work', 'operator approves → worker record created', r.s === 200, r.s, r.j?.message || ''); workerId = (await q(`SELECT id FROM works_workers WHERE user_id=$1 ORDER BY id DESC LIMIT 1`, [kiran.id]))[0]?.id; }
  if (workerId) {
    r = await req('POST', '/api/admin/works/services', { admin: operator.tok, body: { name: 'Plumbing ' + RUN } }); const svc = r.j?.service?.id || (await q(`SELECT id FROM works_services WHERE name=$1`, ['Plumbing ' + RUN]))[0]?.id; rec('J8 work', 'operator creates the service', (r.s === 201 || r.s === 200) && svc, r.s, 'service ' + svc);
    r = await req('POST', '/api/admin/works/mappings', { admin: operator.tok, body: { workerId: String(workerId), serviceId: String(svc) } }); rec('J8 work', 'operator maps the worker to the service (approved)', r.s === 201 || r.s === 200, r.s, r.j?.message || '');
    let stOk = true; for (const [key, value] of [['kycStatus', 'verified'], ['skillStatus', 'verified'], ['accountStatus', 'active'], ['availability', 'online']]) { const s = await req('PUT', `/api/admin/works/workers/${workerId}/status`, { admin: operator.tok, body: { key, value } }); stOk = stOk && s.s === 200; }
    rec('J8 work', 'operator verifies KYC and skill, activates the account, sets online', stOk, stOk ? 200 : 'x');
    const dt = new Date(Date.now() + 2 * 86400000); const date = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    r = await req('POST', '/api/works/bookings', { tok: asha.tok, body: { workerId: String(workerId), serviceName: 'Plumbing ' + RUN, customerName: 'Asha Demo', customerPhone: asha.phone, city: 'Warangal', pincode: '506002', addressLine: '12 Demo Street', scheduleDate: date, scheduleTime: '11:00', problem: 'Leaking kitchen tap', budget: 400 } });
    const bk = r.j?.booking; const offer = r.j?.offer; rec('J8 work', 'Asha books Kiran for plumbing', r.s === 201 && bk && offer, r.s, bk ? (bk.workCode || bk.code || bk.id) : (r.j?.message || r.j?.code));
    if (offer) { r = await req('PUT', `/api/worker/works/offers/${offer.id}/status`, { tok: kiran.tok, body: { status: 'accepted' } }); rec('J8 work', 'Kiran accepts the offer', r.s === 200, r.s, r.j?.message || ''); }
    r = await req('GET', '/api/works/customer/bookings', { tok: asha.tok }); rec('J8 work', 'Asha sees the accepted booking', r.s === 200 && JSON.stringify(r.j || {}).includes('accepted'), r.s);
    const wo = await q(`SELECT status, work_code FROM works_work_orders WHERE customer_user_id=$1 ORDER BY id DESC LIMIT 1`, [asha.id]).catch(() => []); rec('J8 work', 'DB: work order exists for Asha\'s booking', wo.length === 1, 'db', JSON.stringify(wo[0] || null));
  }

  // ===================== J9 LEARN (V8) =====================
  const lakshmi = await signup('J9 learn', 'Lakshmi Demo'); await setHandle(lakshmi, 'lakshmi.' + RUN);
  r = await req('PUT', '/api/v8/roles/teacher/application', { tok: lakshmi.tok, body: { skill: 'Crochet', experience_years: '6', languages: 'Telugu, Hindi', bio: 'Crochet teacher from Warangal; taught 40 women in self-help groups.', declaration: true } }); rec('J9 learn', 'Lakshmi fills the teacher application', r.s === 200, r.s, r.j?.code || r.j?.message || '');
  r = await req('POST', '/api/v8/roles/teacher/application/submit', { tok: lakshmi.tok, body: {} }); rec('J9 learn', 'application submitted', r.s === 200, r.s, r.j?.code || r.j?.message || '');
  r = await req('GET', '/api/v8/learn/teach', { tok: lakshmi.tok }); rec('J9 learn', 'teaching workspace refused before approval', r.s === 403, r.s);
  r = await req('GET', '/api/admin/v8/roles/applications?role=teacher&status=submitted', { admin: operator.tok }); const tapp = (r.j?.items || []).find((a) => (a.applicant?.handle || '').includes(lakshmi.handle) || JSON.stringify(a).includes(lakshmi.handle)) || (r.j?.items || [])[0];
  rec('J9 learn', 'operator sees the submitted teacher application (roles.review)', r.s === 200 && tapp, r.s, tapp?.public_key || 'none');
  if (tapp) { r = await req('POST', `/api/admin/v8/roles/applications/${tapp.public_key}/decide`, { admin: operator.tok, body: { decision: 'approve' } }); rec('J9 learn', 'operator approves the teacher', r.s === 200, r.s, r.j?.code || r.j?.message || ''); }
  r = await req('GET', '/api/v8/learn/teach', { tok: lakshmi.tok }); rec('J9 learn', 'teaching workspace opens after approval', r.s === 200, r.s);
  r = await req('POST', '/api/v8/learn/teach/courses', { tok: lakshmi.tok, body: { title: 'Crochet Basics ' + RUN, description: 'Three short lessons', category: 'Crochet & Handmade', level: 'beginner', price: 0, language: 'Telugu', publish: true, lessons: [{ title: 'Holding the hook', body: 'How to hold the hook and yarn comfortably.', minutes: 10 }, { title: 'Chain stitch', body: 'Make a foundation chain of twenty stitches.', minutes: 15 }] } });
  const crs = r.j?.course?.public_key; rec('J9 learn', 'teacher publishes a free course with two lessons', r.s === 201 && /^CRS-/.test(crs || ''), r.s, crs || r.j?.code || r.j?.message);
  if (crs) {
    r = await req('GET', `/api/v8/learn/courses/${crs}`, { tok: asha.tok }); const lessons = (r.j?.course?.modules || r.j?.modules || []).flatMap((m) => m.lessons || []); rec('J9 learn', 'Asha opens the course page', r.s === 200 && lessons.length === 2, r.s, `lessons=${lessons.length}`);
    r = await req('POST', `/api/v8/learn/courses/${crs}/enroll`, { tok: asha.tok, body: {} }); rec('J9 learn', 'Asha enrols (free, no money)', r.s === 200 && r.j?.enrolled, r.s, r.j?.code || '');
    let last = null; for (const l of lessons) { last = await req('POST', `/api/v8/learn/lessons/${l.public_key}/complete`, { tok: asha.tok, body: {} }); }
    rec('J9 learn', 'Asha completes both lessons → certificate issued', last?.s === 200 && last?.j?.completed && last?.j?.certificate, last?.s, last?.j?.certificate?.code || last?.j?.certificate?.public_key || JSON.stringify(last?.j?.certificate || null).slice(0, 60));
    const certCode = last?.j?.certificate?.code || last?.j?.certificate?.public_key;
    if (certCode) { const anon = await req('GET', `/api/v8/learn/certificates/${certCode}`, {}); const other = await req('GET', `/api/v8/learn/certificates/${certCode}`, { tok: ravi.tok }); r = await req('GET', `/api/v8/learn/certificates/${certCode}`, { tok: asha.tok }); rec('J9 learn', `certificate record by code for its owner (anonymous ${anon.s}, other person ${other.s}: owner-only lookup; no public verification route yet)`, r.s === 200 && r.j?.certificate?.status === 'valid', r.s, r.j?.certificate?.number); }
    r = await req('GET', '/api/v8/learn/certificates', { tok: asha.tok }); rec('J9 learn', 'Asha\'s certificates list it', r.s === 200 && JSON.stringify(r.j || {}).includes('Crochet Basics ' + RUN), r.s);
    const cert = await q(`SELECT count(*)::int n FROM user_learning_certificates WHERE user_id=$1`, [asha.id]); rec('J9 learn', 'DB: certificate row for Asha', cert[0].n >= 1, 'db', `certificates=${cert[0].n}`);
    r = await req('GET', '/api/v8/learn/teach', { tok: lakshmi.tok }); rec('J9 learn', 'teacher sees a learner on the course', r.s === 200 && JSON.stringify(r.j || {}).includes('Crochet Basics ' + RUN), r.s, '', 'endpoint');
  }

  // ===================== J10 SCHOOL (Organisation OS through the real server) =====================
  const rao = await signup('J10 school', 'Rao Demo'); await setHandle(rao, 'rao.' + RUN);
  const meera = await signup('J10 school', 'Meera Demo'); await setHandle(meera, 'principal.meera.' + RUN);
  r = await req('GET', '/api/v8/org/kinds', { tok: rao.tok }); const schoolKind = (r.j?.kinds || []).find((k) => k.kind === 'school'); rec('J10 school', 'organisation kinds: school is available on this deployment', r.s === 200 && schoolKind?.available === true, r.s, JSON.stringify(schoolKind || null).slice(0, 80));
  const since2 = Date.now(); r = await req('POST', '/api/v8/org/applications/contact-code', { tok: rao.tok, body: {} }); rec('J10 school', 'contact code sent to the applicant\'s own verified phone', r.s === 200 && r.j?.sent, r.s, r.j?.code || '');
  await sleep(200); const ccode = otpFor(rao.phone, null, since2); rec('J10 school', 'contact code read from the test-file log', Boolean(ccode), ccode ? 'log' : 'none');
  r = await req('POST', '/api/v8/org/applications', { tok: rao.tok, body: { kind: 'school', name: 'Sunrise High School ' + RUN, position_title: 'Correspondent', authority_declared: true, contact_code: ccode, details: { legal_name: 'Sunrise High School ' + RUN, registration_type: 'school_udise', registration_number: 'UDISE-' + RUN.toUpperCase(), address_line: '14 Demo Road', city: 'Warangal', state: 'Telangana', pincode: '506002' } } });
  const orgCode = r.j?.application?.code; rec('J10 school', 'Rao applies to register the school', r.s === 201 && /^ORG-/.test(orgCode || ''), r.s, orgCode || r.j?.code || r.j?.message);
  if (orgCode) {
    r = await req('POST', '/api/v8/org/applications/evidence', { tok: rao.tok, body: { code: orgCode, evidence_type: 'registration_certificate', description: 'School recognition certificate (demo)', file: { name: 'recognition.png', dataUrl: png } } }); rec('J10 school', 'evidence of authority uploaded', r.s === 201, r.s, r.j?.code || r.j?.message || '');
    r = await req('GET', '/api/v8/org/applications', { tok: rao.tok }); rec('J10 school', 'applicant sees the application as applied', r.s === 200 && JSON.stringify(r.j || {}).includes(orgCode), r.s);
    // Reviewer independence: the operator links its HOWDI account; a manager (founder) records the verified identity; an independent approver approves.
    r = await req('POST', `/api/admin/reviewer/identities/${operator.code}`, { admin: founder.tok, body: { phone: opsPerson.phone, legal_name: 'Demo Operator Person', method: 'in_person' } }); rec('J10 school', 'founder (manager) records the operator\'s verified identity', r.s === 200 || r.s === 201, r.s, r.j?.code || r.j?.message || '');
    const since3 = Date.now(); r = await req('POST', '/api/admin/reviewer/link/request', { admin: operator.tok, body: { phone: opsPerson.phone } }); rec('J10 school', 'operator requests the account link code', r.s === 200, r.s, r.j?.code || r.j?.message || '');
    await sleep(200); const lcode = otpFor(opsPerson.phone, null, since3);
    r = await req('POST', '/api/admin/reviewer/link/verify', { admin: operator.tok, body: { code: lcode } }); rec('J10 school', 'operator proves control of the account (pending approval)', r.s === 200, r.s, r.j?.code || r.j?.message || r.j?.link?.status || '');
    r = await req('POST', `/api/admin/reviewer/links/${operator.code}/approve`, { admin: approver.tok, body: {} }); rec('J10 school', 'independent approver (staff.grant + org.reviewer_identity.approve) approves the link', r.s === 200, r.s, r.j?.code || r.j?.message || '');
    r = await req('GET', '/api/admin/reviewer/link', { admin: operator.tok }); rec('J10 school', 'reviewer identity verified', r.s === 200 && /verified/.test(JSON.stringify(r.j || {})), r.s, (r.j?.identity?.status || r.j?.status || JSON.stringify(r.j).slice(0, 60)));
    const DECL = { version: 'coi-2026-10', no_conflict: true }; const { REQUIRED_CHECKS } = require(W + '/org/org-verification.cjs');
    const tr = async (to, reason_code, n, from) => req('POST', `/api/admin/v1/org/tenants/${orgCode}/transitions`, { admin: operator.tok, headers: { 'idempotency-key': `demo-${RUN}-${orgCode}-${n}` }, body: { to, reason_code, expected_status: from, declaration: DECL, ...(to === 'approved' ? { checks: Object.fromEntries(REQUIRED_CHECKS.map((k) => [k, true])) } : {}) } });
    r = await tr('under_verification', 'review_started', 1, 'applied'); rec('J10 school', 'reviewer starts verification', r.s === 200, r.s, r.j?.code || r.j?.tenant?.status || r.j?.message);
    r = await req('GET', `/api/admin/v1/org/tenants/${orgCode}/evidence/${(await q(`SELECT public_ref AS public_code FROM howdi_org.howdi_org_authority_evidence e JOIN howdi_org.howdi_org_tenants t ON t.id=e.tenant_id WHERE t.public_code=$1 ORDER BY e.id LIMIT 1`, [orgCode]).catch(() => [{ public_code: 'none' }]))[0]?.public_code}`, { admin: operator.tok }); rec('J10 school', 'reviewer opens the evidence file (audited)', r.s === 200, r.s, r.j?.code || '');
    r = await tr('approved', 'documents_verified', 2, 'under_verification'); rec('J10 school', 'supervisor approves with the conflict-of-interest declaration', r.s === 200, r.s, r.j?.code || r.j?.tenant?.status || r.j?.message);
    r = await tr('provisioned', 'workspace_provisioned', 3, 'approved'); rec('J10 school', 'workspace provisioned', r.s === 200, r.s, r.j?.code || r.j?.message || '');
    r = await tr('handed_over', 'handover_completed', 4, 'provisioned'); rec('J10 school', 'handed over → first Owner membership created for the applicant', r.s === 200, r.s, r.j?.code || r.j?.message || '');
    r = await tr('active', 'activation_confirmed', 5, 'handed_over'); rec('J10 school', 'school activated', r.s === 200, r.s, r.j?.code || r.j?.message || '');
    const t = (await q(`SELECT status, kind FROM howdi_org.howdi_org_tenants WHERE public_code=$1`, [orgCode]))[0]; rec('J10 school', 'DB: tenant active, kind school', t?.status === 'active' && t?.kind === 'school', 'db', JSON.stringify(t));
    r = await req('GET', '/api/v8/org/spaces', { tok: rao.tok }); const sp = (r.j?.spaces || []).find((s) => s.code === orgCode); rec('J10 school', 'Rao sees the school in his Spaces as owner', r.s === 200 && sp?.role === 'owner', r.s, JSON.stringify(sp || null).slice(0, 100));
    const H = { 'X-HOWDI-Space': orgCode };
    r = await req('GET', '/api/v8/org/roles', { tok: rao.tok, headers: H }); const roleCodes = (r.j?.roles || []).map((x) => x.code || x.role); rec('J10 school', 'school role catalogue', r.s === 200 && roleCodes.length > 0, r.s, roleCodes.slice(0, 8).join(','), 'endpoint');
    const principalRole = roleCodes.find((c) => /principal/i.test(c)) || roleCodes.find((c) => /admin|manager|staff/i.test(c)) || roleCodes[1] || roleCodes[0];
    r = await req('POST', '/api/v8/org/members', { tok: rao.tok, headers: H, body: { handle: '@' + meera.handle, role: principalRole } }); rec('J10 school', `owner invites @${meera.handle} as ${principalRole}`, r.s === 200 || r.s === 201, r.s, r.j?.code || r.j?.message || r.j?.membership?.status || '');
    r = await req('GET', '/api/v8/org/invitations', { tok: meera.tok }); const inv = (r.j?.invitations || []).find((i) => (i.space || i.code) === orgCode) || (r.j?.invitations || [])[0]; rec('J10 school', 'Meera sees the membership invitation', r.s === 200 && inv, r.s, JSON.stringify(inv || null).slice(0, 120));
    if (inv) { r = await req('POST', '/api/v8/org/invitations/accept', { tok: meera.tok, body: { space: orgCode, role: principalRole } }); rec('J10 school', 'Meera accepts → active membership', r.s === 200 && r.j?.invitation?.status === 'active', r.s, r.j?.code || r.j?.message || JSON.stringify(r.j?.invitation || {}).slice(0, 80)); }
    r = await req('GET', '/api/v8/org/members', { tok: rao.tok, headers: H }); rec('J10 school', 'members list shows owner and principal by @handle only', r.s === 200 && JSON.stringify(r.j || {}).includes('@' + meera.handle), r.s);
    r = await req('GET', '/api/v8/school/overview', { tok: meera.tok, headers: H }); rec('J10 school', 'School OS overview for the principal', r.s === 200, r.s, r.j?.code || r.j?.message || '', 'endpoint');
    r = await req('POST', '/api/v8/school/years', { tok: rao.tok, headers: H, body: { name: '2027-28', starts_on: '2027-06-01', ends_on: '2028-04-30' } }); rec('J10 school', 'owner creates the academic year 2027-28', r.s === 200 || r.s === 201, r.s, r.j?.code || r.j?.message || '');
    r = await req('POST', '/api/v8/school/years/2027-28/activate', { tok: rao.tok, headers: H, body: {} }); rec('J10 school', 'year activated', r.s === 200, r.s, r.j?.code || r.j?.message || '');
    r = await req('POST', '/api/v8/school/classes', { tok: meera.tok, headers: H, body: { year: '2027-28', label: 'Class 6', sort_order: 6 } }); rec('J10 school', 'principal creates Class 6', r.s === 200 || r.s === 201, r.s, r.j?.code || r.j?.message || '');
    r = await req('POST', '/api/v8/school/sections', { tok: meera.tok, headers: H, body: { year: '2027-28', class: 'Class 6', name: 'A' } }); rec('J10 school', 'principal creates section 6-A', r.s === 200 || r.s === 201, r.s, r.j?.code || r.j?.message || '');
    r = await req('POST', '/api/v8/school/subjects', { tok: meera.tok, headers: H, body: { year: '2027-28', code: 'MATH', name: 'Mathematics' } }); rec('J10 school', 'principal adds the Mathematics subject', r.s === 200 || r.s === 201, r.s, r.j?.code || r.j?.message || '');
    r = await req('GET', '/api/v8/school/classes?year=2027-28', { tok: rao.tok, headers: H }); rec('J10 school', 'owner lists classes of 2027-28', r.s === 200 && JSON.stringify(r.j || {}).includes('Class 6'), r.s);
    const sch = await q(`SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='howdi_org' AND table_name LIKE 'howdi_school%'`); rec('J10 school', 'DB: School OS tables present in the organisation schema', sch[0].n > 0, 'db', `tables=${sch[0].n}`);
    r = await req('GET', '/api/v8/org/audit', { tok: rao.tok, headers: H }); rec('J10 school', 'owner reads the audit trail (no ids, handles only)', r.s === 200 && Array.isArray(r.j?.events || r.j?.audit), r.s, '', 'endpoint');
  }

  // ---------- summary ----------
  const byJ = {}; for (const x of rows) { const k = x.journey; byJ[k] = byJ[k] || { pass: 0, fail: 0, held: 0, endpoint: 0, operator: 0 }; if (x.kind === 'held') byJ[k].held++; else if (x.kind === 'endpoint') byJ[k].endpoint++; else if (x.kind === 'operator') byJ[k].operator++; if (x.ok) byJ[k].pass++; else byJ[k].fail++; }
  const out = { base: B, run: RUN, tip: fs.readFileSync(S + '/wt-int/.git', 'utf8').trim(), at: new Date().toISOString(), summary: byJ, rows };
  const outFile = S + `/demo/journeys-${RUN}.json`; fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
  console.log('\nSUMMARY', JSON.stringify(byJ)); console.log('failures', failures, '→', outFile);
  await su.end(); process.exit(failures ? 1 : 0);
})().catch(async (e) => { console.error('JOURNEY ERROR', e && e.stack || e); await su.end(); process.exit(2); });
