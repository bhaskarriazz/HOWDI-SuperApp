'use strict';
// Sports — profiles, teams, venues, fixtures/results, tournaments and academy sessions (Batch 24). FREE ONLY: no tickets, betting, fees, payouts or public publishing exist here.
//   Adults only: a sports profile needs the member's own "I am 18 or older" confirmation before they can create or join anything. Nothing about under-18s is collected.
//   Discoverability is OPT-IN (profile / team / venue / tournament / academy `discoverable`, default off) and only ever shown to signed-in members; everything else needs the exact code or membership.
//   /api/v8/sports/…
//   profile        GET|PUT                      find?kind=players|teams|venues|tournaments|academies&sport=&city=
//   teams          GET|POST · GET /{TEM} · POST /{TEM}/edit|invite|respond|request|decide|leave|remove
//   venues         GET (mine)|POST · GET /{VEN} · GET /{VEN}/availability?day= · POST /{VEN}/edit|book · GET /{VEN}/bookings · POST /bookings/{VBK}/decide|cancel · GET /bookings
//   tournaments    GET (mine)|POST · GET /{TRN} (teams, fixtures, standings) · POST /{TRN}/status|register|decide|withdraw|fixtures
//   matches        GET (mine)|POST (friendly or tournament) · GET /{MAT} · POST /{MAT}/result|confirm|dispute|cancel   (standings count CONFIRMED results only)
//   academies      GET (mine)|POST · GET /{ACD}/sessions · POST /{ACD}/sessions · POST /sessions/{TRS}/join|leave|cancel|attendance · GET /sessions/mine
// Identity is the bearer session; every row is reached through membership/ownership and another member's code answers 404. Changes are written to howdi_sports_events.
const crypto = require('node:crypto');
const A32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const newCode = (p) => { const b = crypto.randomBytes(6); let s = ''; for (let i = 0; i < 6; i++) s += A32[b[i] % 32]; return `${p}-${s}`; };
const CODE = { TEM: 'TEM', VEN: 'VEN', VBK: 'VBK', TRN: 'TRN', MAT: 'MAT', ACD: 'ACD', TRS: 'TRS' };
const isCode = (p, v) => new RegExp(`^${p}-[A-Z2-7]{6}$`).test(String(v || ''));
const SPORTS = ['cricket', 'football', 'badminton', 'tennis', 'basketball', 'volleyball', 'hockey', 'kabaddi', 'table_tennis', 'swimming', 'athletics', 'yoga', 'other'];
const LEVELS = ['beginner', 'intermediate', 'advanced', 'competitive'];
class Bad extends Error { constructor(s, c, m) { super(m); this.s = s; this.c = c; } }
const bad = (m, c = 'INVALID_INPUT', s = 400) => { throw new Bad(s, c, m); };
const nf = (m = 'Not found.') => bad(m, 'NOT_FOUND', 404);
const text = (v, max) => String(v ?? '').normalize('NFKC').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const line = (v, max) => text(v, max * 2).replace(/\s+/g, ' ').slice(0, max);
const must = (v, f, min, max) => { const t = line(v, max + 1); if (t.length < min || t.length > max) bad(`Check ${f}.`); return t; };
const iso = (v) => { if (!v) return null; const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : null; };
const when = (v, f) => { const t = Date.parse(String(v || '')); if (!Number.isFinite(t) || !/^\d{4}-\d{2}-\d{2}T/.test(String(v))) bad(`Check ${f} (a date and time).`); return new Date(t).toISOString(); };
const day = (v, f) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) || !Number.isFinite(Date.parse(v))) bad(`Check ${f} (use 2026-11-05).`); return String(v); };
const sport = (v) => (SPORTS.includes(v) ? v : bad('Choose a sport.'));
const hhmm = (v, f) => { const m = String(v || '').match(/^([01]\d|2[0-3]):([0-5]\d)$/); if (!m) bad(`Check ${f} (use 18:00).`); return Number(m[1]) * 60 + Number(m[2]); };
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);

function createSports({ pool, getBody, getSessionUserFromRequest, sendJSON, notify }) {
  async function ensureSchema() {
    const q = (s) => pool.query(s);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_profiles(user_id BIGINT PRIMARY KEY, adult_confirmed_at TIMESTAMPTZ, roles TEXT[] NOT NULL DEFAULT '{}', sports TEXT[] NOT NULL DEFAULT '{}', level VARCHAR(12) NOT NULL DEFAULT 'beginner', city VARCHAR(60) NOT NULL DEFAULT '', bio VARCHAR(300) NOT NULL DEFAULT '', discoverable BOOLEAN NOT NULL DEFAULT FALSE, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_teams(id BIGSERIAL PRIMARY KEY, code VARCHAR(10) UNIQUE NOT NULL, name VARCHAR(60) NOT NULL, sport VARCHAR(14) NOT NULL, city VARCHAR(60) NOT NULL DEFAULT '', looking_for_players BOOLEAN NOT NULL DEFAULT FALSE, discoverable BOOLEAN NOT NULL DEFAULT FALSE, status VARCHAR(8) NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')), created_by BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_team_members(id BIGSERIAL PRIMARY KEY, team_id BIGINT NOT NULL REFERENCES howdi_sports_teams(id), user_id BIGINT NOT NULL, role VARCHAR(8) NOT NULL DEFAULT 'player' CHECK (role IN ('captain','player','coach')), status VARCHAR(9) NOT NULL CHECK (status IN ('invited','requested','active','left','declined')), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(team_id,user_id))`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_venues(id BIGSERIAL PRIMARY KEY, code VARCHAR(10) UNIQUE NOT NULL, owner_user_id BIGINT NOT NULL, name VARCHAR(80) NOT NULL, sports TEXT[] NOT NULL DEFAULT '{}', city VARCHAR(60) NOT NULL, address VARCHAR(160) NOT NULL DEFAULT '', open_min SMALLINT NOT NULL, close_min SMALLINT NOT NULL, slot_minutes SMALLINT NOT NULL, days SMALLINT[] NOT NULL, discoverable BOOLEAN NOT NULL DEFAULT FALSE, status VARCHAR(8) NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), CHECK (close_min > open_min))`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_venue_bookings(id BIGSERIAL PRIMARY KEY, code VARCHAR(10) UNIQUE NOT NULL, venue_id BIGINT NOT NULL REFERENCES howdi_sports_venues(id), user_id BIGINT NOT NULL, team_id BIGINT, day DATE NOT NULL, start_min SMALLINT NOT NULL, end_min SMALLINT NOT NULL, note VARCHAR(160) NOT NULL DEFAULT '', status VARCHAR(9) NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','confirmed','declined','cancelled')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), decided_at TIMESTAMPTZ)`);
    await q(`CREATE INDEX IF NOT EXISTS howdi_sports_vb_slot ON howdi_sports_venue_bookings(venue_id, day, status)`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_tournaments(id BIGSERIAL PRIMARY KEY, code VARCHAR(10) UNIQUE NOT NULL, organiser_user_id BIGINT NOT NULL, name VARCHAR(80) NOT NULL, sport VARCHAR(14) NOT NULL, city VARCHAR(60) NOT NULL DEFAULT '', max_teams SMALLINT NOT NULL CHECK (max_teams BETWEEN 2 AND 32), starts_on DATE, ends_on DATE, discoverable BOOLEAN NOT NULL DEFAULT FALSE,
      status VARCHAR(12) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','registration','running','completed','cancelled')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_tournament_teams(id BIGSERIAL PRIMARY KEY, tournament_id BIGINT NOT NULL REFERENCES howdi_sports_tournaments(id), team_id BIGINT NOT NULL REFERENCES howdi_sports_teams(id), status VARCHAR(9) NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','rejected','withdrawn')), registered_by BIGINT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(tournament_id,team_id))`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_matches(id BIGSERIAL PRIMARY KEY, code VARCHAR(10) UNIQUE NOT NULL, tournament_id BIGINT REFERENCES howdi_sports_tournaments(id), round_no SMALLINT, home_team_id BIGINT NOT NULL REFERENCES howdi_sports_teams(id), away_team_id BIGINT NOT NULL REFERENCES howdi_sports_teams(id), scheduled_at TIMESTAMPTZ, venue_text VARCHAR(120) NOT NULL DEFAULT '', created_by BIGINT NOT NULL,
      status VARCHAR(9) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','completed','cancelled')), home_score INT, away_score INT, result_state VARCHAR(9) NOT NULL DEFAULT 'none' CHECK (result_state IN ('none','proposed','confirmed','disputed')), result_by BIGINT, result_confirmed_by BIGINT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), CHECK (home_team_id <> away_team_id))`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_academies(id BIGSERIAL PRIMARY KEY, code VARCHAR(10) UNIQUE NOT NULL, coach_user_id BIGINT NOT NULL, name VARCHAR(80) NOT NULL, sport VARCHAR(14) NOT NULL, city VARCHAR(60) NOT NULL, about VARCHAR(300) NOT NULL DEFAULT '', discoverable BOOLEAN NOT NULL DEFAULT FALSE, status VARCHAR(8) NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_academy_sessions(id BIGSERIAL PRIMARY KEY, code VARCHAR(10) UNIQUE NOT NULL, academy_id BIGINT NOT NULL REFERENCES howdi_sports_academies(id), title VARCHAR(100) NOT NULL, starts_at TIMESTAMPTZ NOT NULL, ends_at TIMESTAMPTZ NOT NULL, capacity SMALLINT NOT NULL CHECK (capacity BETWEEN 1 AND 200), location VARCHAR(120) NOT NULL DEFAULT '', status VARCHAR(9) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','cancelled')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), CHECK (ends_at > starts_at))`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_session_members(id BIGSERIAL PRIMARY KEY, session_id BIGINT NOT NULL REFERENCES howdi_sports_academy_sessions(id), user_id BIGINT NOT NULL, status VARCHAR(10) NOT NULL CHECK (status IN ('booked','waitlisted','cancelled','attended','absent')), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(session_id,user_id))`);
    await q(`CREATE TABLE IF NOT EXISTS howdi_sports_events(id BIGSERIAL PRIMARY KEY, actor_user_id BIGINT NOT NULL, action VARCHAR(40) NOT NULL, subject_ref VARCHAR(16) NOT NULL, detail JSONB NOT NULL DEFAULT '{}'::jsonb, at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  }
  const audit = (uid, action, ref, detail, q = pool) => q.query(`INSERT INTO howdi_sports_events(actor_user_id,action,subject_ref,detail) VALUES($1,$2,$3,$4::jsonb)`, [uid, action, String(ref), JSON.stringify(detail || {})]);
  const one = async (sql, p) => (await pool.query(sql, p)).rows[0] || null;
  const all = async (sql, p) => (await pool.query(sql, p)).rows;
  const handleOf = async (uid) => (await one(`SELECT public_username h FROM howdi_connect_profiles WHERE user_id=$1`, [uid]))?.h || null;
  const userByHandle = async (h) => { const x = String(h || '').trim().replace(/^@/, '').toLowerCase(); if (!/^[a-z0-9._-]{2,40}$/.test(x)) bad('Enter their @username.'); const r = await one(`SELECT user_id FROM howdi_connect_profiles WHERE lower(public_username)=$1`, [x]); if (!r) nf('No member with that @username.'); return Number(r.user_id); };
  const note = async (uid, kind, title, body, route) => { if (notify) { try { await notify(Number(uid), kind, title, body, route, null); } catch { /* best effort */ } } };
  const adult = async (uid) => { const p = await one(`SELECT adult_confirmed_at FROM howdi_sports_profiles WHERE user_id=$1`, [uid]); if (!p || !p.adult_confirmed_at) bad('Confirm you are 18 or older in your sports profile first.', 'ADULT_CONFIRMATION_REQUIRED', 403); };

  // ---------- loaders (404 rather than 403 so codes cannot be probed)
  const team = async (code) => { const t = isCode('TEM', code) ? await one(`SELECT * FROM howdi_sports_teams WHERE code=$1 AND status='active'`, [code]) : null; if (!t) nf('That team was not found.'); return t; };
  const memberRow = (tid, uid) => one(`SELECT * FROM howdi_sports_team_members WHERE team_id=$1 AND user_id=$2`, [tid, uid]);
  const isActive = async (tid, uid) => { const m = await memberRow(tid, uid); return m && m.status === 'active' ? m : null; };
  const isCaptain = async (tid, uid) => { const m = await isActive(tid, uid); return Boolean(m && m.role === 'captain'); };
  const myTeamTeam = async (code, uid, captain) => { const t = await team(code); const m = await isActive(t.id, uid); if (!m) nf('That team was not found.'); if (captain && m.role !== 'captain') bad('Only a captain can do this.', 'NOT_ALLOWED', 403); return { t, m }; };
  async function teamDto(t, uid) {
    const ms = await all(`SELECT m.role,m.status,m.user_id,cp.public_username h FROM howdi_sports_team_members m LEFT JOIN howdi_connect_profiles cp ON cp.user_id=m.user_id WHERE m.team_id=$1 AND m.status IN ('active','invited','requested') ORDER BY m.id`, [t.id]);
    const me = ms.find((x) => Number(x.user_id) === uid); const cap = me && me.status === 'active' && me.role === 'captain';
    return { code: t.code, name: t.name, sport: t.sport, city: t.city || null, looking_for_players: t.looking_for_players, discoverable: t.discoverable, my_role: me && me.status === 'active' ? me.role : null, my_status: me ? me.status : null,
      members: ms.filter((x) => x.status === 'active').map((x) => ({ handle: x.h ? '@' + x.h : null, role: x.role })), ...(cap ? { pending: ms.filter((x) => x.status !== 'active').map((x) => ({ handle: x.h ? '@' + x.h : null, status: x.status })) } : {}) };
  }

  async function route(req, res, p, uid) {
    let m; const M = req.method; const q = new URL(req.url, 'http://x').searchParams;
    const ok = (b, s = 200) => { sendJSON(res, s, { status: 'success', ...b }); return true; };
    const body = async () => (await getBody(req).catch(() => ({}))) || {};
    const P = p.slice('/api/v8/sports'.length) || '/';

    // ================= profile + find
    if (P === '/profile' && M === 'GET') { const r = await one(`SELECT * FROM howdi_sports_profiles WHERE user_id=$1`, [uid]);
      return ok({ profile: r ? { adult_confirmed: Boolean(r.adult_confirmed_at), roles: r.roles, sports: r.sports, level: r.level, city: r.city || null, bio: r.bio || null, discoverable: r.discoverable } : null, handle: await handleOf(uid) }); }
    if (P === '/profile' && M === 'PUT') {
      const b = await body(); const handle = await handleOf(uid); if (!handle) bad('Set your public @username first.', 'HANDLE_REQUIRED', 409);
      const prev = await one(`SELECT adult_confirmed_at FROM howdi_sports_profiles WHERE user_id=$1`, [uid]);
      if (b.adult_confirmed !== true && !(prev && prev.adult_confirmed_at)) bad('Tick the box to confirm you are 18 or older. Sports features are for adults only.', 'ADULT_CONFIRMATION_REQUIRED', 403);
      const roles = [...new Set((Array.isArray(b.roles) ? b.roles : []).map(String))].filter((x) => ['player', 'coach'].includes(x)); const sp = [...new Set((Array.isArray(b.sports) ? b.sports : []).map(String))]; if (sp.some((x) => !SPORTS.includes(x)) || sp.length > 6) bad('Choose up to 6 sports from the list.');
      const level = LEVELS.includes(b.level) ? b.level : 'beginner';
      await pool.query(`INSERT INTO howdi_sports_profiles(user_id,adult_confirmed_at,roles,sports,level,city,bio,discoverable) VALUES($1,NOW(),$2,$3,$4,$5,$6,$7)
        ON CONFLICT(user_id) DO UPDATE SET roles=EXCLUDED.roles, sports=EXCLUDED.sports, level=EXCLUDED.level, city=EXCLUDED.city, bio=EXCLUDED.bio, discoverable=EXCLUDED.discoverable, adult_confirmed_at=COALESCE(howdi_sports_profiles.adult_confirmed_at, NOW()), updated_at=NOW()`,
        [uid, roles, sp, level, line(b.city, 60), text(b.bio, 300), b.discoverable === true]);
      await audit(uid, 'profile.saved', 'self', { discoverable: b.discoverable === true }); return ok({ saved: true });
    }
    if (P === '/find' && M === 'GET') {
      const kind = q.get('kind') || 'teams'; const sp = q.get('sport') || ''; const city = line(q.get('city') || '', 60).toLowerCase(); const lim = ' ORDER BY 1 DESC LIMIT 50';
      if (sp && !SPORTS.includes(sp)) bad('Choose a sport.');
      if (kind === 'players') return ok({ players: (await all(`SELECT cp.public_username h, p.roles, p.sports, p.level, p.city FROM howdi_sports_profiles p JOIN howdi_connect_profiles cp ON cp.user_id=p.user_id WHERE p.discoverable AND p.adult_confirmed_at IS NOT NULL AND p.user_id<>$1 AND ($2='' OR $2=ANY(p.sports)) AND ($3='' OR lower(p.city)=$3)${lim}`.replace('ORDER BY 1', 'ORDER BY p.updated_at'), [uid, sp, city])).map((r) => ({ handle: '@' + r.h, roles: r.roles, sports: r.sports, level: r.level, city: r.city || null })) });
      if (kind === 'teams') return ok({ teams: (await all(`SELECT code,name,sport,city,looking_for_players FROM howdi_sports_teams WHERE discoverable AND status='active' AND ($1='' OR sport=$1) AND ($2='' OR lower(city)=$2) ORDER BY id DESC LIMIT 50`, [sp, city])).map((r) => ({ code: r.code, name: r.name, sport: r.sport, city: r.city || null, looking_for_players: r.looking_for_players })) });
      if (kind === 'venues') return ok({ venues: (await all(`SELECT code,name,sports,city FROM howdi_sports_venues WHERE discoverable AND status='active' AND ($1='' OR $1=ANY(sports)) AND ($2='' OR lower(city)=$2) ORDER BY id DESC LIMIT 50`, [sp, city])) });
      if (kind === 'tournaments') return ok({ tournaments: (await all(`SELECT code,name,sport,city,starts_on::text,status,max_teams FROM howdi_sports_tournaments WHERE discoverable AND status IN ('registration','running') AND ($1='' OR sport=$1) AND ($2='' OR lower(city)=$2) ORDER BY id DESC LIMIT 50`, [sp, city])) });
      if (kind === 'academies') return ok({ academies: (await all(`SELECT code,name,sport,city,about FROM howdi_sports_academies WHERE discoverable AND status='active' AND ($1='' OR sport=$1) AND ($2='' OR lower(city)=$2) ORDER BY id DESC LIMIT 50`, [sp, city])).map((r) => ({ ...r, verified: false })) });
      bad('Choose players, teams, venues, tournaments or academies.');
    }

    // ================= teams
    if (P === '/teams' && M === 'GET') {
      const rows = await all(`SELECT t.* FROM howdi_sports_teams t JOIN howdi_sports_team_members m ON m.team_id=t.id AND m.user_id=$1 AND m.status IN ('active','invited','requested') WHERE t.status='active' ORDER BY t.id DESC LIMIT 50`, [uid]);
      const out = []; for (const t of rows) out.push(await teamDto(t, uid)); return ok({ teams: out });
    }
    if (P === '/teams' && M === 'POST') {
      await adult(uid); const b = await body(); const name = must(b.name, 'the team name', 2, 60), sp = sport(b.sport);
      if (Number((await one(`SELECT COUNT(*) n FROM howdi_sports_team_members WHERE user_id=$1 AND role='captain' AND status='active'`, [uid])).n) >= 10) bad('You can captain up to 10 teams.', 'LIMIT', 409);
      const code = newCode('TEM'); const t = (await pool.query(`INSERT INTO howdi_sports_teams(code,name,sport,city,looking_for_players,discoverable,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [code, name, sp, line(b.city, 60), b.looking_for_players === true, b.discoverable === true, uid])).rows[0];
      await pool.query(`INSERT INTO howdi_sports_team_members(team_id,user_id,role,status) VALUES($1,$2,'captain','active')`, [t.id, uid]); await audit(uid, 'team.created', code, {}); return ok({ team: await teamDto(t, uid) }, 201);
    }
    if ((m = P.match(/^\/teams\/(TEM-[A-Z2-7]{6})$/)) && M === 'GET') { const t = await team(m[1]); const mem = await memberRow(t.id, uid); if (!mem && !t.discoverable) nf('That team was not found.'); if (mem && !['active', 'invited', 'requested'].includes(mem.status) && !t.discoverable) nf('That team was not found.'); return ok({ team: await teamDto(t, uid) }); }
    if ((m = P.match(/^\/teams\/(TEM-[A-Z2-7]{6})\/(edit|invite|respond|request|decide|leave|remove)$/)) && M === 'POST') {
      const act = m[2]; const b = await body(); const t = await team(m[1]);
      if (act === 'respond') { const mem = await memberRow(t.id, uid); if (!mem || mem.status !== 'invited') nf('You have no invitation to that team.'); const yes = b.accept !== false; if (yes) await adult(uid);
        await pool.query(`UPDATE howdi_sports_team_members SET status=$2, updated_at=NOW() WHERE id=$1`, [mem.id, yes ? 'active' : 'declined']); await audit(uid, 'team.invite_' + (yes ? 'accepted' : 'declined'), m[1], {}); return ok({ status: yes ? 'active' : 'declined' }); }
      if (act === 'request') { await adult(uid); if (!t.looking_for_players || !t.discoverable) nf('That team is not looking for players.'); const mem = await memberRow(t.id, uid);
        if (mem && ['active', 'requested', 'invited'].includes(mem.status)) bad('You are already involved with this team.', 'ALREADY', 409);
        if (mem) await pool.query(`UPDATE howdi_sports_team_members SET status='requested', role='player', updated_at=NOW() WHERE id=$1`, [mem.id]); else await pool.query(`INSERT INTO howdi_sports_team_members(team_id,user_id,role,status) VALUES($1,$2,'player','requested')`, [t.id, uid]);
        await audit(uid, 'team.join_requested', m[1], {});
        for (const c of await all(`SELECT user_id FROM howdi_sports_team_members WHERE team_id=$1 AND role='captain' AND status='active'`, [t.id])) await note(c.user_id, 'SPORTS_JOIN_REQUEST', 'New request to join your team', t.name, '/sports/teams'); return ok({ status: 'requested' }, 201); }
      if (act === 'leave') { const mem = await isActive(t.id, uid); if (!mem) nf('You are not in that team.'); if (mem.role === 'captain' && Number((await one(`SELECT COUNT(*) n FROM howdi_sports_team_members WHERE team_id=$1 AND role='captain' AND status='active'`, [t.id])).n) < 2) bad('Make someone else captain, or archive the team, before you leave.', 'LAST_CAPTAIN', 409);
        await pool.query(`UPDATE howdi_sports_team_members SET status='left', updated_at=NOW() WHERE id=$1`, [mem.id]); await audit(uid, 'team.left', m[1], {}); return ok({ status: 'left' }); }
      await myTeamTeam(m[1], uid, true);
      if (act === 'edit') { const sets = []; const v = [t.id]; const add = (c, x) => { v.push(x); sets.push(`${c}=$${v.length}`); };
        if (b.name !== undefined) add('name', must(b.name, 'the team name', 2, 60)); if (b.city !== undefined) add('city', line(b.city, 60)); if (b.looking_for_players !== undefined) add('looking_for_players', b.looking_for_players === true); if (b.discoverable !== undefined) add('discoverable', b.discoverable === true);
        if (b.status === 'archived') add('status', 'archived'); if (!sets.length) bad('Nothing to change.'); await pool.query(`UPDATE howdi_sports_teams SET ${sets.join(', ')} WHERE id=$1`, v); await audit(uid, 'team.edited', m[1], {}); return ok({ team: await teamDto(await one(`SELECT * FROM howdi_sports_teams WHERE id=$1`, [t.id]), uid) }); }
      if (act === 'invite') { const target = await userByHandle(b.handle); if (target === uid) bad('You are already in the team.', 'SELF', 409);
        if (Number((await one(`SELECT COUNT(*) n FROM howdi_sports_team_members WHERE team_id=$1 AND status IN ('active','invited')`, [t.id])).n) >= 40) bad('A team can have up to 40 people.', 'LIMIT', 409);
        const mem = await memberRow(t.id, target); if (mem && ['active', 'invited'].includes(mem.status)) bad('They are already in or invited to this team.', 'ALREADY', 409);
        const role = b.role === 'coach' ? 'coach' : 'player';
        if (mem) await pool.query(`UPDATE howdi_sports_team_members SET status='invited', role=$2, updated_at=NOW() WHERE id=$1`, [mem.id, role]); else await pool.query(`INSERT INTO howdi_sports_team_members(team_id,user_id,role,status) VALUES($1,$2,$3,'invited')`, [t.id, target, role]);
        await audit(uid, 'team.invited', m[1], { role }); await note(target, 'SPORTS_TEAM_INVITE', `You are invited to ${t.name}`, 'Open Sports to accept or decline.', '/sports/teams'); return ok({ status: 'invited' }, 201); }
      if (act === 'decide') { const target = await userByHandle(b.handle); const mem = await memberRow(t.id, target); if (!mem || mem.status !== 'requested') nf('No request from that member.'); const yes = b.decision === 'accept';
        if (!yes && b.decision !== 'decline') bad('Accept or decline.'); await pool.query(`UPDATE howdi_sports_team_members SET status=$2, updated_at=NOW() WHERE id=$1`, [mem.id, yes ? 'active' : 'declined']); await audit(uid, 'team.request_' + (yes ? 'accepted' : 'declined'), m[1], {});
        await note(target, 'SPORTS_JOIN_DECISION', yes ? `You joined ${t.name}` : `Your request to join ${t.name} was declined`, null, '/sports/teams'); return ok({ status: yes ? 'active' : 'declined' }); }
      if (act === 'remove') { const target = await userByHandle(b.handle); if (target === uid) bad('Use leave instead.', 'SELF', 409); const mem = await isActive(t.id, target); if (!mem) nf('They are not in that team.'); if (mem.role === 'captain') bad('A captain cannot be removed.', 'NOT_ALLOWED', 403);
        await pool.query(`UPDATE howdi_sports_team_members SET status='left', updated_at=NOW() WHERE id=$1`, [mem.id]); await audit(uid, 'team.member_removed', m[1], {}); return ok({ status: 'removed' }); }
    }

    // ================= venues
    const venueDto = (v, owner) => ({ code: v.code, name: v.name, sports: v.sports, city: v.city, address: owner ? v.address || null : null, open: clock(v.open_min), close: clock(v.close_min), slot_minutes: v.slot_minutes, days: v.days, discoverable: v.discoverable, status: v.status, mine: owner, payment: 'not_collected' });
    const venue = async (code) => { const v = isCode('VEN', code) ? await one(`SELECT * FROM howdi_sports_venues WHERE code=$1 AND status='active'`, [code]) : null; if (!v) nf('That venue was not found.'); return v; };
    function venueInput(b, partial) {
      const o = {}; const set = (k, f) => { if (!partial || b[k] !== undefined) o[k] = f(); };
      set('name', () => must(b.name, 'the venue name', 2, 80)); set('city', () => must(b.city, 'the city', 2, 60)); set('address', () => line(b.address, 160));
      set('sports', () => { const s = [...new Set((Array.isArray(b.sports) ? b.sports : []).map(String))]; if (!s.length || s.length > 6 || s.some((x) => !SPORTS.includes(x))) bad('Choose 1 to 6 sports.'); return s; });
      set('open_min', () => hhmm(b.open, 'the opening time')); set('close_min', () => hhmm(b.close, 'the closing time'));
      set('slot_minutes', () => { const n = Number(b.slot_minutes); if (![30, 45, 60, 90, 120].includes(n)) bad('Slots can be 30, 45, 60, 90 or 120 minutes.'); return n; });
      set('days', () => { const d = [...new Set((Array.isArray(b.days) ? b.days : []).map(Number))]; if (!d.length || d.some((x) => !Number.isInteger(x) || x < 0 || x > 6)) bad('Choose the days open (0 = Sunday … 6 = Saturday).'); return d.sort(); });
      set('discoverable', () => b.discoverable === true); return o;
    }
    if (P === '/venues' && M === 'GET') return ok({ venues: (await all(`SELECT * FROM howdi_sports_venues WHERE owner_user_id=$1 AND status='active' ORDER BY id DESC LIMIT 50`, [uid])).map((v) => venueDto(v, true)) });
    if (P === '/venues' && M === 'POST') {
      await adult(uid); const v = venueInput(await body(), false); if (v.close_min <= v.open_min) bad('Closing time must be after opening time.'); if ((v.close_min - v.open_min) < v.slot_minutes) bad('Open hours must fit at least one slot.');
      if (Number((await one(`SELECT COUNT(*) n FROM howdi_sports_venues WHERE owner_user_id=$1 AND status='active'`, [uid])).n) >= 10) bad('You can list up to 10 venues.', 'LIMIT', 409);
      const code = newCode('VEN'); const row = (await pool.query(`INSERT INTO howdi_sports_venues(code,owner_user_id,name,sports,city,address,open_min,close_min,slot_minutes,days,discoverable) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`, [code, uid, v.name, v.sports, v.city, v.address, v.open_min, v.close_min, v.slot_minutes, v.days, v.discoverable])).rows[0];
      await audit(uid, 'venue.created', code, {}); return ok({ venue: venueDto(row, true) }, 201);
    }
    if (P === '/bookings' && M === 'GET') return ok({ bookings: (await all(`SELECT b.code,b.day::text,b.start_min,b.end_min,b.status,b.note,v.name venue,v.code vcode FROM howdi_sports_venue_bookings b JOIN howdi_sports_venues v ON v.id=b.venue_id WHERE b.user_id=$1 ORDER BY b.day DESC, b.start_min LIMIT 100`, [uid])).map((b) => ({ code: b.code, venue: b.venue, venue_code: b.vcode, day: b.day, start: clock(b.start_min), end: clock(b.end_min), status: b.status, note: b.note || null })), payment: 'not_collected' });
    if ((m = P.match(/^\/venues\/(VEN-[A-Z2-7]{6})$/)) && M === 'GET') { const v = await venue(m[1]); return ok({ venue: venueDto(v, Number(v.owner_user_id) === uid) }); }
    if ((m = P.match(/^\/venues\/(VEN-[A-Z2-7]{6})\/availability$/)) && M === 'GET') {
      const v = await venue(m[1]); const d = day(q.get('day'), 'the day'); if (d < today()) bad('Pick a day that has not passed.'); const dow = new Date(d + 'T00:00:00Z').getUTCDay();
      const taken = await all(`SELECT start_min,end_min FROM howdi_sports_venue_bookings WHERE venue_id=$1 AND day=$2 AND status='confirmed'`, [v.id, d]); const slots = [];
      if (v.days.includes(dow)) for (let s = v.open_min; s + v.slot_minutes <= v.close_min; s += v.slot_minutes) { const e = s + v.slot_minutes; slots.push({ start: clock(s), end: clock(e), available: !taken.some((t) => t.start_min < e && t.end_min > s) }); }
      return ok({ venue: v.code, day: d, open: v.days.includes(dow), slots, note: 'A booking is a request until the venue owner confirms it. No payment is taken in HOWDI.' });
    }
    if ((m = P.match(/^\/venues\/(VEN-[A-Z2-7]{6})\/(edit|book|bookings)$/))) {
      const v = await venue(m[1]); const owner = Number(v.owner_user_id) === uid;
      if (m[2] === 'bookings' && M === 'GET') { if (!owner) nf('That venue was not found.'); return ok({ bookings: (await all(`SELECT b.code,b.day::text,b.start_min,b.end_min,b.status,b.note,cp.public_username h FROM howdi_sports_venue_bookings b LEFT JOIN howdi_connect_profiles cp ON cp.user_id=b.user_id WHERE b.venue_id=$1 ORDER BY b.day DESC,b.start_min LIMIT 200`, [v.id])).map((b) => ({ code: b.code, by: b.h ? '@' + b.h : null, day: b.day, start: clock(b.start_min), end: clock(b.end_min), status: b.status, note: b.note || null })) }); }
      if (M !== 'POST') return false; const b = await body();
      if (m[2] === 'edit') { if (!owner) nf('That venue was not found.'); const o = venueInput(b, true); const ks = Object.keys(o); if (b.status === 'closed') { ks.push('status'); o.status = 'closed'; } if (!ks.length) bad('Nothing to change.');
        await pool.query(`UPDATE howdi_sports_venues SET ${ks.map((k, i) => `${k}=$${i + 2}`).join(', ')} WHERE id=$1`, [v.id, ...ks.map((k) => o[k])]); await audit(uid, 'venue.edited', m[1], { fields: ks }); return ok({ venue: venueDto(await one(`SELECT * FROM howdi_sports_venues WHERE id=$1`, [v.id]), true) }); }
      if (m[2] === 'book') {
        await adult(uid); const d = day(b.day, 'the day'); if (d < today()) bad('Pick a day that has not passed.'); const s = hhmm(b.start, 'the start time'); const e = s + v.slot_minutes; const dow = new Date(d + 'T00:00:00Z').getUTCDay();
        if (!v.days.includes(dow) || s < v.open_min || e > v.close_min || (s - v.open_min) % v.slot_minutes) bad('That is not one of this venue\'s slots.', 'NOT_A_SLOT');
        let teamId = null; if (b.team) { const t = await team(b.team); if (!(await isActive(t.id, uid))) nf('That team was not found.'); teamId = t.id; }
        if ((await one(`SELECT 1 FROM howdi_sports_venue_bookings WHERE venue_id=$1 AND day=$2 AND status='confirmed' AND start_min<$4 AND end_min>$3`, [v.id, d, s, e]))) bad('That slot is already taken.', 'SLOT_TAKEN', 409);
        if ((await one(`SELECT 1 FROM howdi_sports_venue_bookings WHERE venue_id=$1 AND user_id=$2 AND day=$3 AND start_min=$4 AND status IN ('requested','confirmed')`, [v.id, uid, d, s]))) bad('You already asked for that slot.', 'DUPLICATE', 409);
        if (Number((await one(`SELECT COUNT(*) n FROM howdi_sports_venue_bookings WHERE user_id=$1 AND status='requested'`, [uid])).n) >= 10) bad('You have 10 open requests.', 'LIMIT', 429);
        const code = newCode('VBK'); await pool.query(`INSERT INTO howdi_sports_venue_bookings(code,venue_id,user_id,team_id,day,start_min,end_min,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [code, v.id, uid, teamId, d, s, e, line(b.note, 160)]);
        await audit(uid, 'booking.requested', code, { venue: v.code }); await note(v.owner_user_id, 'SPORTS_BOOKING_REQUEST', `New slot request at ${v.name}`, `${d} ${clock(s)}`, '/sports/venues'); return ok({ booking: { code, day: d, start: clock(s), end: clock(e), status: 'requested' }, payment: 'not_collected' }, 201);
      }
    }
    if ((m = P.match(/^\/bookings\/(VBK-[A-Z2-7]{6})\/(decide|cancel)$/)) && M === 'POST') {
      const b = await body(); const bk = isCode('VBK', m[1]) ? await one(`SELECT b.*, v.owner_user_id, v.name vname FROM howdi_sports_venue_bookings b JOIN howdi_sports_venues v ON v.id=b.venue_id WHERE b.code=$1`, [m[1]]) : null;
      const owner = bk && Number(bk.owner_user_id) === uid, mine = bk && Number(bk.user_id) === uid; if (!bk || !(owner || mine)) nf('That booking was not found.');
      if (m[2] === 'cancel') { if (!['requested', 'confirmed'].includes(bk.status)) bad(`This booking is already ${bk.status}.`, 'ALREADY_DECIDED', 409); if (!mine && !owner) nf(); await pool.query(`UPDATE howdi_sports_venue_bookings SET status='cancelled', decided_at=NOW() WHERE id=$1`, [bk.id]); await audit(uid, 'booking.cancelled', m[1], {});
        await note(mine ? bk.owner_user_id : bk.user_id, 'SPORTS_BOOKING_CANCELLED', 'A slot booking was cancelled', bk.vname, '/sports/venues'); return ok({ status: 'cancelled' }); }
      if (!owner) nf('That booking was not found.'); if (bk.status !== 'requested') bad(`This booking is already ${bk.status}.`, 'ALREADY_DECIDED', 409); const yes = b.decision === 'confirm'; if (!yes && b.decision !== 'decline') bad('Confirm or decline.');
      const c = await pool.connect(); try { await c.query('BEGIN'); await c.query(`SELECT id FROM howdi_sports_venues WHERE id=$1 FOR UPDATE`, [bk.venue_id]);
        if (yes && (await c.query(`SELECT 1 FROM howdi_sports_venue_bookings WHERE venue_id=$1 AND day=$2 AND status='confirmed' AND start_min<$4 AND end_min>$3`, [bk.venue_id, bk.day, bk.start_min, bk.end_min])).rows[0]) { await c.query('ROLLBACK'); bad('That slot was already confirmed for someone else.', 'SLOT_TAKEN', 409); }
        await c.query(`UPDATE howdi_sports_venue_bookings SET status=$2, decided_at=NOW() WHERE id=$1 AND status='requested'`, [bk.id, yes ? 'confirmed' : 'declined']); await c.query('COMMIT'); } catch (e) { try { await c.query('ROLLBACK'); } catch { /* already rolled back */ } throw e; } finally { c.release(); }
      await audit(uid, 'booking.' + (yes ? 'confirmed' : 'declined'), m[1], {}); await note(bk.user_id, 'SPORTS_BOOKING_DECISION', yes ? `Slot confirmed at ${bk.vname}` : `Slot request declined at ${bk.vname}`, null, '/sports/venues'); return ok({ status: yes ? 'confirmed' : 'declined' });
    }

    // ================= tournaments + matches
    const tourney = async (code) => { const t = isCode('TRN', code) ? await one(`SELECT * FROM howdi_sports_tournaments WHERE code=$1`, [code]) : null; if (!t) nf('That tournament was not found.'); return t; };
    const involved = async (t, uid2) => Number(t.organiser_user_id) === uid2 || Boolean(await one(`SELECT 1 FROM howdi_sports_tournament_teams tt JOIN howdi_sports_team_members m ON m.team_id=tt.team_id AND m.user_id=$2 AND m.status='active' WHERE tt.tournament_id=$1`, [t.id, uid2]));
    const matchDto = (r) => ({ code: r.code, tournament: r.tcode || null, round: r.round_no, home: { code: r.hcode, name: r.hname }, away: { code: r.acode, name: r.aname }, scheduled_at: iso(r.scheduled_at), venue: r.venue_text || null, status: r.status, home_score: r.home_score, away_score: r.away_score, result_state: r.result_state });
    const MSEL = `SELECT m.*, h.code hcode,h.name hname,a.code acode,a.name aname,t.code tcode FROM howdi_sports_matches m JOIN howdi_sports_teams h ON h.id=m.home_team_id JOIN howdi_sports_teams a ON a.id=m.away_team_id LEFT JOIN howdi_sports_tournaments t ON t.id=m.tournament_id`;
    async function standings(t) {
      const teams = await all(`SELECT tm.id,tm.name FROM howdi_sports_tournament_teams tt JOIN howdi_sports_teams tm ON tm.id=tt.team_id WHERE tt.tournament_id=$1 AND tt.status='approved'`, [t.id]);
      const T = new Map(teams.map((x) => [Number(x.id), { team: x.name, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0 }]));
      for (const r of await all(`SELECT home_team_id h,away_team_id a,home_score hs,away_score as_ FROM howdi_sports_matches WHERE tournament_id=$1 AND status='completed' AND result_state='confirmed'`, [t.id])) {
        const H = T.get(Number(r.h)), A = T.get(Number(r.a)); if (!H || !A) continue; H.played++; A.played++; H.gf += r.hs; H.ga += r.as_; A.gf += r.as_; A.ga += r.hs;
        if (r.hs > r.as_) { H.won++; A.lost++; H.points += 3; } else if (r.hs < r.as_) { A.won++; H.lost++; A.points += 3; } else { H.drawn++; A.drawn++; H.points++; A.points++; } }
      return [...T.values()].map((x) => ({ ...x, gd: x.gf - x.ga })).sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf || a.team.localeCompare(b.team)).map((x, i) => ({ position: i + 1, ...x }));
    }
    const tDto = (t, uid2) => ({ code: t.code, name: t.name, sport: t.sport, city: t.city || null, max_teams: t.max_teams, starts_on: t.starts_on ? String(t.starts_on).slice(0, 10) : null, ends_on: t.ends_on ? String(t.ends_on).slice(0, 10) : null, status: t.status, discoverable: t.discoverable, mine: Number(t.organiser_user_id) === uid2, fees: 'not_collected', points: 'win 3, draw 1, loss 0' });
    if (P === '/tournaments' && M === 'GET') return ok({ tournaments: (await all(`SELECT DISTINCT t.* FROM howdi_sports_tournaments t LEFT JOIN howdi_sports_tournament_teams tt ON tt.tournament_id=t.id LEFT JOIN howdi_sports_team_members m ON m.team_id=tt.team_id AND m.user_id=$1 AND m.status='active' WHERE t.organiser_user_id=$1 OR m.id IS NOT NULL ORDER BY t.id DESC LIMIT 50`, [uid])).map((t) => tDto(t, uid)) });
    if (P === '/tournaments' && M === 'POST') {
      await adult(uid); const b = await body(); const name = must(b.name, 'the tournament name', 3, 80), sp = sport(b.sport); const mt = Number(b.max_teams); if (!Number.isInteger(mt) || mt < 2 || mt > 32) bad('Choose 2 to 32 teams.');
      const s = b.starts_on ? day(b.starts_on, 'the start date') : null, e = b.ends_on ? day(b.ends_on, 'the end date') : null; if (s && e && e < s) bad('The end date cannot be before the start.');
      if (Number((await one(`SELECT COUNT(*) n FROM howdi_sports_tournaments WHERE organiser_user_id=$1 AND status IN ('draft','registration','running')`, [uid])).n) >= 5) bad('You can run up to 5 open tournaments.', 'LIMIT', 409);
      const code = newCode('TRN'); const row = (await pool.query(`INSERT INTO howdi_sports_tournaments(code,organiser_user_id,name,sport,city,max_teams,starts_on,ends_on,discoverable) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [code, uid, name, sp, line(b.city, 60), mt, s, e, b.discoverable === true])).rows[0];
      await audit(uid, 'tournament.created', code, {}); return ok({ tournament: tDto(row, uid) }, 201);
    }
    if ((m = P.match(/^\/tournaments\/(TRN-[A-Z2-7]{6})$/)) && M === 'GET') {
      const t = await tourney(m[1]); const inv = await involved(t, uid); if (!inv && !(t.discoverable && ['registration', 'running', 'completed'].includes(t.status))) nf('That tournament was not found.');
      const org = Number(t.organiser_user_id) === uid;
      const teams = await all(`SELECT tm.code,tm.name,tt.status FROM howdi_sports_tournament_teams tt JOIN howdi_sports_teams tm ON tm.id=tt.team_id WHERE tt.tournament_id=$1 ${org ? "AND tt.status<>'withdrawn'" : "AND tt.status='approved'"} ORDER BY tt.id`, [t.id]);
      const ms = await all(`${MSEL} WHERE m.tournament_id=$1 ORDER BY m.round_no NULLS LAST, m.scheduled_at NULLS LAST, m.id`, [t.id]);
      return ok({ tournament: tDto(t, uid), teams, fixtures: ms.map(matchDto), standings: await standings(t), standings_note: 'Only results confirmed by both sides or the organiser count.' });
    }
    if ((m = P.match(/^\/tournaments\/(TRN-[A-Z2-7]{6})\/(status|register|decide|withdraw|fixtures)$/)) && M === 'POST') {
      const t = await tourney(m[1]); const b = await body(); const org = Number(t.organiser_user_id) === uid;
      if (m[2] === 'register' || m[2] === 'withdraw') {
        const tm = await team(b.team); if (!(await isCaptain(tm.id, uid))) nf('That team was not found.'); if (!(org || t.discoverable || await one(`SELECT 1 FROM howdi_sports_tournament_teams WHERE tournament_id=$1 AND team_id=$2`, [t.id, tm.id]))) nf('That tournament was not found.');
        const ex = await one(`SELECT * FROM howdi_sports_tournament_teams WHERE tournament_id=$1 AND team_id=$2`, [t.id, tm.id]);
        if (m[2] === 'withdraw') { if (!ex || !['requested', 'approved'].includes(ex.status)) nf('That team is not registered.'); if (t.status === 'completed') bad('The tournament is over.', 'BAD_STATE', 409);
          await pool.query(`UPDATE howdi_sports_tournament_teams SET status='withdrawn', updated_at=NOW() WHERE id=$1`, [ex.id]); await audit(uid, 'tournament.withdrawn', m[1], { team: tm.code }); return ok({ status: 'withdrawn' }); }
        if (t.status !== 'registration') bad('Registration is not open for this tournament.', 'NOT_OPEN', 409); if (tm.sport !== t.sport) bad(`This is a ${t.sport} tournament.`, 'WRONG_SPORT', 409); if (ex && ['requested', 'approved'].includes(ex.status)) bad('That team is already registered.', 'ALREADY', 409);
        if (ex) await pool.query(`UPDATE howdi_sports_tournament_teams SET status='requested', registered_by=$2, updated_at=NOW() WHERE id=$1`, [ex.id, uid]); else await pool.query(`INSERT INTO howdi_sports_tournament_teams(tournament_id,team_id,registered_by) VALUES($1,$2,$3)`, [t.id, tm.id, uid]);
        await audit(uid, 'tournament.registered', m[1], { team: tm.code }); await note(t.organiser_user_id, 'SPORTS_REGISTRATION', `${tm.name} asked to join ${t.name}`, null, '/sports/tournaments'); return ok({ status: 'requested', fees: 'not_collected' }, 201);
      }
      if (!org) nf('That tournament was not found.');
      if (m[2] === 'decide') { const tm = await team(b.team); const ex = await one(`SELECT * FROM howdi_sports_tournament_teams WHERE tournament_id=$1 AND team_id=$2 AND status='requested'`, [t.id, tm.id]); if (!ex) nf('No pending registration for that team.'); const yes = b.decision === 'approve'; if (!yes && b.decision !== 'reject') bad('Approve or reject.');
        if (yes && Number((await one(`SELECT COUNT(*) n FROM howdi_sports_tournament_teams WHERE tournament_id=$1 AND status='approved'`, [t.id])).n) >= t.max_teams) bad('The tournament is full.', 'FULL', 409);
        await pool.query(`UPDATE howdi_sports_tournament_teams SET status=$2, updated_at=NOW() WHERE id=$1`, [ex.id, yes ? 'approved' : 'rejected']); await audit(uid, 'tournament.team_' + (yes ? 'approved' : 'rejected'), m[1], { team: tm.code });
        for (const c of await all(`SELECT user_id FROM howdi_sports_team_members WHERE team_id=$1 AND role='captain' AND status='active'`, [tm.id])) await note(c.user_id, 'SPORTS_REGISTRATION_DECISION', yes ? `${tm.name} is in ${t.name}` : `${tm.name} was not accepted into ${t.name}`, null, '/sports/tournaments'); return ok({ status: yes ? 'approved' : 'rejected' }); }
      if (m[2] === 'status') {
        const to = String(b.to || ''); const ok1 = (to === 'registration' && t.status === 'draft') || (to === 'running' && t.status === 'registration') || (to === 'completed' && t.status === 'running') || (to === 'cancelled' && ['draft', 'registration', 'running'].includes(t.status));
        if (!ok1) bad(`A ${t.status} tournament cannot become ${to || 'that'}.`, 'BAD_TRANSITION', 409);
        if (to === 'running' && Number((await one(`SELECT COUNT(*) n FROM howdi_sports_tournament_teams WHERE tournament_id=$1 AND status='approved'`, [t.id])).n) < 2) bad('Approve at least 2 teams first.', 'TOO_FEW_TEAMS', 409);
        await pool.query(`UPDATE howdi_sports_tournaments SET status=$2 WHERE id=$1`, [t.id, to]); await audit(uid, 'tournament.' + to, m[1], {});
        if (to === 'cancelled') for (const c of await all(`SELECT DISTINCT mm.user_id FROM howdi_sports_tournament_teams tt JOIN howdi_sports_team_members mm ON mm.team_id=tt.team_id AND mm.status='active' WHERE tt.tournament_id=$1 AND tt.status IN ('requested','approved')`, [t.id])) await note(c.user_id, 'SPORTS_TOURNAMENT_CANCELLED', `Tournament cancelled: ${t.name}`, null, '/sports/tournaments');
        return ok({ status: to }); }
      if (m[2] === 'fixtures') {
        if (t.status !== 'running') bad('Start the tournament (running) before building fixtures.', 'BAD_STATE', 409); if (await one(`SELECT 1 FROM howdi_sports_matches WHERE tournament_id=$1 AND status<>'cancelled'`, [t.id])) bad('Fixtures already exist for this tournament.', 'ALREADY', 409);
        const first = day(b.first_round_on, 'the first round date'); const gap = Number(b.round_days || 7); if (!Number.isInteger(gap) || gap < 1 || gap > 60) bad('Choose 1 to 60 days between rounds.');
        const ids = (await all(`SELECT team_id FROM howdi_sports_tournament_teams WHERE tournament_id=$1 AND status='approved' ORDER BY id`, [t.id])).map((r) => Number(r.team_id)); if (ids.length < 2) bad('Approve at least 2 teams first.', 'TOO_FEW_TEAMS', 409);
        const list = ids.length % 2 ? [...ids, null] : [...ids]; const n = list.length; let made = 0; const c = await pool.connect();
        try { await c.query('BEGIN');
          for (let r = 0; r < n - 1; r++) { const at = new Date(Date.parse(first + 'T10:00:00+05:30') + r * gap * 86400000).toISOString();
            for (let i = 0; i < n / 2; i++) { const x = list[i], y = list[n - 1 - i]; if (x == null || y == null) continue; const [h, a] = r % 2 ? [y, x] : [x, y];
              await c.query(`INSERT INTO howdi_sports_matches(code,tournament_id,round_no,home_team_id,away_team_id,scheduled_at,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)`, [newCode('MAT'), t.id, r + 1, h, a, at, uid]); made++; }
            list.splice(1, 0, list.pop()); }
          await c.query('COMMIT'); } catch (e) { try { await c.query('ROLLBACK'); } catch { /* ignore */ } throw e; } finally { c.release(); }
        await audit(uid, 'tournament.fixtures_built', m[1], { matches: made }); return ok({ matches: made, rounds: n - 1 }, 201);
      }
    }
    if (P === '/matches' && M === 'GET') return ok({ matches: (await all(`${MSEL} WHERE m.home_team_id IN (SELECT team_id FROM howdi_sports_team_members WHERE user_id=$1 AND status='active') OR m.away_team_id IN (SELECT team_id FROM howdi_sports_team_members WHERE user_id=$1 AND status='active') OR t.organiser_user_id=$1 ORDER BY m.scheduled_at DESC NULLS LAST, m.id DESC LIMIT 100`, [uid])).map(matchDto) });
    if (P === '/matches' && M === 'POST') {
      await adult(uid); const b = await body(); const h = await team(b.home), a = await team(b.away); if (h.id === a.id) bad('Choose two different teams.'); if (h.sport !== a.sport) bad('Both teams must play the same sport.', 'WRONG_SPORT', 409);
      const at = b.scheduled_at ? when(b.scheduled_at, 'the date and time') : null; let tid = null;
      if (b.tournament) { const t = await tourney(b.tournament); if (Number(t.organiser_user_id) !== uid) nf('That tournament was not found.'); if (t.status !== 'running') bad('The tournament is not running.', 'BAD_STATE', 409);
        for (const x of [h, a]) if (!(await one(`SELECT 1 FROM howdi_sports_tournament_teams WHERE tournament_id=$1 AND team_id=$2 AND status='approved'`, [t.id, x.id]))) bad('Both teams must be approved in the tournament.', 'NOT_REGISTERED', 409); tid = t.id; }
      else if (!(await isCaptain(h.id, uid))) nf('That team was not found.');
      const code = newCode('MAT'); await pool.query(`INSERT INTO howdi_sports_matches(code,tournament_id,home_team_id,away_team_id,scheduled_at,venue_text,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)`, [code, tid, h.id, a.id, at, line(b.venue, 120), uid]);
      await audit(uid, 'match.created', code, {}); for (const c of await all(`SELECT user_id FROM howdi_sports_team_members WHERE team_id=$1 AND role='captain' AND status='active' AND user_id<>$2`, [a.id, uid])) await note(c.user_id, 'SPORTS_MATCH', `${h.name} v ${a.name} scheduled`, null, '/sports/matches'); return ok({ match: matchDto((await one(`${MSEL} WHERE m.code=$1`, [code]))) }, 201);
    }
    if ((m = P.match(/^\/matches\/(MAT-[A-Z2-7]{6})(?:\/(result|confirm|dispute|cancel))?$/))) {
      const mt = await one(`${MSEL} WHERE m.code=$1`, [m[1]]); if (!mt) nf('That match was not found.');
      const orgU = mt.tournament_id ? Number((await one(`SELECT organiser_user_id o FROM howdi_sports_tournaments WHERE id=$1`, [mt.tournament_id])).o) : null;
      const capH = await isCaptain(mt.home_team_id, uid), capA = await isCaptain(mt.away_team_id, uid), org = orgU === uid;
      const seesIt = org || capH || capA || (await isActive(mt.home_team_id, uid)) || (await isActive(mt.away_team_id, uid)) || (mt.tournament_id && (await one(`SELECT 1 FROM howdi_sports_tournaments WHERE id=$1 AND discoverable AND status IN ('running','completed')`, [mt.tournament_id])));
      if (!seesIt) nf('That match was not found.');
      if (!m[2] && M === 'GET') return ok({ match: matchDto(mt), can_record: org || capH || capA });
      if (M !== 'POST') return false; const b = await body();
      if (!(org || capH || capA)) bad('Only a captain of either team or the organiser can do this.', 'NOT_ALLOWED', 403);
      if (m[2] === 'cancel') { if (mt.status !== 'scheduled') bad('Only a scheduled match can be cancelled.', 'BAD_STATE', 409); if (!(org || (!mt.tournament_id && capH))) bad('Only the organiser, or the home captain of a friendly, can cancel.', 'NOT_ALLOWED', 403);
        await pool.query(`UPDATE howdi_sports_matches SET status='cancelled' WHERE id=$1`, [mt.id]); await audit(uid, 'match.cancelled', m[1], {}); return ok({ status: 'cancelled' }); }
      if (m[2] === 'result') {
        if (mt.status === 'cancelled') bad('This match was cancelled.', 'BAD_STATE', 409); if (mt.result_state === 'confirmed') bad('This result is confirmed and cannot be changed.', 'ALREADY_DECIDED', 409);
        const hs = Number(b.home_score), as = Number(b.away_score); if (![hs, as].every((x) => Number.isInteger(x) && x >= 0 && x <= 999)) bad('Scores must be whole numbers from 0 to 999.');
        if (mt.scheduled_at && new Date(mt.scheduled_at) > new Date(Date.now() + 3600000)) bad('A result can be entered once the match has started.', 'TOO_EARLY', 409);
        if (org) { await pool.query(`UPDATE howdi_sports_matches SET home_score=$2, away_score=$3, status='completed', result_state='confirmed', result_by=$4, result_confirmed_by=$4 WHERE id=$1`, [mt.id, hs, as, uid]); await audit(uid, 'match.result_recorded_by_organiser', m[1], { hs, as }); return ok({ result_state: 'confirmed' }); }
        await pool.query(`UPDATE howdi_sports_matches SET home_score=$2, away_score=$3, status='completed', result_state='proposed', result_by=$4 WHERE id=$1`, [mt.id, hs, as, uid]); await audit(uid, 'match.result_proposed', m[1], { hs, as });
        const otherTeam = capH ? mt.away_team_id : mt.home_team_id; for (const c of await all(`SELECT user_id FROM howdi_sports_team_members WHERE team_id=$1 AND role='captain' AND status='active'`, [otherTeam])) await note(c.user_id, 'SPORTS_RESULT_PROPOSED', `Confirm the result: ${mt.hname} v ${mt.aname}`, `${hs}–${as}`, '/sports/matches'); return ok({ result_state: 'proposed' }, 201); }
      if (m[2] === 'confirm' || m[2] === 'dispute') {
        if (mt.result_state !== 'proposed') bad('There is no proposed result to answer.', 'BAD_STATE', 409);
        const proposerIsHome = await isCaptain(mt.home_team_id, mt.result_by), proposerIsAway = await isCaptain(mt.away_team_id, mt.result_by); const sameSide = (proposerIsHome && capH) || (proposerIsAway && capA);
        if (!org && (sameSide || Number(mt.result_by) === uid)) bad('The other side has to answer a proposed result.', 'NOT_ALLOWED', 403);
        const yes = m[2] === 'confirm'; await pool.query(`UPDATE howdi_sports_matches SET result_state=$2, result_confirmed_by=$3 WHERE id=$1`, [mt.id, yes ? 'confirmed' : 'disputed', uid]); await audit(uid, 'match.result_' + (yes ? 'confirmed' : 'disputed'), m[1], {});
        await note(mt.result_by, 'SPORTS_RESULT_' + (yes ? 'CONFIRMED' : 'DISPUTED'), yes ? 'Your result was confirmed' : 'Your result was disputed', `${mt.hname} v ${mt.aname}`, '/sports/matches'); return ok({ result_state: yes ? 'confirmed' : 'disputed' }); }
    }

    // ================= academies
    const acad = async (code) => { const a = isCode('ACD', code) ? await one(`SELECT * FROM howdi_sports_academies WHERE code=$1 AND status='active'`, [code]) : null; if (!a) nf('That academy was not found.'); return a; };
    const aDto = (a, mine) => ({ code: a.code, name: a.name, sport: a.sport, city: a.city, about: a.about || null, discoverable: a.discoverable, mine, verified: false, verification_note: 'Not verified by HOWDI. Check the coach before you attend.', fees: 'not_collected' });
    const sDto = (s, mine, my) => ({ code: s.code, title: s.title, starts_at: iso(s.starts_at), ends_at: iso(s.ends_at), capacity: s.capacity, booked: s.booked, waitlisted: s.waitlisted, location: s.location || null, status: s.status, my_status: my || null, mine });
    const SSEL = `SELECT s.*, (SELECT COUNT(*)::int FROM howdi_sports_session_members x WHERE x.session_id=s.id AND x.status IN ('booked','attended','absent')) booked, (SELECT COUNT(*)::int FROM howdi_sports_session_members x WHERE x.session_id=s.id AND x.status='waitlisted') waitlisted FROM howdi_sports_academy_sessions s`;
    if (P === '/academies' && M === 'GET') return ok({ academies: (await all(`SELECT * FROM howdi_sports_academies WHERE coach_user_id=$1 AND status='active' ORDER BY id DESC LIMIT 20`, [uid])).map((a) => aDto(a, true)) });
    if (P === '/academies' && M === 'POST') { await adult(uid); const b = await body();
      if (Number((await one(`SELECT COUNT(*) n FROM howdi_sports_academies WHERE coach_user_id=$1 AND status='active'`, [uid])).n) >= 3) bad('You can run up to 3 academies.', 'LIMIT', 409);
      const code = newCode('ACD'); const a = (await pool.query(`INSERT INTO howdi_sports_academies(code,coach_user_id,name,sport,city,about,discoverable) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [code, uid, must(b.name, 'the academy name', 3, 80), sport(b.sport), must(b.city, 'the city', 2, 60), text(b.about, 300), b.discoverable === true])).rows[0];
      await audit(uid, 'academy.created', code, {}); return ok({ academy: aDto(a, true) }, 201); }
    if ((m = P.match(/^\/academies\/(ACD-[A-Z2-7]{6})\/sessions$/))) {
      const a = await acad(m[1]); const mine = Number(a.coach_user_id) === uid;
      if (M === 'GET') { if (!mine && !a.discoverable) nf('That academy was not found.'); const my = new Map((await all(`SELECT session_id,status FROM howdi_sports_session_members WHERE user_id=$1`, [uid])).map((r) => [Number(r.session_id), r.status]));
        return ok({ academy: aDto(a, mine), sessions: (await all(`${SSEL} WHERE s.academy_id=$1 AND s.starts_at > NOW() - interval '1 day' ORDER BY s.starts_at LIMIT 100`, [a.id])).map((s) => sDto(s, mine, my.get(Number(s.id)))) }); }
      if (M === 'POST') { if (!mine) nf('That academy was not found.'); const b = await body(); const st = when(b.starts_at, 'the start'), en = when(b.ends_at, 'the end'); if (Date.parse(en) <= Date.parse(st)) bad('The session must end after it starts.'); if (Date.parse(st) < Date.now()) bad('The session must be in the future.');
        const cap = Number(b.capacity); if (!Number.isInteger(cap) || cap < 1 || cap > 200) bad('Choose a capacity from 1 to 200.');
        const code = newCode('TRS'); await pool.query(`INSERT INTO howdi_sports_academy_sessions(code,academy_id,title,starts_at,ends_at,capacity,location) VALUES($1,$2,$3,$4,$5,$6,$7)`, [code, a.id, must(b.title, 'the session title', 3, 100), st, en, cap, line(b.location, 120)]); await audit(uid, 'session.created', code, {}); return ok({ session: { code, status: 'scheduled' } }, 201); }
    }
    if (P === '/sessions/mine' && M === 'GET') return ok({ sessions: (await all(`${SSEL.replace('SELECT s.*,', 'SELECT s.*, sm.status my_status, a.name academy, a.code acode,')} JOIN howdi_sports_session_members sm ON sm.session_id=s.id AND sm.user_id=$1 JOIN howdi_sports_academies a ON a.id=s.academy_id WHERE sm.status<>'cancelled' ORDER BY s.starts_at DESC LIMIT 100`, [uid])).map((s) => ({ ...sDto(s, false, s.my_status), academy: s.academy, academy_code: s.acode })) });
    if ((m = P.match(/^\/sessions\/(TRS-[A-Z2-7]{6})\/(join|leave|cancel|attendance)$/)) && M === 'POST') {
      const b = await body(); const s = await one(`${SSEL.replace('SELECT s.*,', 'SELECT s.*, a.coach_user_id, a.discoverable adisc, a.name aname,')} JOIN howdi_sports_academies a ON a.id=s.academy_id WHERE s.code=$1 AND a.status='active'`, [m[1]]); if (!s) nf('That session was not found.'); const coach = Number(s.coach_user_id) === uid;
      const promote = async (q, session) => { const promoted = []; let free = session.capacity - Number((await q.query(`SELECT COUNT(*) n FROM howdi_sports_session_members WHERE session_id=$1 AND status IN ('booked','attended','absent')`, [session.id])).rows[0].n);
        while (free > 0) {
          const w = (await q.query(`SELECT id,user_id FROM howdi_sports_session_members WHERE session_id=$1 AND status='waitlisted' ORDER BY updated_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`, [session.id])).rows[0];
          if (!w) break;
          const changed = (await q.query(`UPDATE howdi_sports_session_members SET status='booked', updated_at=NOW() WHERE id=$1 AND status='waitlisted' RETURNING user_id`, [w.id])).rows[0];
          if (changed) { promoted.push(changed.user_id); free--; }
        }
        return promoted;
      };
      if (m[2] === 'join') { await adult(uid); if (!coach && !s.adisc) nf('That session was not found.'); if (s.status !== 'scheduled' || new Date(s.starts_at) < new Date()) bad('This session is not open for booking.', 'NOT_OPEN', 409);
        const c = await pool.connect(); let st, already = false; try { await c.query('BEGIN');
          const locked = (await c.query(`SELECT s.id,s.capacity,s.starts_at,s.status FROM howdi_sports_academy_sessions s JOIN howdi_sports_academies a ON a.id=s.academy_id WHERE s.id=$1 AND a.status='active' FOR UPDATE OF s`, [s.id])).rows[0];
          if (!locked || locked.status !== 'scheduled' || new Date(locked.starts_at) < new Date()) bad('This session is not open for booking.', 'NOT_OPEN', 409);
          const ex = (await c.query(`SELECT id,status FROM howdi_sports_session_members WHERE session_id=$1 AND user_id=$2 FOR UPDATE`, [s.id, uid])).rows[0];
          if (ex && ['booked', 'waitlisted'].includes(ex.status)) { st = ex.status; already = true; }
          else {
            const n = Number((await c.query(`SELECT COUNT(*) n FROM howdi_sports_session_members WHERE session_id=$1 AND status IN ('booked','attended','absent')`, [s.id])).rows[0].n); st = n >= locked.capacity ? 'waitlisted' : 'booked';
            if (ex) await c.query(`UPDATE howdi_sports_session_members SET status=$2, updated_at=NOW() WHERE id=$1`, [ex.id, st]); else await c.query(`INSERT INTO howdi_sports_session_members(session_id,user_id,status) VALUES($1,$2,$3)`, [s.id, uid, st]);
            await audit(uid, 'session.' + st, m[1], {}, c);
          }
          await c.query('COMMIT');
        } catch (e) { try { await c.query('ROLLBACK'); } catch { /* ignore */ } throw e; } finally { c.release(); }
        return ok({ status: st, fees: 'not_collected', ...(already ? { already: true } : {}) }, already ? 200 : 201); }
      if (m[2] === 'leave') {
        const c = await pool.connect(); let promoted = [];
        try { await c.query('BEGIN');
          const locked = (await c.query(`SELECT s.id,s.capacity,s.status,s.title FROM howdi_sports_academy_sessions s WHERE s.id=$1 FOR UPDATE`, [s.id])).rows[0];
          if (!locked) nf('That session was not found.');
          const member = (await c.query(`SELECT status FROM howdi_sports_session_members WHERE session_id=$1 AND user_id=$2 FOR UPDATE`, [s.id, uid])).rows[0];
          if (!member || !['booked','waitlisted'].includes(member.status)) nf('You have no booking for that session.');
          await c.query(`UPDATE howdi_sports_session_members SET status='cancelled', updated_at=NOW() WHERE session_id=$1 AND user_id=$2 AND status IN ('booked','waitlisted')`, [s.id, uid]);
          if (locked.status === 'scheduled') promoted = await promote(c, locked);
          await audit(uid, 'session.left', m[1], {}, c); await c.query('COMMIT');
        } catch (e) { try { await c.query('ROLLBACK'); } catch { /* ignore */ } throw e; } finally { c.release(); }
        for (const userId of promoted) await note(userId, 'SPORTS_SESSION_PROMOTED', `You now have a place: ${s.title}`, null, '/sports/academy');
        return ok({ status: 'cancelled' });
      }
      if (!coach) nf('That session was not found.');
      if (m[2] === 'cancel') {
        const c = await pool.connect(); let recipients = [];
        try { await c.query('BEGIN');
          const locked = (await c.query(`SELECT id,status,title FROM howdi_sports_academy_sessions WHERE id=$1 FOR UPDATE`, [s.id])).rows[0];
          if (!locked) nf('That session was not found.');
          if (locked.status !== 'scheduled') bad('Already cancelled.', 'ALREADY_DECIDED', 409);
          recipients = (await c.query(`SELECT user_id FROM howdi_sports_session_members WHERE session_id=$1 AND status IN ('booked','waitlisted') ORDER BY id`, [s.id])).rows.map((r) => r.user_id);
          await c.query(`UPDATE howdi_sports_academy_sessions SET status='cancelled' WHERE id=$1 AND status='scheduled'`, [s.id]);
          await c.query(`UPDATE howdi_sports_session_members SET status='cancelled', updated_at=NOW() WHERE session_id=$1 AND status IN ('booked','waitlisted')`, [s.id]);
          await audit(uid, 'session.cancelled', m[1], {}, c); await c.query('COMMIT');
        } catch (e) { try { await c.query('ROLLBACK'); } catch { /* ignore */ } throw e; } finally { c.release(); }
        for (const userId of recipients) await note(userId, 'SPORTS_SESSION_CANCELLED', `Session cancelled: ${s.title}`, null, '/sports/academy'); return ok({ status: 'cancelled' });
      }
      if (m[2] === 'attendance') { if (new Date(s.starts_at) > new Date()) bad('Attendance can be marked once the session has started.', 'TOO_EARLY', 409); const target = await userByHandle(b.handle); const to = b.attended === false ? 'absent' : 'attended';
        const r = await pool.query(`UPDATE howdi_sports_session_members SET status=$3, updated_at=NOW() WHERE session_id=$1 AND user_id=$2 AND status IN ('booked','attended','absent')`, [s.id, target, to]); if (!r.rowCount) nf('That member has no booking.'); await audit(uid, 'session.' + to, m[1], {}); return ok({ status: to }); }
    }
    return false;
  }

  async function handle(req, res, url) {
    const p = url.pathname.replace(/\/+$/, '') || '/';
    if (!p.startsWith('/api/v8/sports')) return false;
    if (p !== '/api/v8/sports' && !p.startsWith('/api/v8/sports/')) return false;
    try {
      const user = await getSessionUserFromRequest(req);
      if (!user) { sendJSON(res, 401, { status: 'error', code: 'SIGN_IN_REQUIRED', message: 'Sign in to continue.' }); return true; }
      const done = await route(req, res, p, Number(user.id));
      if (!done) sendJSON(res, 404, { status: 'error', code: 'NOT_FOUND', message: 'Not found.' });
      return true;
    } catch (e) {
      if (e instanceof Bad) { sendJSON(res, e.s, { status: 'error', code: e.c, message: e.message }); return true; }
      console.error('sports error', e); sendJSON(res, 500, { status: 'error', code: 'SERVER_ERROR', message: 'Something went wrong.' }); return true;
    }
  }
  return { ensureSchema, handle };
}
module.exports = { createSports };
