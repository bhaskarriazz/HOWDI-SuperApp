'use strict';
// Sports: adult confirmation, teams, venues + slot requests, tournament registration/fixtures/results/standings, academy sessions with waitlist. No payments anywhere.
const K = require('./lib.cjs');
const { check, pool } = K;
K.run('v8c 15 sports', async () => {
  const started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' });
  check('server starts', started, K.serverLog().slice(-600)); if (!started) return;
  const a = await K.member('Asha A', 'asha_a'), b = await K.member('Bo B', 'bo_b'), c = await K.member('Cy C', 'cy_c'), d = await K.member('Di D', 'di_d');
  const S = (m, p, t, body) => K.api(m, '/api/v8/sports' + p, { token: t, body });
  check('signed out refused', (await S('GET', '/profile')).status === 401);
  let r = await S('POST', '/teams', a.token, { name: 'Lions', sport: 'football' }); check('adult confirmation required first', r.status === 403 && r.json.code === 'ADULT_CONFIRMATION_REQUIRED', r.text.slice(0, 160));
  r = await S('PUT', '/profile', a.token, { sports: ['football'], roles: ['player'] }); check('profile refused without 18+ tick', r.status === 403);
  for (const u of [a, b, c, d]) { r = await S('PUT', '/profile', u.token, { adult_confirmed: true, sports: ['football'], roles: ['player'], level: 'intermediate', city: 'Pune', discoverable: u === d }); check('profile saved', r.status === 200, r.text.slice(0, 120)); }
  r = await S('GET', '/find?kind=players&sport=football', a.token); check('only opt-in players found', r.json.players.length === 1 && r.json.players[0].handle === '@di_d', r.text.slice(0, 200));
  // teams
  r = await S('POST', '/teams', a.token, { name: 'Lions', sport: 'football', looking_for_players: true, discoverable: true }); check('team created', r.status === 201 && r.json.team.my_role === 'captain', r.text.slice(0, 200)); const T1 = r.json.team.code;
  r = await S('POST', '/teams', b.token, { name: 'Tigers', sport: 'football' }); const T2 = r.json.team.code;
  r = await S('POST', '/teams', c.token, { name: 'Bears', sport: 'football' }); const T3 = r.json.team.code;
  check('stranger cannot see a private team', (await S('GET', `/teams/${T2}`, a.token)).status === 404);
  check('non-captain cannot invite', (await S('POST', `/teams/${T1}/invite`, d.token, { handle: '@bo_b' })).status === 404);
  r = await S('POST', `/teams/${T1}/invite`, a.token, { handle: '@di_d' }); check('invite sent', r.status === 201);
  check('outsider cannot answer invite', (await S('POST', `/teams/${T1}/respond`, b.token, { accept: true })).status === 404);
  check('invitee accepts', (await S('POST', `/teams/${T1}/respond`, d.token, { accept: true })).json.status === 'active');
  r = await S('POST', `/teams/${T1}/request`, b.token, {}); check('request to join a recruiting team', r.status === 201);
  check('captain sees pending', (await S('GET', `/teams/${T1}`, a.token)).json.team.pending.length === 1);
  check('non-captain cannot decide', (await S('POST', `/teams/${T1}/decide`, d.token, { handle: '@bo_b', decision: 'accept' })).status === 403);
  check('captain accepts', (await S('POST', `/teams/${T1}/decide`, a.token, { handle: '@bo_b', decision: 'accept' })).json.status === 'active');
  check('last captain cannot leave', (await S('POST', `/teams/${T1}/leave`, a.token, {})).status === 409);
  // venues
  r = await S('POST', '/venues', c.token, { name: 'City Turf', sports: ['football'], city: 'Pune', address: '12 Park Rd', open: '06:00', close: '10:00', slot_minutes: 60, days: [0, 1, 2, 3, 4, 5, 6], discoverable: true }); check('venue created', r.status === 201, r.text.slice(0, 200)); const V = r.json.venue.code;
  check('address hidden from others', (await S('GET', `/venues/${V}`, a.token)).json.venue.address === null && (await S('GET', `/venues/${V}`, c.token)).json.venue.address === '12 Park Rd');
  const day = new Date(Date.now() + 5.5 * 3600000 + 3 * 86400000).toISOString().slice(0, 10);
  r = await S('GET', `/venues/${V}/availability?day=${day}`, a.token); check('four free slots', r.json.slots.length === 4 && r.json.slots.every((s) => s.available), r.text.slice(0, 200));
  check('off-grid time refused', (await S('POST', `/venues/${V}/book`, a.token, { day, start: '06:30' })).status === 400);
  r = await S('POST', `/venues/${V}/book`, a.token, { day, start: '07:00', team: T1 }); check('slot requested, no payment', r.status === 201 && r.json.payment === 'not_collected', r.text.slice(0, 200)); const B1 = r.json.booking.code;
  await S('POST', `/venues/${V}/book`, b.token, { day, start: '07:00' }); const bk = (await S('GET', `/venues/${V}/bookings`, c.token)).json.bookings; check('owner sees both requests', bk.length === 2);
  check('requester cannot confirm', (await S('POST', `/bookings/${B1}/decide`, a.token, { decision: 'confirm' })).status === 404);
  check('owner confirms', (await S('POST', `/bookings/${B1}/decide`, c.token, { decision: 'confirm' })).json.status === 'confirmed');
  const other = bk.find((x) => x.code !== B1).code; check('overlap cannot be confirmed twice', (await S('POST', `/bookings/${other}/decide`, c.token, { decision: 'confirm' })).status === 409);
  r = await S('GET', `/venues/${V}/availability?day=${day}`, a.token); check('confirmed slot now unavailable', r.json.slots.filter((s) => !s.available).length === 1);
  check('non-owner cannot list bookings', (await S('GET', `/venues/${V}/bookings`, a.token)).status === 404);
  // tournament
  r = await S('POST', '/tournaments', c.token, { name: 'Pune Cup', sport: 'football', max_teams: 3, discoverable: true }); check('tournament created', r.status === 201 && r.json.tournament.fees === 'not_collected'); const TR = r.json.tournament.code;
  check('registration closed in draft', (await S('POST', `/tournaments/${TR}/register`, a.token, { team: T1 })).status === 409);
  check('only organiser opens', (await S('POST', `/tournaments/${TR}/status`, a.token, { to: 'registration' })).status === 404);
  await S('POST', `/tournaments/${TR}/status`, c.token, { to: 'registration' });
  check('non-captain cannot register', (await S('POST', `/tournaments/${TR}/register`, d.token, { team: T1 })).status === 404);
  for (const [u, t] of [[a, T1], [b, T2], [c, T3]]) { r = await S('POST', `/tournaments/${TR}/register`, u.token, { team: t }); check('team registered (pending)', r.status === 201 && r.json.fees === 'not_collected', r.text.slice(0, 120)); }
  check('cannot start with no approved teams', (await S('POST', `/tournaments/${TR}/status`, c.token, { to: 'running' })).status === 409);
  for (const t of [T1, T2, T3]) await S('POST', `/tournaments/${TR}/decide`, c.token, { team: t, decision: 'approve' });
  check('start', (await S('POST', `/tournaments/${TR}/status`, c.token, { to: 'running' })).json.status === 'running');
  r = await S('POST', `/tournaments/${TR}/fixtures`, c.token, { first_round_on: '2020-01-01', round_days: 1 }); check('round robin of 3 = 3 matches over 3 rounds', r.status === 201 && r.json.matches === 3 && r.json.rounds === 3, r.text.slice(0, 160));
  check('fixtures cannot be rebuilt', (await S('POST', `/tournaments/${TR}/fixtures`, c.token, { first_round_on: '2020-01-01' })).status === 409);
  const det = (await S('GET', `/tournaments/${TR}`, a.token)).json; check('teams see fixtures and empty standings', det.fixtures.length === 3 && det.standings.every((x) => x.points === 0));
  const mt = det.fixtures.find((f) => f.home.code === T1 || f.away.code === T1); const home = mt.home.code === T1;
  r = await S('POST', `/matches/${mt.code}/result`, a.token, { home_score: home ? 2 : 0, away_score: home ? 0 : 2 }); check('captain proposes (A wins)', r.json.result_state === 'proposed', r.text.slice(0, 160));
  check('standings ignore unconfirmed result', (await S('GET', `/tournaments/${TR}`, a.token)).json.standings.every((x) => x.points === 0));
  check('proposer cannot confirm own result', (await S('POST', `/matches/${mt.code}/confirm`, a.token, {})).status === 403);
  const oppTok = mt.home.code === T1 ? (mt.away.code === T2 ? b.token : c.token) : (mt.home.code === T2 ? b.token : c.token);
  check('other captain confirms', (await S('POST', `/matches/${mt.code}/confirm`, oppTok, {})).json.result_state === 'confirmed');
  check('confirmed result is final', (await S('POST', `/matches/${mt.code}/result`, a.token, { home_score: 9, away_score: 9 })).status === 409);
  const st = (await S('GET', `/tournaments/${TR}`, d.token)); check('non-involved member cannot see via code unless discoverable (it is)', st.status === 200);
  check('standings: winner has 3 points on top', st.json.standings[0].points === 3 && st.json.standings[0].team === 'Lions', JSON.stringify(st.json.standings));
  const m2 = det.fixtures.find((f) => f.code !== mt.code); r = await S('POST', `/matches/${m2.code}/result`, c.token, { home_score: 1, away_score: 1 }); check('organiser records directly (confirmed)', r.json.result_state === 'confirmed');
  check('outsider cannot touch a match', (await S('POST', `/matches/${m2.code}/result`, d.token, { home_score: 1, away_score: 1 })).status === 403);
  // friendly
  r = await S('POST', '/matches', a.token, { home: T1, away: T2, scheduled_at: '2030-01-01T10:00:00Z' }); check('friendly created by home captain', r.status === 201); const F = r.json.match.code;
  check('captain of neither cannot create', (await S('POST', '/matches', d.token, { home: T1, away: T2 })).status === 404);
  check('result before start refused', (await S('POST', `/matches/${F}/result`, a.token, { home_score: 1, away_score: 0 })).status === 409);
  // academy
  r = await S('POST', '/academies', c.token, { name: 'Pune Football Academy', sport: 'football', city: 'Pune', discoverable: true }); check('academy created, unverified, no fees', r.status === 201 && r.json.academy.verified === false && r.json.academy.fees === 'not_collected'); const AC = r.json.academy.code;
  const soon = new Date(Date.now() + 86400000).toISOString(), later = new Date(Date.now() + 86400000 + 3600000).toISOString();
  check('only the coach adds sessions', (await S('POST', `/academies/${AC}/sessions`, a.token, { title: 'Drills', starts_at: soon, ends_at: later, capacity: 1 })).status === 404);
  r = await S('POST', `/academies/${AC}/sessions`, c.token, { title: 'Drills', starts_at: soon, ends_at: later, capacity: 1 }); check('session added', r.status === 201); const SE = r.json.session.code;
  check('first member books', (await S('POST', `/sessions/${SE}/join`, a.token, {})).json.status === 'booked');
  check('second goes to waiting list', (await S('POST', `/sessions/${SE}/join`, b.token, {})).json.status === 'waitlisted');
  await S('POST', `/sessions/${SE}/leave`, a.token, {}); check('waiting list promoted', (await S('GET', '/sessions/mine', b.token)).json.sessions[0].my_status === 'booked');
  r = await S('POST', `/academies/${AC}/sessions`, c.token, { title: 'Seat Race', starts_at: soon, ends_at: later, capacity: 1 }); const SE2 = r.json.session.code;
  check('race session created', r.status === 201);
  check('race session first place booked', (await S('POST', `/sessions/${SE2}/join`, a.token, {})).json.status === 'booked');
  check('race session waitlist populated', (await S('POST', `/sessions/${SE2}/join`, b.token, {})).json.status === 'waitlisted');
  check('race session second waitlist populated', (await S('POST', `/sessions/${SE2}/join`, c.token, {})).json.status === 'waitlisted');
  const raceResponses = await Promise.all([S('POST', `/sessions/${SE2}/leave`, a.token, {}), S('POST', `/sessions/${SE2}/join`, d.token, {})]);
  check('concurrent seat-change requests both complete', raceResponses[0].status === 200 && raceResponses[1].status === 201, raceResponses.map((x) => x.status).join(','));
  const seatCounts = await pool.query(`SELECT status,count(*)::int n FROM howdi_sports_session_members WHERE session_id=(SELECT id FROM howdi_sports_academy_sessions WHERE code=$1) GROUP BY status`, [SE2]);
  const seatMap = Object.fromEntries(seatCounts.rows.map((x) => [x.status, x.n]));
  check('concurrent leave versus join preserves capacity and waitlist states', seatMap.booked === 1 && seatMap.waitlisted === 2 && seatMap.cancelled === 1, JSON.stringify(seatMap));
  r = await S('POST', `/academies/${AC}/sessions`, c.token, { title: 'Cancelled Session', starts_at: soon, ends_at: later, capacity: 1 }); const SE3 = r.json.session.code;
  await S('POST', `/sessions/${SE3}/join`, a.token, {}); await S('POST', `/sessions/${SE3}/join`, b.token, {});
  check('coach cancellation clears booked and waitlisted session state', (await S('POST', `/sessions/${SE3}/cancel`, c.token, {})).json.status === 'cancelled' &&
    (await pool.query(`SELECT count(*)::int n FROM howdi_sports_session_members WHERE session_id=(SELECT id FROM howdi_sports_academy_sessions WHERE code=$1) AND status IN ('booked','waitlisted')`, [SE3])).rows[0].n === 0);
  check('cancelled session cannot accept a late join', (await S('POST', `/sessions/${SE3}/join`, d.token, {})).status === 409);
  check('attendance cannot be marked before start', (await S('POST', `/sessions/${SE}/attendance`, c.token, { handle: '@bo_b' })).status === 409);
  check('member cannot cancel a session', (await S('POST', `/sessions/${SE}/cancel`, b.token, {})).status === 404);
  const nn = await pool.query(`SELECT COUNT(*) n FROM howdi_sports_events`); check('audit written', Number(nn.rows[0].n) >= 25, JSON.stringify(nn.rows));
  r = await S('GET', '/find?kind=teams&sport=football', d.token); check('only discoverable teams listed', r.json.teams.length === 1 && r.json.teams[0].code === T1);
});
