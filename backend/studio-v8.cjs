'use strict';
// Studio — creator, media and farm foundations (Batch 23). Everything here is PRIVATE to the signed-in member; nothing is published, sold or paid.
//   Creator:  GET|PUT /api/v8/studio/artist (open-to-requests switch, OFF by default) · GET|POST /studio/portfolio · POST /studio/portfolio/{PRT}/remove
//   Requests: POST /studio/requests {artist:'@handle', kind:'booking'|'collaboration', message, proposed_on?} · GET /studio/requests?box=sent|received
//             POST /studio/requests/{REQ}/respond {decision:'accepted'|'declined', note?} · POST /studio/requests/{REQ}/withdraw
//             No price, budget, payment or contact detail is collected or shown; the other person sees only the @handle and the message.
//   Media:    GET|POST /studio/media (private upload) · GET /studio/media/{MED}/file (owner only) · POST /studio/media/{MED}/rights · POST /studio/media/{MED}/remove
//             Rights are the owner's own DECLARATION and are never shown as verified. Undeclared files stay "rights unknown" and nothing is published or shared.
//   Farm:     GET|POST /studio/farms · POST /studio/farms/{FRM}/edit · GET|POST /studio/farms/{FRM}/crops · POST /studio/crops/{CRP}/edit|remove
//             GET /studio/crop-calendar?from=YYYY-MM-DD&to=YYYY-MM-DD lists saved crop dates. No forecasts or reminders.
//             Location is state + district only (no GPS, no address).
//   Schemes:  GET /studio/schemes — informational records that carry an official source link and a last-reviewed date. No write API exists: nobody owns updates yet.
// Identity comes from the bearer session only; every query is scoped by user_id and another member's code answers 404. Each change is written to howdi_studio_events.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const A32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const newCode = (p) => { const b = crypto.randomBytes(6); let s = ''; for (let i = 0; i < 6; i++) s += A32[b[i] % 32]; return `${p}-${s}`; };
const RE = { PRT: /^PRT-[A-Z2-7]{6}$/, REQ: /^REQ-[A-Z2-7]{6}$/, MED: /^MED-[A-Z2-7]{6}$/, FRM: /^FRM-[A-Z2-7]{6}$/, CRP: /^CRP-[A-Z2-7]{6}$/ };
const KINDS = ['music', 'art', 'craft', 'photography', 'film', 'writing', 'dance', 'other'];
const RIGHTS = ['own_work', 'licensed', 'permission_granted', 'public_domain', 'unknown'];
const MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf', 'audio/mpeg': '.mp3', 'video/mp4': '.mp4' };
const FARM_TYPES = ['crop', 'horticulture', 'dairy', 'poultry', 'fishery', 'mixed', 'other'];
const SEASONS = ['kharif', 'rabi', 'zaid', 'perennial'];
const CROP_STATUS = ['planned', 'growing', 'harvested', 'abandoned'];
const CROP_CALENDAR = '/api/v8/studio/crop-calendar';
const CALENDAR_MAX_DAYS = 366;
const CALENDAR_MAX_EVENTS = 1000;
const DIR = path.join(__dirname, 'private_uploads', 'studio_media');
class Bad extends Error { constructor(s, c, m) { super(m); this.s = s; this.c = c; } }
const bad = (m, c = 'INVALID_INPUT', s = 400) => { throw new Bad(s, c, m); };
const text = (v, max) => String(v ?? '').normalize('NFKC').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const line = (v, max) => text(v, max * 2).replace(/\s+/g, ' ').slice(0, max);
const must = (v, f, min, max) => { const t = line(v, max + 1); if (t.length < min || t.length > max) bad(`Check ${f}.`); return t; };
const iso = (v) => { if (!v) return null; const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : null; };
const day = (v) => { if (v == null || v === '') return null; if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v)) || !Number.isFinite(Date.parse(v))) bad('Use a date like 2026-11-05.'); return String(v); };
const num = (v, f, min, max, dp = 2) => { if (v == null || v === '') return null; const n = Number(v); if (!Number.isFinite(n) || n < min || n > max) bad(`Check ${f}.`); return Math.round(n * 10 ** dp) / 10 ** dp; };

function calendarRange(params) {
  function date(name) {
    const values = params.getAll(name);
    const value = values[0];
    if (values.length !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return null;
    const time = Date.parse(`${value}T00:00:00Z`);
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
    return { value, time };
  }
  const from = date('from'), to = date('to');
  if (!from || !to || to.time < from.time || to.time - from.time >= CALENDAR_MAX_DAYS * 86_400_000) {
    bad(`Choose valid calendar dates covering up to ${CALENDAR_MAX_DAYS} days.`, 'INVALID_CALENDAR_RANGE');
  }
  return [from.value, to.value];
}

function createStudio({ pool, getBody, getSessionUserFromRequest, sendJSON, notify }) {
  async function ensureSchema() {
    const q = (s) => pool.query(s);
    await q(`CREATE TABLE IF NOT EXISTS howdi_studio_artists(user_id BIGINT PRIMARY KEY, accepting_requests BOOLEAN NOT NULL DEFAULT FALSE, headline VARCHAR(120) NOT NULL DEFAULT '', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_studio_portfolio(id BIGSERIAL PRIMARY KEY, code VARCHAR(12) UNIQUE NOT NULL, user_id BIGINT NOT NULL, title VARCHAR(120) NOT NULL, kind VARCHAR(12) NOT NULL, description VARCHAR(600) NOT NULL DEFAULT '', media_id BIGINT, status VARCHAR(8) NOT NULL DEFAULT 'private' CHECK (status IN ('private','removed')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_studio_requests(id BIGSERIAL PRIMARY KEY, code VARCHAR(12) UNIQUE NOT NULL, from_user_id BIGINT NOT NULL, to_user_id BIGINT NOT NULL, kind VARCHAR(13) NOT NULL CHECK (kind IN ('booking','collaboration')),
      message VARCHAR(600) NOT NULL, proposed_on DATE, status VARCHAR(9) NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','accepted','declined','withdrawn')), response_note VARCHAR(300) NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), decided_at TIMESTAMPTZ, CHECK (from_user_id <> to_user_id))`);
    await q(`CREATE INDEX IF NOT EXISTS howdi_studio_req_to ON howdi_studio_requests(to_user_id, status)`);
    await q(`CREATE INDEX IF NOT EXISTS howdi_studio_req_from ON howdi_studio_requests(from_user_id)`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_studio_media(id BIGSERIAL PRIMARY KEY, code VARCHAR(12) UNIQUE NOT NULL, user_id BIGINT NOT NULL, title VARCHAR(120) NOT NULL, mime VARCHAR(40) NOT NULL, file VARCHAR(120) NOT NULL, size_bytes INTEGER NOT NULL,
      rights_basis VARCHAR(20) NOT NULL DEFAULT 'unknown', rights_holder VARCHAR(120) NOT NULL DEFAULT '', license_note VARCHAR(300) NOT NULL DEFAULT '', source_url VARCHAR(300) NOT NULL DEFAULT '', rights_declared_at TIMESTAMPTZ,
      status VARCHAR(8) NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_studio_farms(id BIGSERIAL PRIMARY KEY, code VARCHAR(12) UNIQUE NOT NULL, user_id BIGINT NOT NULL, name VARCHAR(80) NOT NULL, farm_type VARCHAR(12) NOT NULL, state VARCHAR(60) NOT NULL, district VARCHAR(60) NOT NULL,
      size_acres NUMERIC(8,2), water_source VARCHAR(60) NOT NULL DEFAULT '', notes VARCHAR(400) NOT NULL DEFAULT '', status VARCHAR(8) NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_studio_crops(id BIGSERIAL PRIMARY KEY, code VARCHAR(12) UNIQUE NOT NULL, farm_id BIGINT NOT NULL REFERENCES howdi_studio_farms(id) ON DELETE CASCADE, user_id BIGINT NOT NULL, crop VARCHAR(60) NOT NULL, variety VARCHAR(60) NOT NULL DEFAULT '',
      season VARCHAR(10) NOT NULL, area_acres NUMERIC(8,2), sown_on DATE, expected_harvest_on DATE, status VARCHAR(9) NOT NULL DEFAULT 'planned', removed BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_studio_schemes(id BIGSERIAL PRIMARY KEY, code VARCHAR(12) UNIQUE NOT NULL, title VARCHAR(160) NOT NULL, summary VARCHAR(600) NOT NULL, authority VARCHAR(120) NOT NULL, applies_to VARCHAR(200) NOT NULL DEFAULT '',
      source_url VARCHAR(300) NOT NULL CHECK (source_url ~ '^https://'), last_reviewed_on DATE NOT NULL, reviewed_by VARCHAR(80) NOT NULL, status VARCHAR(9) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','withdrawn')))`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_studio_events(id BIGSERIAL PRIMARY KEY, actor_user_id BIGINT NOT NULL, action VARCHAR(40) NOT NULL, subject_ref VARCHAR(16) NOT NULL, detail JSONB NOT NULL DEFAULT '{}'::jsonb, at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  }
  const audit = (uid, action, ref, detail) => pool.query(`INSERT INTO howdi_studio_events(actor_user_id,action,subject_ref,detail) VALUES($1,$2,$3,$4::jsonb)`, [uid, action, String(ref), JSON.stringify(detail || {})]);
  const handleOf = async (uid) => (await pool.query(`SELECT public_username FROM howdi_connect_profiles WHERE user_id=$1`, [uid])).rows[0]?.public_username || null;
  const ownMedia = async (uid, code) => { const r = RE.MED.test(String(code)) ? (await pool.query(`SELECT * FROM howdi_studio_media WHERE code=$1 AND user_id=$2 AND status='active'`, [code, uid])).rows[0] : null; if (!r) bad('That file was not found.', 'NOT_FOUND', 404); return r; };

  const mediaDto = (m) => ({ code: m.code, title: m.title, mime: m.mime, size_bytes: m.size_bytes, created_at: iso(m.created_at),
    rights: { basis: m.rights_basis, holder: m.rights_holder || null, license_note: m.license_note || null, source_url: m.source_url || null, declared_at: iso(m.rights_declared_at), verified: false,
      status: m.rights_basis === 'unknown' ? 'Rights unknown' : 'Declared by you — not verified by HOWDI' }, publishable: false });
  function rightsFields(b) {
    const basis = RIGHTS.includes(b.basis) ? b.basis : bad('Choose how you hold the rights.');
    const holder = line(b.holder, 120), note = line(b.license_note, 300), src = line(b.source_url, 300);
    if (src && !/^https:\/\/[^\s]+$/i.test(src)) bad('A source link must start with https://');
    if (basis !== 'own_work' && basis !== 'unknown' && !(holder && (note || src))) bad('Name the rights holder and add the licence note or a source link.', 'RIGHTS_DETAILS_REQUIRED');
    return { basis, holder, note, src };
  }
  function saveFile(uid, f) {
    const m = f && f.dataUrl ? String(f.dataUrl).match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/) : null; const mime = m && m[1].toLowerCase();
    if (!m || !MIME[mime]) bad('Add a JPG, PNG, WEBP, PDF, MP3 or MP4 file.');
    const raw = Buffer.from(m[2], 'base64'); if (!raw.length || raw.length > 6 * 1024 * 1024) bad('The file must be 6 MB or smaller.');
    fs.mkdirSync(DIR, { recursive: true }); const name = `${uid}_${Date.now()}_${crypto.randomBytes(5).toString('hex')}${MIME[mime]}`; fs.writeFileSync(path.join(DIR, name), raw);
    return { name, mime, size: raw.length };
  }
  const farmDto = (f, crops) => ({ code: f.code, name: f.name, farm_type: f.farm_type, state: f.state, district: f.district, size_acres: f.size_acres == null ? null : Number(f.size_acres), water_source: f.water_source || null, notes: f.notes || null,
    ...(crops ? { crops } : {}) });
  const cropDto = (c) => ({ code: c.code, crop: c.crop, variety: c.variety || null, season: c.season, area_acres: c.area_acres == null ? null : Number(c.area_acres), sown_on: c.sown_on ? String(c.sown_on).slice(0, 10) : null,
    expected_harvest_on: c.expected_harvest_on ? String(c.expected_harvest_on).slice(0, 10) : null, status: c.status });
  const cropsOf = async (farmId) => (await pool.query(`SELECT code,crop,variety,season,area_acres,sown_on::text,expected_harvest_on::text,status FROM howdi_studio_crops WHERE farm_id=$1 AND NOT removed ORDER BY id`, [farmId])).rows.map(cropDto);
  const ownFarm = async (uid, code) => { const r = RE.FRM.test(String(code)) ? (await pool.query(`SELECT * FROM howdi_studio_farms WHERE code=$1 AND user_id=$2 AND status='active'`, [code, uid])).rows[0] : null; if (!r) bad('That farm was not found.', 'NOT_FOUND', 404); return r; };
  function farmInput(b, partial) {
    const out = {};
    const set = (k, v) => { if (!partial || b[k] !== undefined) out[k] = v(); };
    set('name', () => must(b.name, 'the farm name', 2, 80));
    set('farm_type', () => FARM_TYPES.includes(b.farm_type) ? b.farm_type : bad('Choose the type of farm.'));
    set('state', () => must(b.state, 'the state', 2, 60)); set('district', () => must(b.district, 'the district', 2, 60));
    set('size_acres', () => num(b.size_acres, 'the size in acres', 0.01, 100000));
    set('water_source', () => line(b.water_source, 60)); set('notes', () => text(b.notes, 400));
    return out;
  }
  function cropInput(b, partial) {
    const out = {}; const set = (k, v) => { if (!partial || b[k] !== undefined) out[k] = v(); };
    set('crop', () => must(b.crop, 'the crop', 2, 60)); set('variety', () => line(b.variety, 60));
    set('season', () => SEASONS.includes(b.season) ? b.season : bad('Choose the season.'));
    set('area_acres', () => num(b.area_acres, 'the area in acres', 0.01, 100000)); set('sown_on', () => day(b.sown_on)); set('expected_harvest_on', () => day(b.expected_harvest_on));
    set('status', () => CROP_STATUS.includes(b.status) ? b.status : (partial ? bad('Choose the crop status.') : 'planned'));
    return out;
  }

  async function cropCalendar(req, res, url, userId) {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      bad('Use GET to read the crop calendar.', 'METHOD_NOT_ALLOWED', 405);
    }
    const [from, to] = calendarRange(url.searchParams);
    try {
      const { rows } = await pool.query(`
        SELECT f.code AS farm_code, c.code AS crop_code, c.crop, c.status AS crop_status,
               event.kind, to_char(event.event_date, 'YYYY-MM-DD') AS date
        FROM howdi_studio_farms f
        JOIN howdi_studio_crops c ON c.farm_id = f.id AND c.user_id = f.user_id
        CROSS JOIN LATERAL (VALUES ('sowing', c.sown_on), ('expected_harvest', c.expected_harvest_on)) AS event(kind, event_date)
        WHERE f.user_id = $1 AND f.status = 'active' AND NOT c.removed
          AND event.event_date BETWEEN $2::date AND $3::date
        ORDER BY event.event_date, f.code, c.code, event.kind
        LIMIT $4
      `, [userId, from, to, CALENDAR_MAX_EVENTS + 1]);
      const events = rows.slice(0, CALENDAR_MAX_EVENTS)
        .map(({ farm_code, crop_code, crop, crop_status, kind, date }) => ({ farm_code, crop_code, crop, crop_status, kind, date }));
      sendJSON(res, 200, { status: 'success', visibility: 'private', from, to, events, truncated: rows.length > CALENDAR_MAX_EVENTS });
      return true;
    } catch (error) {
      if (['42P01', '42703', '42501'].includes(error?.code)) bad('The crop calendar is temporarily unavailable.', 'CROP_CALENDAR_UNAVAILABLE', 503);
      throw error;
    }
  }

  async function route(req, res, p, uid) {
    let m; const M = req.method;
    const ok = (body, s = 200) => { sendJSON(res, s, { status: 'success', ...body }); return true; };
    const body = async () => (await getBody(req).catch(() => ({}))) || {};
    // ---------------- creator
    if (p === '/api/v8/studio/artist') {
      if (M === 'GET') { const r = (await pool.query(`SELECT accepting_requests, headline FROM howdi_studio_artists WHERE user_id=$1`, [uid])).rows[0]; return ok({ accepting_requests: Boolean(r && r.accepting_requests), headline: r ? r.headline : '', handle: await handleOf(uid), visibility: 'private' }); }
      if (M === 'PUT') {
        const b = await body(); const h = await handleOf(uid); if (!h) bad('Set your public @username first.', 'HANDLE_REQUIRED', 409);
        const on = b.accepting_requests === true, hl = line(b.headline, 120);
        await pool.query(`INSERT INTO howdi_studio_artists(user_id,accepting_requests,headline) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET accepting_requests=EXCLUDED.accepting_requests, headline=EXCLUDED.headline, updated_at=NOW()`, [uid, on, hl]);
        await audit(uid, 'artist.requests_' + (on ? 'on' : 'off'), 'self', {}); return ok({ accepting_requests: on, headline: hl });
      }
    }
    if (p === '/api/v8/studio/portfolio') {
      if (M === 'GET') { const rows = (await pool.query(`SELECT p.code,p.title,p.kind,p.description,p.created_at,m.code mc FROM howdi_studio_portfolio p LEFT JOIN howdi_studio_media m ON m.id=p.media_id WHERE p.user_id=$1 AND p.status='private' ORDER BY p.id DESC LIMIT 100`, [uid])).rows;
        return ok({ items: rows.map((r) => ({ code: r.code, title: r.title, kind: r.kind, description: r.description || null, media: r.mc || null, created_at: iso(r.created_at), visibility: 'private' })), visibility: 'private' }); }
      if (M === 'POST') {
        const b = await body(); const title = must(b.title, 'the title', 2, 120), kind = KINDS.includes(b.kind) ? b.kind : bad('Choose a kind of work.'), desc = text(b.description, 600);
        if (Number((await pool.query(`SELECT COUNT(*) n FROM howdi_studio_portfolio WHERE user_id=$1 AND status='private'`, [uid])).rows[0].n) >= 100) bad('Your portfolio is full.', 'LIMIT', 409);
        let mid = null; if (b.media) mid = (await ownMedia(uid, b.media)).id;
        const code = newCode('PRT'); await pool.query(`INSERT INTO howdi_studio_portfolio(code,user_id,title,kind,description,media_id) VALUES($1,$2,$3,$4,$5,$6)`, [code, uid, title, kind, desc, mid]);
        await audit(uid, 'portfolio.added', code, {}); return ok({ item: { code, title, kind, visibility: 'private' } }, 201);
      }
    }
    if ((m = p.match(/^\/api\/v8\/studio\/portfolio\/(PRT-[A-Z2-7]{6})\/remove$/)) && M === 'POST') {
      const r = await pool.query(`UPDATE howdi_studio_portfolio SET status='removed' WHERE code=$1 AND user_id=$2 AND status='private' RETURNING code`, [m[1], uid]); if (!r.rows[0]) bad('That item was not found.', 'NOT_FOUND', 404);
      await audit(uid, 'portfolio.removed', m[1], {}); return ok({ removed: true });
    }
    // ---------------- requests
    if (p === '/api/v8/studio/requests' && M === 'POST') {
      const b = await body(); const handle = String(b.artist || '').trim().replace(/^@/, '').toLowerCase(); if (!/^[a-z0-9._-]{2,40}$/.test(handle)) bad('Enter their @username.');
      const kind = ['booking', 'collaboration'].includes(b.kind) ? b.kind : bad('Choose booking or collaboration.'); const msg = must(b.message, 'your message', 5, 600), on = day(b.proposed_on);
      if (on && on < new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10)) bad('Pick a date that has not passed.');
      const to = (await pool.query(`SELECT cp.user_id FROM howdi_connect_profiles cp JOIN howdi_studio_artists a ON a.user_id=cp.user_id AND a.accepting_requests WHERE lower(cp.public_username)=$1`, [handle])).rows[0];
      if (!to) bad('That person is not taking requests.', 'NOT_TAKING_REQUESTS', 404); // same answer for unknown, closed and non-artist, so nobody can probe who exists
      if (Number(to.user_id) === uid) bad('You cannot send a request to yourself.', 'SELF', 409);
      if (Number((await pool.query(`SELECT COUNT(*) n FROM howdi_studio_requests WHERE from_user_id=$1 AND status='requested'`, [uid])).rows[0].n) >= 10) bad('You have 10 open requests. Wait for replies or withdraw one.', 'LIMIT', 429);
      if ((await pool.query(`SELECT 1 FROM howdi_studio_requests WHERE from_user_id=$1 AND to_user_id=$2 AND status='requested'`, [uid, to.user_id])).rows[0]) bad('You already have an open request with them.', 'DUPLICATE', 409);
      const code = newCode('REQ'); await pool.query(`INSERT INTO howdi_studio_requests(code,from_user_id,to_user_id,kind,message,proposed_on) VALUES($1,$2,$3,$4,$5,$6)`, [code, uid, to.user_id, kind, msg, on]);
      await audit(uid, 'request.sent', code, { kind });
      if (notify) await notify(Number(to.user_id), 'STUDIO_REQUEST', kind === 'booking' ? 'New booking request' : 'New collaboration request', line(msg, 120), '/studio/requests', null);
      return ok({ request: { code, kind, status: 'requested' } }, 201);
    }
    if (p === '/api/v8/studio/requests' && M === 'GET') {
      const box = new URL(req.url, 'http://x').searchParams.get('box') === 'received' ? 'received' : 'sent';
      const rows = (await pool.query(`SELECT r.code,r.kind,r.message,r.proposed_on::text,r.status,r.response_note,r.created_at,r.decided_at, cp.public_username other FROM howdi_studio_requests r
        LEFT JOIN howdi_connect_profiles cp ON cp.user_id = ${box === 'sent' ? 'r.to_user_id' : 'r.from_user_id'} WHERE ${box === 'sent' ? 'r.from_user_id' : 'r.to_user_id'}=$1 ORDER BY r.id DESC LIMIT 100`, [uid])).rows;
      return ok({ box, requests: rows.map((r) => ({ code: r.code, kind: r.kind, message: r.message, proposed_on: r.proposed_on, status: r.status, response_note: r.response_note || null, with: r.other ? '@' + r.other : null, created_at: iso(r.created_at), decided_at: iso(r.decided_at) })), payment: 'not_collected' });
    }
    if ((m = p.match(/^\/api\/v8\/studio\/requests\/(REQ-[A-Z2-7]{6})\/(respond|withdraw)$/)) && M === 'POST') {
      const b = await body(); const respond = m[2] === 'respond';
      const r = (await pool.query(`SELECT * FROM howdi_studio_requests WHERE code=$1 AND ${respond ? 'to_user_id' : 'from_user_id'}=$2`, [m[1], uid])).rows[0]; if (!r) bad('That request was not found.', 'NOT_FOUND', 404);
      if (r.status !== 'requested') bad(`This request is already ${r.status}.`, 'ALREADY_DECIDED', 409);
      let to = 'withdrawn', note = ''; if (respond) { to = ['accepted', 'declined'].includes(b.decision) ? b.decision : bad('Accept or decline.'); note = line(b.note, 300); }
      await pool.query(`UPDATE howdi_studio_requests SET status=$2, response_note=$3, decided_at=NOW() WHERE id=$1 AND status='requested'`, [r.id, to, note]);
      await audit(uid, 'request.' + to, m[1], {});
      if (respond && notify) await notify(Number(r.from_user_id), 'STUDIO_REQUEST_REPLY', to === 'accepted' ? 'Your request was accepted' : 'Your request was declined', line(note, 120) || 'Open the request to see the reply.', '/studio/requests', null);
      return ok({ status: to });
    }
    // ---------------- media + rights
    if (p === '/api/v8/studio/media') {
      if (M === 'GET') return ok({ media: (await pool.query(`SELECT * FROM howdi_studio_media WHERE user_id=$1 AND status='active' ORDER BY id DESC LIMIT 200`, [uid])).rows.map(mediaDto), visibility: 'private' });
      if (M === 'POST') {
        const b = await body(); const title = must(b.title, 'the title', 2, 120);
        if (Number((await pool.query(`SELECT COUNT(*) n FROM howdi_studio_media WHERE user_id=$1 AND status='active'`, [uid])).rows[0].n) >= 200) bad('Your library is full.', 'LIMIT', 409);
        const rf = b.rights ? rightsFields(b.rights) : { basis: 'unknown', holder: '', note: '', src: '' }; const f = saveFile(uid, b.file); const code = newCode('MED');
        await pool.query(`INSERT INTO howdi_studio_media(code,user_id,title,mime,file,size_bytes,rights_basis,rights_holder,license_note,source_url,rights_declared_at) VALUES($1,$2,$3,$4,$5,$6,$7::varchar,$8,$9,$10,CASE WHEN $7::varchar='unknown' THEN NULL ELSE NOW() END)`,
          [code, uid, title, f.mime, f.name, f.size, rf.basis, rf.holder, rf.note, rf.src]);
        await audit(uid, 'media.uploaded', code, { rights: rf.basis }); return ok({ media: mediaDto((await pool.query(`SELECT * FROM howdi_studio_media WHERE code=$1`, [code])).rows[0]) }, 201);
      }
    }
    if ((m = p.match(/^\/api\/v8\/studio\/media\/(MED-[A-Z2-7]{6})\/(file|rights|remove)$/))) {
      const mm = await ownMedia(uid, m[1]);
      if (m[2] === 'file' && M === 'GET') { const fp = path.join(DIR, path.basename(mm.file)); if (!fs.existsSync(fp)) bad('That file was not found.', 'NOT_FOUND', 404);
        res.writeHead(200, { 'Content-Type': mm.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' }); res.end(fs.readFileSync(fp)); return true; }
      if (m[2] === 'rights' && M === 'POST') { const rf = rightsFields(await body());
        await pool.query(`UPDATE howdi_studio_media SET rights_basis=$2::varchar, rights_holder=$3, license_note=$4, source_url=$5, rights_declared_at=CASE WHEN $2::varchar='unknown' THEN NULL ELSE NOW() END WHERE id=$1`, [mm.id, rf.basis, rf.holder, rf.note, rf.src]);
        await audit(uid, 'media.rights_declared', m[1], { rights: rf.basis }); return ok({ media: mediaDto((await pool.query(`SELECT * FROM howdi_studio_media WHERE id=$1`, [mm.id])).rows[0]) }); }
      if (m[2] === 'remove' && M === 'POST') { await pool.query(`UPDATE howdi_studio_media SET status='removed' WHERE id=$1`, [mm.id]); await pool.query(`UPDATE howdi_studio_portfolio SET media_id=NULL WHERE media_id=$1`, [mm.id]);
        try { fs.rmSync(path.join(DIR, path.basename(mm.file)), { force: true }); } catch { /* the record is already removed */ } await audit(uid, 'media.removed', m[1], {}); return ok({ removed: true }); }
    }
    // ---------------- farms and crops
    if (p === '/api/v8/studio/farms') {
      if (M === 'GET') { const rows = (await pool.query(`SELECT * FROM howdi_studio_farms WHERE user_id=$1 AND status='active' ORDER BY id`, [uid])).rows; const out = []; for (const f of rows) out.push(farmDto(f, await cropsOf(f.id))); return ok({ farms: out, visibility: 'private' }); }
      if (M === 'POST') { const v = farmInput(await body(), false);
        if (Number((await pool.query(`SELECT COUNT(*) n FROM howdi_studio_farms WHERE user_id=$1 AND status='active'`, [uid])).rows[0].n) >= 10) bad('You can keep up to 10 farms.', 'LIMIT', 409);
        const code = newCode('FRM'); await pool.query(`INSERT INTO howdi_studio_farms(code,user_id,name,farm_type,state,district,size_acres,water_source,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [code, uid, v.name, v.farm_type, v.state, v.district, v.size_acres, v.water_source, v.notes]);
        await audit(uid, 'farm.created', code, {}); return ok({ farm: farmDto((await pool.query(`SELECT * FROM howdi_studio_farms WHERE code=$1`, [code])).rows[0], []) }, 201); }
    }
    if ((m = p.match(/^\/api\/v8\/studio\/farms\/(FRM-[A-Z2-7]{6})\/(edit|crops|remove)$/))) {
      const f = await ownFarm(uid, m[1]);
      if (m[2] === 'edit' && M === 'POST') { const v = farmInput(await body(), true); const ks = Object.keys(v); if (!ks.length) bad('Nothing to change.');
        await pool.query(`UPDATE howdi_studio_farms SET ${ks.map((k, i) => `${k}=$${i + 2}`).join(', ')}, updated_at=NOW() WHERE id=$1`, [f.id, ...ks.map((k) => v[k])]); await audit(uid, 'farm.edited', m[1], { fields: ks });
        const nf = (await pool.query(`SELECT * FROM howdi_studio_farms WHERE id=$1`, [f.id])).rows[0]; return ok({ farm: farmDto(nf, await cropsOf(f.id)) }); }
      if (m[2] === 'remove' && M === 'POST') { await pool.query(`UPDATE howdi_studio_farms SET status='removed', updated_at=NOW() WHERE id=$1`, [f.id]); await audit(uid, 'farm.removed', m[1], {}); return ok({ removed: true }); }
      if (m[2] === 'crops') {
        if (M === 'GET') return ok({ crops: await cropsOf(f.id) });
        if (M === 'POST') { const v = cropInput(await body(), false); if (v.sown_on && v.expected_harvest_on && v.expected_harvest_on < v.sown_on) bad('Harvest cannot be before sowing.');
          if (Number((await pool.query(`SELECT COUNT(*) n FROM howdi_studio_crops WHERE farm_id=$1 AND NOT removed`, [f.id])).rows[0].n) >= 50) bad('A farm can list up to 50 crops.', 'LIMIT', 409);
          const code = newCode('CRP'); await pool.query(`INSERT INTO howdi_studio_crops(code,farm_id,user_id,crop,variety,season,area_acres,sown_on,expected_harvest_on,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [code, f.id, uid, v.crop, v.variety, v.season, v.area_acres, v.sown_on, v.expected_harvest_on, v.status]);
          await audit(uid, 'crop.added', code, { farm: m[1] }); return ok({ crop: (await cropsOf(f.id)).find((c) => c.code === code) }, 201); }
      }
    }
    if ((m = p.match(/^\/api\/v8\/studio\/crops\/(CRP-[A-Z2-7]{6})\/(edit|remove)$/)) && M === 'POST') {
      const c = RE.CRP.test(m[1]) ? (await pool.query(`SELECT * FROM howdi_studio_crops WHERE code=$1 AND user_id=$2 AND NOT removed`, [m[1], uid])).rows[0] : null; if (!c) bad('That crop was not found.', 'NOT_FOUND', 404);
      if (m[2] === 'remove') { await pool.query(`UPDATE howdi_studio_crops SET removed=TRUE WHERE id=$1`, [c.id]); await audit(uid, 'crop.removed', m[1], {}); return ok({ removed: true }); }
      const v = cropInput(await body(), true); const ks = Object.keys(v); if (!ks.length) bad('Nothing to change.');
      await pool.query(`UPDATE howdi_studio_crops SET ${ks.map((k, i) => `${k}=$${i + 2}`).join(', ')} WHERE id=$1`, [c.id, ...ks.map((k) => v[k])]); await audit(uid, 'crop.edited', m[1], { fields: ks });
      return ok({ crop: (await cropsOf(c.farm_id)).find((x) => x.code === m[1]) });
    }
    // ---------------- schemes (read only)
    if (p === '/api/v8/studio/schemes' && M === 'GET') {
      const rows = (await pool.query(`SELECT title,summary,authority,applies_to,source_url,last_reviewed_on::text,code FROM howdi_studio_schemes WHERE status='published' ORDER BY title LIMIT 100`)).rows;
      return ok({ schemes: rows.map((r) => ({ code: r.code, title: r.title, summary: r.summary, authority: r.authority, applies_to: r.applies_to || null, source_url: r.source_url, last_reviewed_on: r.last_reviewed_on })),
        note: 'Information only. HOWDI does not apply for schemes on your behalf. Check the official source before you act.' });
    }
    return false;
  }

  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (!p.startsWith('/api/v8/studio/')) return false;
    if (p === CROP_CALENDAR) res.setHeader('Cache-Control', 'private, no-store');
    try {
      const user = await getSessionUserFromRequest(req);
      if (!user) { sendJSON(res, 401, { status: 'error', code: 'SIGN_IN_REQUIRED', message: 'Sign in to continue.' }); return true; }
      if (p === CROP_CALENDAR) return await cropCalendar(req, res, url, user.id);
      const done = await route(req, res, p, Number(user.id));
      if (!done) sendJSON(res, 404, { status: 'error', code: 'NOT_FOUND', message: 'Not found.' });
      return true;
    } catch (e) {
      if (e instanceof Bad) { sendJSON(res, e.s, { status: 'error', code: e.c, message: e.message }); return true; }
      console.error('studio error', e); sendJSON(res, 500, { status: 'error', code: 'SERVER_ERROR', message: 'Something went wrong.' }); return true;
    }
  }
  return { ensureSchema, handle };
}
module.exports = { createStudio };
