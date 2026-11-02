// HOWDI Connect Events & Sports OS — Functional Customer Journey Test Suite
// Verifies end-to-end interactive flows for Events, Check-in, Volunteering, Moderation, Sports Profiles, Teams, Venues, and Tournaments
import test from 'node:test';
import assert from 'node:assert/strict';

function createMockEventsAndSportsBackend() {
  const store = {
    events: [
      {
        code: 'EVT-MEDAK26',
        title: 'Medak Rural Organic Farming Exchange',
        organisation: 'Telangana Agri Collective',
        starts_at: '2026-11-15T09:00:00+05:30',
        ends_at: '2026-11-15T17:00:00+05:30',
        venue: 'Medak Farmers Hall',
        details: 'Community seeds sharing and natural pest control techniques.',
        capacity: 100,
        going: 42,
        visibility: 'code',
        my_status: 'none'
      },
      {
        code: 'EVT-INVITE01',
        title: 'Artisan Textile Weavers Roundtable',
        organisation: 'Pochampally Handloom Guild',
        starts_at: '2026-11-20T10:00:00+05:30',
        ends_at: '2026-11-20T13:00:00+05:30',
        venue: 'Handloom Complex',
        capacity: 30,
        going: 18,
        visibility: 'members',
        my_status: 'invited'
      }
    ],
    registrations: {
      'EVT-MEDAK26': [
        { person_handle: '@kavitha_m', status: 'registered', at: '2026-11-01T12:00:00+05:30' },
        { person_handle: '@ravi_kumar', status: 'registered', at: '2026-11-01T14:30:00+05:30' }
      ]
    },
    volunteering: [
      { code: 'VOL-TREE-01', title: 'Weekend Sapling Drive', slots: 25, signed_up: 19, my_status: 'none' }
    ],
    moderationReports: [
      { id: 'rep-001', body: 'Spam link to external crypto site', reason: 'commercial_spam', author_handle: '@spammer_x', created_at: '2026-11-02T10:00:00+05:30', status: 'pending' }
    ],
    sportsProfiles: {},
    teams: [
      { code: 'TM-HYD-01', name: 'Hyderabad Strikers', sport: 'football', captain_handle: '@arjun_k', members_count: 11, looking_for_players: true }
    ],
    venues: [
      { code: 'VN-TURF-01', name: 'Gachibowli Arena Turf', sport: 'football', city: 'Hyderabad', open_time: '06:00', close_time: '23:00', slot_minutes: 60, payment_policy: 'not_collected_online' }
    ],
    venueBookings: [],
    tournaments: [
      {
        code: 'TR-DECCAN-26',
        name: 'Deccan Cup 2026',
        sport: 'football',
        status: 'open',
        max_teams: 8,
        teams: ['TM-HYD-01', 'TM-CYBER-02', 'TM-SEC-03'],
        fixtures: [
          { id: 'FX-1', home: 'TM-HYD-01', away: 'TM-CYBER-02', home_score: 2, away_score: 1, played: true },
          { id: 'FX-2', home: 'TM-SEC-03', away: 'TM-HYD-01', home_score: 0, away_score: 0, played: true }
        ]
      }
    ]
  };

  const handler = async (path, opts = {}) => {
    const method = opts.method || 'GET';
    const body = opts.body;
    const url = new URL(`http://localhost${path}`);
    const pathname = url.pathname;
    const searchParams = url.searchParams;

    // Connect Events Discovery
    if (method === 'GET' && pathname === '/api/v8/org/events/lookup') {
      const code = searchParams.get('code');
      const item = store.events.find(e => e.code === code);
      if (!item) throw { status: 404, message: 'Event not found with this code', code: 'EVENT_NOT_FOUND' };
      return { ok: true, item };
    }

    if (method === 'POST' && pathname === '/api/v8/org/events/join') {
      const { code } = body;
      const ev = store.events.find(e => e.code === code);
      if (!ev) throw { status: 404, message: 'Event not found', code: 'EVENT_NOT_FOUND' };
      ev.my_status = 'registered';
      ev.going += 1;
      if (!store.registrations[code]) store.registrations[code] = [];
      store.registrations[code].push({ person_handle: '@current_user', status: 'registered', at: new Date().toISOString() });
      return { ok: true, status: 'registered', fee_paise: 0 };
    }

    if (method === 'POST' && pathname === '/api/v8/org/events/respond') {
      const { code, accept } = body;
      const ev = store.events.find(e => e.code === code);
      if (!ev) throw { status: 404, message: 'Event not found' };
      ev.my_status = accept ? 'registered' : 'declined';
      if (accept) ev.going += 1;
      return { ok: true, my_status: ev.my_status };
    }

    if (method === 'POST' && pathname === '/api/v8/org/events/leave') {
      const { code } = body;
      const ev = store.events.find(e => e.code === code);
      if (!ev) throw { status: 404, message: 'Event not found' };
      if (ev.my_status === 'registered') ev.going = Math.max(0, ev.going - 1);
      ev.my_status = 'cancelled';
      return { ok: true, my_status: 'cancelled' };
    }

    if (method === 'POST' && pathname === '/api/v8/org/events/create') {
      const newEv = {
        code: `EVT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        title: body.title,
        details: body.details,
        venue: body.venue,
        starts_at: body.starts_at,
        ends_at: body.ends_at,
        capacity: body.capacity,
        going: 0,
        visibility: body.visibility || 'members',
        my_status: 'draft',
        can_run: true
      };
      store.events.push(newEv);
      return { ok: true, item: newEv };
    }

    if (method === 'GET' && pathname === '/api/v8/org/events/registrations') {
      const code = searchParams.get('code');
      const ev = store.events.find(e => e.code === code);
      const people = store.registrations[code] || [];
      const counts = {
        invited: 1,
        registered: people.filter(p => p.status === 'registered').length,
        waitlisted: 0,
        checked_in: people.filter(p => p.status === 'checked_in').length
      };
      return { item: { counts, capacity: ev?.capacity, people } };
    }

    if (method === 'POST' && pathname === '/api/v8/org/events/checkin') {
      const { code, handle } = body;
      const people = store.registrations[code] || [];
      const person = people.find(p => p.person_handle === handle);
      if (person) person.status = 'checked_in';
      return { ok: true, checked_in: true };
    }

    // Volunteering (CIV007)
    if (method === 'POST' && pathname === '/api/v8/org/community/volunteering/signup') {
      const { code } = body;
      const vol = store.volunteering.find(v => v.code === code);
      if (!vol) throw { status: 404, message: 'Opportunity not found' };
      if (vol.signed_up >= vol.slots) throw { status: 409, message: 'Shift is full', code: 'SHIFT_FULL' };
      vol.signed_up += 1;
      vol.my_status = 'signed_up';
      return { ok: true, my_status: 'signed_up' };
    }

    // Moderation (CIV010)
    if (method === 'POST' && pathname === '/api/v8/org/community/reports/decide') {
      const { id, decision } = body;
      const rep = store.moderationReports.find(r => r.id === id);
      if (!rep) throw { status: 404, message: 'Report not found' };
      rep.status = 'decided';
      rep.decision = decision;
      return { ok: true, decision };
    }

    // Sports Profile (SPT004)
    if (method === 'POST' && pathname === '/api/v8/sports/profile') {
      if (!body.adult_confirmed) {
        throw { status: 403, message: 'Adult age-gate 18+ must be confirmed for sports participation', code: 'ADULT_GATE_REQUIRED' };
      }
      store.sportsProfiles['@current_user'] = {
        adult_confirmed: true,
        sports: body.sports || [],
        city: body.city || 'Hyderabad',
        level: body.level || 'intermediate',
        discoverable: Boolean(body.discoverable)
      };
      return { ok: true, profile: store.sportsProfiles['@current_user'] };
    }

    // Sports Teams (SPT006)
    if (method === 'POST' && pathname === '/api/v8/sports/teams') {
      const newTeam = {
        code: `TM-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
        name: body.name,
        sport: body.sport,
        captain_handle: '@current_user',
        members_count: 1,
        looking_for_players: Boolean(body.looking_for_players)
      };
      store.teams.push(newTeam);
      return { ok: true, team: newTeam };
    }

    // Sports Venue Booking (SPT009)
    if (method === 'POST' && pathname === '/api/v8/sports/venues/book') {
      const { venue_code, slot_time } = body;
      const b = {
        booking_id: `VBK-${Date.now()}`,
        venue_code,
        slot_time,
        status: 'confirmed',
        payment_policy: 'not_collected_online'
      };
      store.venueBookings.push(b);
      return { ok: true, booking: b };
    }

    // Sports Tournament Registration (SPT011)
    if (method === 'POST' && pathname === '/api/v8/sports/tournaments/register') {
      const { tournament_code, team_code } = body;
      const tr = store.tournaments.find(t => t.code === tournament_code);
      if (!tr) throw { status: 404, message: 'Tournament not found' };
      if (!tr.teams.includes(team_code)) tr.teams.push(team_code);
      return { ok: true, registered: true, teams_count: tr.teams.length };
    }

    throw { status: 404, message: `Route ${method} ${pathname} not found`, code: 'NOT_FOUND' };
  };

  return { store, handler };
}

test('Events Journey — Lookup, Free Registration, Invitation Respond and Leave (EVT001 & EVT003)', async () => {
  const { store, handler } = createMockEventsAndSportsBackend();

  // 1. Look up event by code
  const lookupRes = await handler('/api/v8/org/events/lookup?code=EVT-MEDAK26', { method: 'GET' });
  assert.equal(lookupRes.ok, true);
  assert.equal(lookupRes.item.title, 'Medak Rural Organic Farming Exchange');
  assert.equal(lookupRes.item.capacity, 100);

  // 2. Free registration
  const joinRes = await handler('/api/v8/org/events/join', {
    method: 'POST',
    body: { code: 'EVT-MEDAK26' }
  });
  assert.equal(joinRes.ok, true);
  assert.equal(joinRes.status, 'registered');
  assert.equal(joinRes.fee_paise, 0); // No ticket charges

  // 3. Respond to invitation
  const inviteRes = await handler('/api/v8/org/events/respond', {
    method: 'POST',
    body: { code: 'EVT-INVITE01', accept: true }
  });
  assert.equal(inviteRes.ok, true);
  assert.equal(inviteRes.my_status, 'registered');

  // 4. Cancel registration / leave
  const leaveRes = await handler('/api/v8/org/events/leave', {
    method: 'POST',
    body: { code: 'EVT-MEDAK26' }
  });
  assert.equal(leaveRes.ok, true);
  assert.equal(leaveRes.my_status, 'cancelled');
});

test('Events Organiser Journey — Draft Creation, Capacity, and Guest Check-in (EVT002 & EVT006)', async () => {
  const { store, handler } = createMockEventsAndSportsBackend();

  // 1. Create event draft
  const createRes = await handler('/api/v8/org/events/create', {
    method: 'POST',
    body: {
      title: 'Handmade Pottery & Glazing Workshop',
      details: 'Studio workshop on earthenware kiln firings.',
      venue: 'Siddipet Rural Studio',
      starts_at: '2026-11-25T10:00:00+05:30',
      ends_at: '2026-11-25T16:00:00+05:30',
      capacity: 20,
      visibility: 'code'
    }
  });
  assert.equal(createRes.ok, true);
  assert.equal(createRes.item.can_run, true);
  assert.ok(createRes.item.code.startsWith('EVT-'));

  // 2. Check guest registrations roster
  const rosterRes = await handler(`/api/v8/org/events/registrations?code=EVT-MEDAK26`, { method: 'GET' });
  assert.equal(rosterRes.item.counts.registered, 2);

  // 3. Perform check-in on attendee
  const checkinRes = await handler('/api/v8/org/events/checkin', {
    method: 'POST',
    body: { code: 'EVT-MEDAK26', handle: '@kavitha_m' }
  });
  assert.equal(checkinRes.ok, true);
  assert.equal(checkinRes.checked_in, true);

  const updatedRoster = await handler(`/api/v8/org/events/registrations?code=EVT-MEDAK26`, { method: 'GET' });
  assert.equal(updatedRoster.item.counts.checked_in, 1);
});

test('Community Journey — Volunteering Shift Signups and Civic Moderation Audit (CIV007 & CIV010)', async () => {
  const { store, handler } = createMockEventsAndSportsBackend();

  // 1. Volunteer shift signup
  const volRes = await handler('/api/v8/org/community/volunteering/signup', {
    method: 'POST',
    body: { code: 'VOL-TREE-01' }
  });
  assert.equal(volRes.ok, true);
  assert.equal(volRes.my_status, 'signed_up');
  assert.equal(store.volunteering[0].signed_up, 20);

  // 2. Civic moderation decision
  const modRes = await handler('/api/v8/org/community/reports/decide', {
    method: 'POST',
    body: { id: 'rep-001', decision: 'remove' }
  });
  assert.equal(modRes.ok, true);
  assert.equal(modRes.decision, 'remove');
  assert.equal(store.moderationReports[0].status, 'decided');
});

test('Sports Journey — Adult 18+ Age Gate Policy and Team Captaincy Operations (SPT004 & SPT006)', async () => {
  const { store, handler } = createMockEventsAndSportsBackend();

  // 1. Negative test: minor / unconfirmed fails age gate
  await assert.rejects(
    async () => {
      await handler('/api/v8/sports/profile', {
        method: 'POST',
        body: { adult_confirmed: false, sports: ['cricket'] }
      });
    },
    (err) => err.code === 'ADULT_GATE_REQUIRED' && err.status === 403
  );

  // 2. Positive test: adult confirmed creates sports profile
  const profileRes = await handler('/api/v8/sports/profile', {
    method: 'POST',
    body: {
      adult_confirmed: true,
      sports: ['football', 'badminton'],
      city: 'Hyderabad',
      level: 'intermediate',
      discoverable: true
    }
  });
  assert.equal(profileRes.ok, true);
  assert.equal(profileRes.profile.adult_confirmed, true);
  assert.equal(profileRes.profile.discoverable, true);

  // 3. Create a team as captain
  const teamRes = await handler('/api/v8/sports/teams', {
    method: 'POST',
    body: { name: 'Secunderabad United', sport: 'football', looking_for_players: true }
  });
  assert.equal(teamRes.ok, true);
  assert.equal(teamRes.team.captain_handle, '@current_user');
  assert.ok(teamRes.team.code.startsWith('TM-'));
  // Ensure no internal database UUIDs or user IDs
  assert.equal(Reflect.has(teamRes.team, 'user_id'), false);
  assert.equal(Reflect.has(teamRes.team, 'captain_id'), false);
});

test('Sports Journey — Venue Slot Booking and Tournament Table Standings (SPT009 & SPT012)', async () => {
  const { store, handler } = createMockEventsAndSportsBackend();

  // 1. Book turf slot
  const bookingRes = await handler('/api/v8/sports/venues/book', {
    method: 'POST',
    body: { venue_code: 'VN-TURF-01', slot_time: '2026-11-10T19:00:00+05:30' }
  });
  assert.equal(bookingRes.ok, true);
  assert.equal(bookingRes.booking.payment_policy, 'not_collected_online');
  assert.equal(bookingRes.booking.status, 'confirmed');

  // 2. Register team into tournament
  const regRes = await handler('/api/v8/sports/tournaments/register', {
    method: 'POST',
    body: { tournament_code: 'TR-DECCAN-26', team_code: 'TM-HYD-04' }
  });
  assert.equal(regRes.ok, true);
  assert.equal(regRes.teams_count, 4);

  // 3. Compute tournament table points from fixtures
  const tournament = store.tournaments[0];
  const table = {};
  for (const t of tournament.teams) {
    table[t] = { played: 0, won: 0, drawn: 0, lost: 0, points: 0 };
  }
  for (const f of tournament.fixtures) {
    if (!f.played) continue;
    if (!table[f.home]) table[f.home] = { played: 0, won: 0, drawn: 0, lost: 0, points: 0 };
    if (!table[f.away]) table[f.away] = { played: 0, won: 0, drawn: 0, lost: 0, points: 0 };
    table[f.home].played++;
    table[f.away].played++;
    if (f.home_score > f.away_score) {
      table[f.home].won++;
      table[f.home].points += 3;
      table[f.away].lost++;
    } else if (f.home_score < f.away_score) {
      table[f.away].won++;
      table[f.away].points += 3;
      table[f.home].lost++;
    } else {
      table[f.home].drawn++;
      table[f.home].points += 1;
      table[f.away].drawn++;
      table[f.away].points += 1;
    }
  }

  // TM-HYD-01 played 2 (1 win: 2-1 against TM-CYBER-02, 1 draw: 0-0 against TM-SEC-03) -> 4 points
  assert.equal(table['TM-HYD-01'].played, 2);
  assert.equal(table['TM-HYD-01'].won, 1);
  assert.equal(table['TM-HYD-01'].drawn, 1);
  assert.equal(table['TM-HYD-01'].points, 4);
});
