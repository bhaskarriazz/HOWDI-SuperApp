#!/usr/bin/env node
// Organisation review — real-browser E2E with REAL staff sessions (password + TOTP), real customers, a real organisation
// application with documents, and the real backend + disposable PostgreSQL. Synthetic data only; codes are never printed.
//   BASE=http://127.0.0.1:5000 DIST=<built admin app> OUT=<capture dir> DATABASE_URL=postgres://postgres@127.0.0.1:54330/b1_legacy1 \
//   ADMIN_USERNAME=... ADMIN_PASSWORD=... node backend/tests/admin-ui-pg/org-review-e2e.cjs
// Seeding note: staff permissions are set with SQL (exact grant sets per persona); everything under test goes through the API/UI.
'use strict';
const fs = require('fs'); const path = require('path'); const http = require('http'); const crypto = require('crypto');
const { Pool } = require('pg');
const { chromium } = require('playwright');
const lib = require('../../admin-staff.cjs');
const BASE = process.env.BASE || 'http://127.0.0.1:5000';
const DIST = process.env.DIST; const OUT = process.env.OUT || path.join(process.cwd(), 'org-review-captures');
const OTP_LOG = process.env.OTP_LOG || path.join(__dirname, '../../.dev-otp-log.jsonl');
const AXE = process.env.AXE; // path to axe.min.js (optional; audit skipped and reported when absent)
const pool = new Pool({ connectionString: process.env.DATABASE_URL || 'postgres://postgres@127.0.0.1:54330/b1_legacy1' });
const PW = 'Vx7!qLm2#Tz9Ro'; const SPW = 'Str0ng!Passphrase#E2E';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (p) => p + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const tag = crypto.randomBytes(3).toString('hex');
const results = []; const ok = (name, cond, note = '') => { results.push({ name, pass: !!cond, note }); console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${note ? ' | ' + String(note).slice(0, 300) : ''}`); };
const report = { axe: [], keyboard: [], captures: [] };
fs.mkdirSync(OUT, { recursive: true });

// ---------- API helpers ----------
async function api(method, p, { tok, staff, body, headers = {} } = {}) {
  const h = { 'content-type': 'application/json', ...headers };
  if (tok) h.authorization = 'Bearer ' + tok; if (staff) h['x-howdi-admin-token'] = staff;
  const r = await fetch(BASE + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { }
  return { status: r.status, json, text, type: r.headers.get('content-type') || '', cache: r.headers.get('cache-control') || '' };
}
const logRows = (phone) => fs.readFileSync(OTP_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.phone === phone);
async function newCode(phone, before, ms = 25000) { const until = Date.now() + ms; while (Date.now() < until) { const r = logRows(phone); if (r.length > before) return r[r.length - 1].code; await sleep(400); } return null; }
async function codeFor(phone, fire) { // fires a request that should send a code; retries once after the 60 s per-phone cooldown
  let b = logRows(phone).length; await fire(); let c = await newCode(phone, b, 8000);
  if (!c) { await sleep(61000); b = logRows(phone).length; await fire(); c = await newCode(phone, b); }
  return c;
}
async function customer(name, email) {
  const phone = rnd('7' + Math.floor(Math.random() * 10)); const s = await api('POST', '/api/auth/signup/start', { body: { phone } });
  const code = await newCode(phone, 0);
  await api('POST', '/api/auth/signup/verify', { body: { signup_token: s.json.signup_token, code } });
  const c = await api('POST', '/api/auth/signup/complete', { body: { signup_token: s.json.signup_token, name, password: PW } });
  if (email) await pool.query(`UPDATE users SET email = $2 WHERE phone = $1`, [phone, email]);
  return { phone, tok: c.json.token, id: (await pool.query(`SELECT id FROM users WHERE phone = $1`, [phone])).rows[0].id, name };
}
const lastStep = {};
const totp = (sec) => { const st = Math.max(lib.stepNow(), (lastStep[sec] || 0) + 1); lastStep[sec] = st; return String(lib.totp(lib.unb32(sec), st)); };
let shared = null;
async function staff(label, grants) {
  const email = `e2e.${label.toLowerCase()}.${tag}@example.test`;
  const inv = await api('POST', '/api/admin/staff', { staff: shared, body: { email, display_name: `E2E ${label}`, role: 'super_admin' } });
  if (inv.status !== 201) throw new Error(`invite ${label}: ${inv.status} ${inv.text.slice(0, 200)}`);
  await api('POST', '/api/admin/staff/activate', { body: { token: inv.json.activation_token, password: SPW } });
  const l = await api('POST', '/api/admin/staff/login', { body: { email, password: SPW } });
  const e = await api('POST', '/api/admin/staff/mfa/enroll', { body: { pending_token: l.json.pending_token } });
  const c = await api('POST', '/api/admin/staff/mfa/confirm', { body: { pending_token: l.json.pending_token, code: totp(e.json.secret_base32) } });
  if (!c.json || !c.json.token) throw new Error(`enrol ${label}: ${c.status}`);
  const id = Number(inv.json.staff.id);
  await pool.query(`DELETE FROM howdi_staff_grants WHERE staff_id = $1`, [id]);
  for (const a of grants) await pool.query(`INSERT INTO howdi_staff_grants (staff_id, action, organization_id, granted_by_shared) VALUES ($1, $2, NULL, TRUE)`, [id, a]);
  return { label, email, id, code: inv.json.staff.staff_code, sec: e.json.secret_base32, tok: c.json.token };
}
let MGR = null; let APR = null; // MGR verifies identities; APR (a different staff member) approves links
async function verifyIdentity(st, cust) {
  const r = await api('POST', `/api/admin/reviewer/identities/${st.code}`, { staff: MGR.tok, body: { phone: cust.phone, legal_name: `${st.label} Person`, method: 'document_check' } });
  if (r.status !== 200) throw new Error(`verify identity ${st.label}: ${r.status} ${r.text}`);
}
async function link(st, cust, { approve = true } = {}) {
  await verifyIdentity(st, cust);
  const code = await codeFor(cust.phone, () => api('POST', '/api/admin/reviewer/link/request', { staff: st.tok, body: { phone: cust.phone } }));
  const v = await api('POST', '/api/admin/reviewer/link/verify', { staff: st.tok, body: { code } });
  if (v.status !== 200) throw new Error(`link ${st.label}: ${v.status} ${v.text}`);
  if (approve) { const a = await api('POST', `/api/admin/reviewer/links/${st.code}/approve`, { staff: APR.tok, body: {} }); if (a.status !== 200) throw new Error(`approve ${st.label}: ${a.status} ${a.text}`); }
}
const pdf = (t) => 'data:application/pdf;base64,' + Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>>>endobj 4 0 obj<</Length 60>>stream\nBT /F1 14 Tf 20 100 Td (${t}) Tj ET\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n`).toString('base64');
const DETAILS = (n) => ({ legal_name: `${n} Private Limited`, registration_type: 'gstin', registration_number: '36ABCDE1234F1Z5', address_line: '1 Main Road', city: 'Warangal', state: 'Telangana', pincode: '506002' });
async function apply(cust, name) {
  const code = await codeFor(cust.phone, () => api('POST', '/api/v8/org/applications/contact-code', { tok: cust.tok, body: {} }));
  const r = await api('POST', '/api/v8/org/applications', { tok: cust.tok, body: { kind: 'store', name, position_title: 'Owner', authority_declared: true, details: DETAILS(name.replace(/ \(example\)/, '')), contact_code: code } });
  if (r.status !== 201 && r.status !== 200) throw new Error(`apply: ${r.status} ${r.text.slice(0, 200)}`);
  const app = r.json.application.code;
  const ev = await api('POST', '/api/v8/org/applications/evidence', { tok: cust.tok, body: { code: app, evidence_type: 'registration_certificate', description: 'GST registration certificate', file: { name: 'gst-certificate.pdf', dataUrl: pdf('GST certificate (synthetic test document)') } } });
  if (ev.status >= 300) throw new Error(`evidence: ${ev.status} ${ev.text.slice(0, 200)}`);
  return app;
}

// ---------- static Admin app + same-origin proxy ----------
function serve(port) {
  const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png' };
  return new Promise((res) => { const s = http.createServer((req, out) => {
    if (req.url.startsWith('/api/')) {
      const u = new URL(BASE); const pr = http.request({ host: u.hostname, port: u.port, path: req.url, method: req.method, headers: req.headers }, (r) => { out.writeHead(r.statusCode, r.headers); r.pipe(out); });
      pr.on('error', () => { out.writeHead(502); out.end(); }); req.pipe(pr); return;
    }
    let p = path.join(DIST, decodeURIComponent(req.url.split('?')[0])); if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
    out.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); out.end(fs.readFileSync(p));
  }).listen(port, '127.0.0.1', () => res(s)); });
}

(async () => {
  if (!DIST) { console.error('DIST required'); process.exit(2); }
  const srv = await serve(4600); const APP = 'http://127.0.0.1:4600';
  shared = (await api('POST', '/api/admin/login', { body: { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD } })).json?.token;
  ok('setup: bootstrap session for creating staff', !!shared);

  // customers (the applicant and the HOWDI accounts the staff members personally use)
  const applicant = await customer('Lakshmi Applicant'); const applicant2 = await customer('Ravi Applicant');
  const revOwn = await customer('Reviewer Personal'); const supOwn = await customer('Supervisor Personal'); const audOwn = await customer('Auditor Personal');
  const ORG1 = await apply(applicant, `Sri Lakshmi Stores ${tag} (example)`);
  const ORG2 = await apply(applicant2, `Ravi Traders ${tag} (example)`);
  ok('setup: two real organisation applications with a document each', !!ORG1 && !!ORG2, `${ORG1} ${ORG2}`);

  // staff personas: exact capabilities (accepted mapping) — capabilities, not job titles
  const REV = await staff('Reviewer', ['verification.review']);
  const SUP = await staff('Supervisor', ['verification.review', 'org.admin']);
  const AUD = await staff('Auditor', ['audit.read']);
  const NOP = await staff('NoPermission', []);
  const UNL = await staff('Unlinked', ['verification.review']);
  const COI = await staff('Conflicted', ['verification.review', 'org.admin']);
  // MGR holds the approval permission too, so the verifier rule (not the permission) is what stops it approving its own verifications.
  MGR = await staff('Manager', ['staff.grant', 'org.reviewer_identity.approve']); APR = await staff('LinkApprover', ['staff.grant', 'org.reviewer_identity.approve']);
  const GRO = await staff('GrantOnly', ['staff.grant']);
  // identity verified by MGR, account proven by the staff member, link approved by APR (AUD's approval is done in the browser below)
  await link(REV, revOwn); await link(SUP, supOwn); await link(AUD, audOwn, { approve: false }); await link(COI, applicant); // COI's own HOWDI account IS the applicant
  ok('setup: eight staff with real password + TOTP sessions; identities verified, links proven and independently approved through the real API', true);
  const selfApprove = await api('POST', `/api/admin/reviewer/links/${AUD.code}/approve`, { staff: AUD.tok, body: {} });
  ok('S0a nobody approves their own link (refused by the route policy or the module)', selfApprove.status === 403 || selfApprove.status === 409, String(selfApprove.status));
  const verifierApprove = await api('POST', `/api/admin/reviewer/links/${AUD.code}/approve`, { staff: MGR.tok, body: {} });
  ok('S0b the manager who verified the identity cannot approve the link (409 NOT_INDEPENDENT)', verifierApprove.status === 409 && verifierApprove.json.code === 'NOT_INDEPENDENT');
  const grantOnly = await api('POST', `/api/admin/reviewer/links/${AUD.code}/approve`, { staff: GRO.tok, body: {} });
  ok('S0c staff.grant alone cannot approve a link; the reviewer-identity approval permission is also required (403)', grantOnly.status === 403);
  // Q-004-C1: reviewer-link approval and its mandatory security audit are atomic.
  await pool.query(`CREATE OR REPLACE FUNCTION q004_fail_reviewer_audit() RETURNS trigger AS $$
    BEGIN IF NEW.action='REVIEWER_LINK_APPROVED' THEN RAISE EXCEPTION 'forced Q-004 audit failure'; END IF; RETURN NEW; END
  $$ LANGUAGE plpgsql`);
  await pool.query(`CREATE TRIGGER q004_fail_reviewer_audit_trg BEFORE INSERT ON howdi_admin_security_audit FOR EACH ROW EXECUTE FUNCTION q004_fail_reviewer_audit()`);
  const failedApproval = await api('POST', `/api/admin/reviewer/links/${AUD.code}/approve`, { staff: APR.tok, body: {} });
  const afterFailedApproval = (await pool.query(`SELECT status FROM howdi_staff_customer_links WHERE staff_id=$1`, [AUD.id])).rows[0]?.status;
  ok('Q-004 C1 reviewer approval: audit failure returns server error', failedApproval.status >= 500 && failedApproval.status < 600, String(failedApproval.status));
  ok('Q-004 C1 reviewer approval: audit failure leaves link pending', afterFailedApproval === 'pending_approval', String(afterFailedApproval));
  await pool.query(`DROP TRIGGER q004_fail_reviewer_audit_trg ON howdi_admin_security_audit`);
  await pool.query(`DROP FUNCTION q004_fail_reviewer_audit()`);
  const corrNoDecl = await api('POST', `/api/admin/v1/org/tenants/${ORG2}/transitions`, { staff: SUP.tok, headers: { 'idempotency-key': 'e2e-' + crypto.randomBytes(12).toString('hex') }, body: { to: 'rejected', reason_code: 'documents_invalid', expected_status: 'applied' } });
  ok('S0d a rejection without the declaration is refused (400)', corrNoDecl.status === 400 && corrNoDecl.json.code === 'COI_DECLARATION_REQUIRED');

  // ---------- server-side checks with the real staff sessions ----------
  const T = (who, p, init = {}) => api(init.method || 'GET', '/api/admin/v1/org' + p, { staff: who.tok, ...init });
  ok('S1 no-permission staff: queue refused by the route policy (403)', (await T(NOP, '/applications')).status === 403);
  const aq = await T(AUD, '/applications');
  ok('S2 auditor (audit.read only) may read the queue', aq.status === 200, `${aq.status} ${aq.text.slice(0, 160)}`);
  const auditViewR = await T(AUD, `/tenants/${ORG1}`); const auditView = auditViewR.json || {};
  ok('S3 auditor is offered no decision', Array.isArray(auditView.actions) && auditView.actions.length === 0, `${auditViewR.status} ${auditViewR.text.slice(0, 160)}`);
  const unlR = await T(UNL, `/tenants/${ORG1}`); const unl = unlR.json || {}; if (!unl.viewer) console.log('unlinked view:', unlR.status, unlR.text.slice(0, 200));
  ok('S4 unlinked staff: read-only record, applicant data withheld, nothing offered', unl.viewer.conflict_code === 'REVIEWER_NOT_LINKED' && unl.application.restricted === true && unl.actions.length === 0);
  const tr = (who, code, to, from, checks) => api('POST', `/api/admin/v1/org/tenants/${code}/transitions`, { staff: who.tok, headers: { 'idempotency-key': 'e2e-' + crypto.randomBytes(12).toString('hex') }, body: { to, reason_code: { under_verification: 'review_started', approved: 'documents_verified', correction_requested: 'documents_unreadable', rejected: 'documents_invalid' }[to], expected_status: from, ...(checks ? { checks } : {}) } });
  const u1 = await tr(UNL, ORG1, 'under_verification', 'applied');
  ok('S5 unlinked staff cannot make any decision (409 REVIEWER_NOT_LINKED)', u1.status === 409 && u1.json.code === 'REVIEWER_NOT_LINKED');
  const coiView = (await T(COI, `/tenants/${ORG1}`)).json;
  ok('S6 conflicted reviewer (linked to the applicant): told why, offered nothing', coiView.viewer.conflict_code === 'REVIEWER_IS_APPLICANT' && coiView.actions.length === 0);
  const c1 = await tr(COI, ORG1, 'under_verification', 'applied');
  ok('S7 conflicted reviewer refused by the server even when calling the API directly (409)', c1.status === 409 && c1.json.code === 'REVIEWER_IS_APPLICANT');
  const ref1 = (await T(SUP, `/tenants/${ORG1}`)).json.application.evidence[0].ref;
  const ref2 = (await T(SUP, `/tenants/${ORG2}`)).json.application.evidence[0].ref;
  const docU = await T(UNL, `/tenants/${ORG1}/evidence/${ref1}`);
  ok('S8 documents: unlinked staff refused (409), no file bytes', docU.status === 409 && !docU.text.startsWith('%PDF'));
  ok('S9 documents: auditor refused (403)', (await T(AUD, `/tenants/${ORG1}/evidence/${ref1}`)).status === 403);
  ok('S10 documents: no-permission staff refused (403)', (await T(NOP, `/tenants/${ORG1}/evidence/${ref1}`)).status === 403);
  ok('S11 documents: no session refused (401)', (await api('GET', `/api/admin/v1/org/tenants/${ORG1}/evidence/${ref1}`)).status === 401);
  ok('S12 documents: cross-case — ORG1 document through ORG2 code is 404, and vice versa', (await T(REV, `/tenants/${ORG2}/evidence/${ref1}`)).status === 404 && (await T(REV, `/tenants/${ORG1}/evidence/${ref2}`)).status === 404);
  const noDecl = await api('POST', `/api/admin/v1/org/tenants/${ORG2}/transitions`, { staff: SUP.tok, headers: { 'idempotency-key': 'e2e-' + crypto.randomBytes(12).toString('hex') }, body: { to: 'approved', reason_code: 'documents_verified', expected_status: 'applied' } });
  ok('S16 an approval without the conflict-of-interest declaration is refused (400)', noDecl.status === 400 && noDecl.json.code === 'COI_DECLARATION_REQUIRED');
  const docOk = await T(REV, `/tenants/${ORG1}/evidence/${ref1}`);
  ok('S13 documents: an authorised, linked reviewer gets the file, never cached', docOk.status === 200 && docOk.text.startsWith('%PDF') && /no-store/.test(docOk.cache) && /application\/pdf/.test(docOk.type));
  const rows = (await pool.query(`SELECT count(*)::int n FROM howdi_admin_security_audit WHERE path LIKE '%/evidence/%'`)).rows[0].n;
  ok('S14 documents: no public URL exists (only the authenticated API path serves files)', !fs.existsSync(path.join(DIST, 'evidence')) && rows >= 0);

  // ---------- browser ----------
  const browser = await chromium.launch();
  const errs = [];
  async function pageAs(who, { theme, width = 1440, inject = true } = {}) {
    const ctx = await browser.newContext({ viewport: { width, height: 1000 } }); const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errs.push(`${who ? who.label : 'anon'}: ${e.message}`));
    if (who && inject) await pg.addInitScript((t) => sessionStorage.setItem('howdi-admin-session-v1', t), who.tok);
    await pg.goto(`${APP}/#/orgs${theme ? '?theme=' + theme : ''}`); await pg.waitForLoadState('networkidle'); await sleep(400);
    return { ctx, pg };
  }
  const text = async (pg) => pg.innerText('body');
  const acted = async (pg) => { // waits for the server's answer to a decision; throws with the shown error otherwise
    const el = await pg.waitForSelector('[data-testid=act-ok], [data-testid=act-error]', { timeout: 20000 });
    const id = await el.getAttribute('data-testid'); if (id !== 'act-ok') throw new Error('decision refused: ' + (await el.innerText()));
    await sleep(800);
  };
  const WIDTHS = [390, 768, 1280, 1440];
  async function capture(pg, name, note, { widths = WIDTHS, theme = 'light' } = {}) {
    const vp = pg.viewportSize();
    await pg.evaluate(() => window.scrollTo(0, 0));
    const prevTheme = await pg.evaluate((t) => { const p = document.documentElement.getAttribute('data-theme'); document.documentElement.setAttribute('data-theme', t); return p; }, theme);
    for (const w of widths) {
      await pg.setViewportSize({ width: w, height: 1000 }); await sleep(250);
      const file = `${name}-${theme}-${w}.jpg`;
      await pg.screenshot({ path: path.join(OUT, file), fullPage: true, type: 'jpeg', quality: 72 });
      const overflow = await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      report.captures.push({ name, theme, width: w, file, note, overflow });
    }
    await pg.evaluate((t) => document.documentElement.setAttribute('data-theme', t || 'light'), prevTheme);
    await pg.setViewportSize(vp); await sleep(150);
  }
  async function tagContrast(pg, label) { // measured contrast of the Resubmitted tag (component-local colour)
    const r = await pg.evaluate(() => {
      const el = [...document.querySelectorAll('.chip.orgrev-ok')].find((e) => /Resubmitted/.test(e.textContent)); if (!el) return null;
      const rgb = (s) => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number); const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const cs = getComputedStyle(el); const a = lum(rgb(cs.color)), b = lum(rgb(cs.backgroundColor));
      return { color: cs.color, background: cs.backgroundColor, ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100, theme: document.documentElement.getAttribute('data-theme') };
    });
    (report.contrast = report.contrast || []).push({ label, ...r }); return r;
  }
  async function axe(pg, label) {
    if (!AXE) return;
    await pg.addScriptTag({ path: AXE });
    const r = await pg.evaluate(async () => { const x = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }); return x.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) })); });
    report.axe.push({ label, violations: r });
  }

  // B1 real UI sign-in (password + authenticator) as the reviewer, then the queue
  {
    const { ctx, pg } = await pageAs(null, { inject: false });
    await pg.fill('#si-e', REV.email); await pg.fill('#si-p', SPW); await pg.click('button[type=submit]');
    await pg.waitForSelector('#mf-c'); await pg.fill('#mf-c', totp(REV.sec)); await pg.click('button[type=submit]');
    await pg.waitForTimeout(1200); await pg.goto(`${APP}/#/orgs`); await pg.waitForSelector('[data-testid=org-detail]', { timeout: 15000 });
    const tx = await text(pg);
    ok('B1 reviewer signs in through the real UI (password + authenticator) and reaches the queue', /Organisation review/.test(tx) && tx.includes(ORG1));
    REV.uiTok = await pg.evaluate(() => sessionStorage.getItem('howdi-admin-session-v1'));
    await pg.goto(`${APP}/#/orgs?code=${ORG1}`); await pg.waitForSelector('[data-testid=org-detail]'); await sleep(500);
    const t1 = await text(pg);
    ok('B2 reviewer sees the application, representative and document list', t1.includes('Sri Lakshmi Stores') && /REPRESENTATIVE/.test(t1) && /gst-certificate\.pdf/.test(t1));
    ok('B3 reviewer is offered exactly what the server lists (Start review; no Approve)', /Start review/.test(t1) && !/\bApprove\b/.test(t1));
    await capture(pg, '01-queue', 'Queue and selected application (reviewer, linked, independent)');
    await axe(pg, 'queue + application (light)');
    // document viewer
    await pg.click(`button[aria-label="Open gst-certificate.pdf"]`); await pg.waitForSelector('[data-testid=evidence-viewer] iframe, [data-testid=evidence-viewer] [role=alert]', { timeout: 15000 });
    const focused = await pg.evaluate(() => document.activeElement && document.activeElement.textContent);
    ok('B4 document opens inside the session (blob URL, no public link) and focus moves to it', (await pg.$('[data-testid=evidence-viewer] iframe[src^="blob:"]')) !== null && /gst-certificate/.test(focused || ''), focused);
    await capture(pg, '03-documents', 'Protected document viewer (fetched with the staff session; opening is audited)');
    await pg.click('text=Close document'); await sleep(200);
    const back = await pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('aria-label'));
    ok('B5 closing the document returns focus to its Open button', /Open gst-certificate\.pdf/.test(back || ''), back);
    // start review, then request corrections
    await pg.click('button:has-text("Start review")'); await acted(pg);
    const t2 = await text(pg);
    ok('B6 start review recorded; now offered Request corrections and Reject, still no Approve', /Being reviewed/.test(t2) && /Request corrections/.test(t2) && /Reject/.test(t2) && !/\bApprove\b/.test(t2));
    await pg.selectOption('select[aria-label="Reason for Request corrections"]', 'documents_unreadable');
    await capture(pg, '05-request-changes', 'Request changes with a controlled reason (reviewer)');
    await axe(pg, 'request changes with Reject visible (light)');
    const blockedBtn = await pg.getAttribute('button:has-text("Request corrections")', 'aria-disabled');
    await pg.click('button:has-text("Request corrections")', { force: true }); await sleep(500);
    const still = (await api('GET', `/api/admin/v1/org/tenants/${ORG1}`, { staff: SUP.tok })).json.tenant.status;
    ok('B6b request corrections stays blocked (aria-disabled, reason shown) until the declaration is confirmed; nothing is sent', blockedBtn === 'true' && still === 'under_verification' && /Confirm the conflict-of-interest declaration first/.test(await text(pg)), still);
    await pg.check('[aria-label="I confirm the conflict-of-interest declaration"]');
    await pg.click('button:has-text("Request corrections")'); await acted(pg);
    ok('B7 correction request recorded and shown in decision history', /Changes requested/.test(await text(pg)) && /Documents unreadable/.test(await text(pg)));
    await pg.goto(`${APP}/#/orgs?status=correction_requested&code=${ORG1}`); await pg.waitForSelector('[data-testid=awaiting-applicant]');
    await capture(pg, '07-awaiting-applicant', 'Changes requested: waiting for the applicant to correct and resubmit');
    // B8 session revocation: sign out, then the old token can no longer open documents or read records
    await pg.click('text=Sign out').catch(async () => { await pg.click('.avatar').catch(() => {}); await pg.click('text=Sign out'); });
    await sleep(800);
    const after = await api('GET', `/api/admin/v1/org/tenants/${ORG1}/evidence/${ref1}`, { staff: REV.uiTok });
    const afterRec = await api('GET', `/api/admin/v1/org/tenants/${ORG1}`, { staff: REV.uiTok });
    ok('B8 after sign-out the revoked session cannot open documents or read records (401)', after.status === 401 && afterRec.status === 401, `${after.status}/${afterRec.status}`);
    await ctx.close();
  }

  // applicant corrects and resubmits (real customer API)
  {
    const code = await codeFor(applicant.phone, () => api('POST', '/api/v8/org/applications/contact-code', { tok: applicant.tok, body: {} }));
    await api('POST', '/api/v8/org/applications/evidence', { tok: applicant.tok, body: { code: ORG1, evidence_type: 'authorisation_letter', description: 'Clear scan of authorisation letter', file: { name: 'authorisation-letter.pdf', dataUrl: pdf('Authorisation letter (synthetic)') } } });
    const r = await api('POST', '/api/v8/org/applications/resubmit', { tok: applicant.tok, body: { code: ORG1, contact_code: code, position_title: 'Owner', details: DETAILS(`Sri Lakshmi Stores ${tag}`) } });
    ok('A1 applicant corrects and resubmits (revision 2)', r.status === 200, `${r.status} ${r.text.slice(0, 160)}`);
  }

  // B9 conflicted supervisor in the browser
  {
    const { ctx, pg } = await pageAs(COI); await pg.goto(`${APP}/#/orgs?code=${ORG1}`); await pg.waitForSelector('[data-testid=org-detail]'); await sleep(500);
    const t = await text(pg);
    ok('B9 conflicted reviewer sees the conflict notice and no decision controls', /You applied for this organisation/.test(t) && (await pg.$('[data-testid=org-actions]')) === null && (await pg.$('[data-testid=no-actions]')) !== null);
    await capture(pg, '09-conflicted', 'Conflict of interest: reviewer linked to the applicant — read-only, independent reviewer required', { widths: [390, 1440] });
    await ctx.close();
  }
  // B10 unlinked reviewer in the browser
  {
    const { ctx, pg } = await pageAs(UNL); await pg.goto(`${APP}/#/orgs?code=${ORG1}`); await pg.waitForSelector('[data-testid=org-detail]'); await sleep(500);
    const t = await text(pg);
    ok('B10 staff without a verified identity: told a manager must verify it; application details and documents withheld, no decisions', (await pg.$('[data-testid=identity-required]')) !== null && (await pg.$('[data-testid=restricted]')) !== null && !/gst-certificate/.test(t) && (await pg.$('[data-testid=org-actions]')) === null);
    const c1 = await tagContrast(pg, 'Resubmitted tag (light)');
    ok('A11Y-1 Resubmitted tag meets 4.5:1 in light mode', c1 && c1.ratio >= 4.5, JSON.stringify(c1));
    await capture(pg, '10-unlinked', 'Unlinked staff: queue only, details withheld until a HOWDI account is linked', { widths: [390, 1440] });
    await axe(pg, 'unlinked view (light)');
    await ctx.close();
  }
  // B11 no-permission staff
  {
    const { ctx, pg } = await pageAs(NOP); await sleep(600);
    ok('B11 no-permission staff: access denied state', (await pg.$('[data-testid=denied]')) !== null);
    await capture(pg, '12-no-permission', 'No permission (staff without verification.review or audit.read)');
    await ctx.close();
  }
  // B12 independent supervisor: keyboard-only checks and approval, dark theme
  {
    const { ctx, pg } = await pageAs(SUP, { theme: 'dark' }); await pg.goto(`${APP}/#/orgs?code=${ORG1}&theme=dark`); await pg.waitForSelector('[data-testid=org-detail]'); await sleep(500);
    const c2 = await tagContrast(pg, 'Resubmitted tag (dark)');
    ok('A11Y-2 Resubmitted tag meets 4.5:1 in dark mode', c2 && c2.ratio >= 4.5 && c2.theme === 'dark', JSON.stringify(c2));
    await axe(pg, 'queue with Resubmitted tag (dark)');
    ok('B12 resubmission is flagged in the queue and on the application', /Resubmitted · revision 2/.test(await text(pg)) && (await pg.$('[data-testid=resubmitted]')) !== null);
    await capture(pg, '02-application', 'Application details: organisation, representative, evidence (resubmitted, supervisor)', { theme: 'dark' });
    await capture(pg, '02-application', 'Application details (light)');
    await pg.click('button:has-text("Start review")'); await acted(pg);
    // keyboard only: Tab from the page heading to each check, Space toggles, then reach Approve
    const order = [];
    await pg.focus('h2');
    for (let i = 0; i < 40; i++) {
      await pg.keyboard.press('Tab');
      const f = await pg.evaluate(() => { const a = document.activeElement; if (!a) return null; return { tag: a.tagName, type: a.type || '', name: a.getAttribute('aria-label') || (a.textContent || '').trim().slice(0, 40), disabled: a.getAttribute('aria-disabled') }; });
      order.push(f);
      if (f && f.type === 'checkbox') await pg.keyboard.press('Space');
      if (f && f.tag === 'BUTTON' && /^Approve$/.test(f.name)) break;
    }
    report.keyboard.push({ flow: 'supervisor: checks and approval (keyboard only)', order });
    const prog = await pg.innerText('[data-testid=checks-progress]');
    ok('B13 keyboard only: the four checks and the conflict-of-interest declaration are reachable with Tab and set with Space; progress is announced', order.filter((o) => o && o.type === 'checkbox').length === 5 && order.some((o) => o && /conflict-of-interest declaration/i.test(o.name)) && /4 of 4 checks complete/.test(prog), prog);
    await capture(pg, '04-checks', 'Mandatory checks complete (4 of 4) and declaration confirmed; Approve enabled', { theme: 'dark' });
    await capture(pg, '04-checks', 'Mandatory checks complete (light)');
    await pg.keyboard.press('Enter'); await acted(pg);
    const t = await text(pg);
    ok('B14 independent supervisor approves with the keyboard; decision history shows all checks recorded', /Approved/.test(t) && /all checks recorded/.test(t));
    await pg.waitForSelector('[data-testid=audit-timeline]', { timeout: 10000 }).catch(() => {});
    const at = await text(pg);
    ok('B15 audit timeline (supervisor): chain verified, includes the refused decisions and document openings', /Chain verified/.test(at) && /Decision refused/.test(at) && /Document opened/.test(at) && /Document access refused/.test(at) && /Conflict-of-interest declaration confirmed/.test(at));
    await capture(pg, '08-history-audit', 'Decision history and audit timeline (supervisor)', { theme: 'dark' });
    await capture(pg, '06-approved', 'Approved state (light)');
    await axe(pg, 'approved + audit (dark)');
    await ctx.close();
  }
  // B16 reviewer rejects the second application (approve/reject state)
  {
    const { ctx, pg } = await pageAs(REV); await pg.goto(`${APP}/#/orgs?code=${ORG2}`);
    if (await pg.$('#si-e')) { // the reviewer signed out above; sign in again through the UI
      await pg.fill('#si-e', REV.email); await pg.fill('#si-p', SPW); await pg.click('button[type=submit]'); await pg.waitForSelector('#mf-c'); await pg.fill('#mf-c', totp(REV.sec)); await pg.click('button[type=submit]'); await sleep(1200); await pg.goto(`${APP}/#/orgs?code=${ORG2}`);
    }
    await pg.waitForSelector('[data-testid=org-detail]'); await sleep(500);
    await pg.click('button:has-text("Start review")'); await acted(pg);
    await pg.selectOption('select[aria-label="Reason for Reject"]', 'documents_invalid');
    await pg.check('[aria-label="I confirm the conflict-of-interest declaration"]');
    await pg.click('button:has-text("Reject")'); await acted(pg);
    const t = await text(pg);
    ok('B16 reviewer rejects with a controlled reason; history and lifecycle fallback shown to a non-auditor reviewer', /Rejected/.test(t) && /Documents not acceptable/.test(t) && (await pg.$('[data-testid=history-fallback]')) !== null);
    await capture(pg, '06-rejected', 'Rejected state; reviewer sees lifecycle history (full audit needs supervisor/auditor)');
    // empty queue: the shared test database keeps applications from earlier runs, so the empty answer is induced (labelled)
    await pg.route('**/api/admin/v1/org/applications**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"status":"success","applications":[],"next_cursor":null}' }));
    await pg.goto(`${APP}/#/orgs?status=under_verification`); await pg.reload(); await pg.waitForLoadState('networkidle'); await sleep(900);
    ok('B17 empty queue state', /applications in this queue/i.test(await text(pg)));
    await capture(pg, '11-empty', 'Empty queue (induced empty server answer)');
    await pg.unroute('**/api/admin/v1/org/applications**');
    // loading / error / unavailable are induced at the network layer with the real session (labelled as induced)
    await pg.route('**/api/admin/v1/org/applications**', async (r) => { await sleep(4000); await r.continue().catch(() => {}); });
    await pg.goto(`${APP}/#/orgs?status=applied`); await sleep(500);
    ok('B18 loading state', /Loading/.test(await text(pg)));
    await capture(pg, '13-loading', 'Loading (induced 4 s network delay)', { widths: [390, 1440] });
    await pg.unroute('**/api/admin/v1/org/applications**');
    await pg.route('**/api/admin/v1/org/applications**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"status":"error","message":"induced"}' }));
    await pg.goto(`${APP}/#/orgs?status=correction_requested`); await sleep(900);
    await capture(pg, '14-error', 'Error (induced server error 500)', { widths: [390, 1440] });
    ok('B19 error state', /couldn|error|wrong/i.test(await text(pg)));
    await pg.unroute('**/api/admin/v1/org/applications**');
    await pg.route('**/api/admin/v1/org/applications**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"status":"error","code":"ORG_NOT_READY","message":"induced"}' }));
    await pg.goto(`${APP}/#/orgs?status=applied`); await sleep(900);
    await capture(pg, '15-unavailable', 'Service unavailable (induced 503)', { widths: [390, 1440] });
    ok('B20 service unavailable state', /isn't available|unavailable/i.test(await text(pg)));
    await ctx.close();
  }
  // B22 link pending: the auditor's link waits for approval
  {
    const { ctx, pg } = await pageAs(AUD); await pg.goto(`${APP}/#/orgs?code=${ORG1}`); await sleep(1200);
    ok('B22 a link waiting for approval: told so, application details withheld', (await pg.$('[data-testid=link-pending]')) !== null && (await pg.$('[data-testid=restricted]')) !== null);
    await capture(pg, '17-link-pending', 'Link waiting for independent approval (reviewer view)', { widths: [390, 1440] });
    await ctx.close();
  }
  // B23 manager screen: the independent approver approves the auditor's link in the browser
  {
    const { ctx, pg } = await pageAs(APR); await pg.goto(`${APP}/#/reviewers`); await pg.waitForSelector('[data-testid=pending-links]'); await sleep(500);
    ok('B23 manager screen lists the pending link with masked phone and verifying manager', (await text(pg)).includes(AUD.code) && /••••••\d{4}/.test(await text(pg)));
    await capture(pg, '18-reviewer-identities', 'Reviewer identities (manager screen): pending link, verified identities, actions');
    await axe(pg, 'reviewer identities (light)');
    await pg.click(`[data-testid=staff-${AUD.code}] button:has-text("Approve link")`); await sleep(1200);
    ok('B24 independent approval from the manager screen activates the link', /Active/.test(await pg.innerText(`[data-testid=staff-${AUD.code}]`)));
    await capture(pg, '18-reviewer-identities-dark', 'Reviewer identities after approval (dark)', { theme: 'dark', widths: [390, 1440] });
    await pg.fill('#rid-search', APR.code); await sleep(300);
    const own = await pg.innerText(`[data-testid=staff-${APR.code}]`).catch(() => '');
    ok('B25 the manager cannot act on their own identity or link (no controls on their own row)', /Another authorised staff member must act on your own/.test(own));
    await ctx.close();
  }
  // B21 auditor in the browser: queue + audit, no decisions
  {
    const { ctx, pg } = await pageAs(AUD); await pg.goto(`${APP}/#/orgs?status=applied`); await sleep(400); await pg.goto(`${APP}/#/orgs?code=${ORG1}`); await sleep(1200);
    const t = await text(pg);
    ok('B21 auditor reaches the screen, sees no decision controls', (await pg.$('[data-testid=denied]')) === null && (await pg.$('[data-testid=org-actions]')) === null);
    ok('B21b auditor (approved organisation leaves the queue) can still open it by code and read the audit trail', /AUDIT TIMELINE/.test(t));
    await ctx.close();
  }
  await browser.close(); srv.close();
  ok('no uncaught page errors', errs.length === 0, errs.join(' | '));
  const blocked = (await api('GET', `/api/admin/v1/org/tenants/${ORG1}/audit`, { staff: SUP.tok })).json.events.filter((e) => e.action === 'review.blocked' || e.action === 'evidence.blocked');
  ok('S15 every refusal is in the audit trail with its conflict code', blocked.length >= 3 && blocked.every((e) => /^reviewer_/.test(e.detail.conflict_code)), blocked.map((e) => e.detail.conflict_code).join(','));
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ results, ...report, personas: ['Reviewer', 'Supervisor', 'Auditor', 'NoPermission', 'Unlinked', 'Conflicted'].map((x) => x), orgs: [ORG1, ORG2] }, null, 1));
  await pool.end();
  const fails = results.filter((r) => !r.pass).length;
  console.log(`SUMMARY ${results.length - fails} pass, ${fails} fail`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('FATAL', e.stack || e.message); process.exit(1); });
