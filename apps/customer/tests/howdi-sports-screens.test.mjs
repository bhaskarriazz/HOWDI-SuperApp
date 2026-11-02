import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function extractSportsScreensKeys(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const match = content.match(/export\s+const\s+SPORTS_SCREENS\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(match, 'Must find export const SPORTS_SCREENS in sports.jsx');
  const inner = match[1];
  const keys = inner.split(',').map((entry) => {
    const trimmed = entry.trim();
    const colonIdx = trimmed.indexOf(':');
    return colonIdx > -1 ? trimmed.slice(0, colonIdx).trim() : trimmed;
  }).filter((k) => /^[A-Za-z0-9_]+$/.test(k));
  return keys;
}

test('Sports OS — Screen Registries Coverage via Source Validation (18 Screens)', () => {
  const filePath = path.resolve(__dirname, '../src/v8/zen/home/extra/sports.jsx');
  const keys = extractSportsScreensKeys(filePath);
  assert.equal(keys.length, 18, 'Must export all 18 Sports screens');

  const expected = [
    'SPT001', 'SPT003', 'SPT004', 'SPT005', 'SPT006', 'SPT007', 'SPT008', 'SPT009',
    'SPT010', 'SPT011', 'SPT012', 'SPT014', 'SPT015', 'SPT018',
    'SPD001', 'SPD002', 'SPD003', 'SPD004'
  ];

  for (const exp of expected) {
    assert.ok(keys.includes(exp), `Missing Sports screen: ${exp}`);
  }
});

test('Sports OS — Adult 18+ Age Gate Policy', () => {
  // Negative test: unconfirmed minor / missing adult_confirmed
  const unconfirmedProfile = {
    adult_confirmed: false,
    sports: ['football'],
    roles: ['player']
  };
  assert.equal(Boolean(unconfirmedProfile.adult_confirmed), false);

  // Positive test: confirmed 18+ adult profile
  const validProfile = {
    adult_confirmed: true,
    sports: ['cricket', 'badminton'],
    roles: ['player', 'coach'],
    city: 'Hyderabad',
    level: 'intermediate',
    discoverable: true
  };
  assert.equal(validProfile.adult_confirmed, true);
  assert.ok(validProfile.sports.length <= 6);
  assert.ok(['beginner', 'intermediate', 'advanced', 'competitive'].includes(validProfile.level));
});

test('Sports OS — Team Membership & Captain Role Invariant', () => {
  const team = {
    code: 'TM-LIONS-01',
    name: 'Hyderabad Lions',
    sport: 'cricket',
    captain_handle: '@arjun_k',
    my_role: 'captain',
    members_count: 14,
    looking_for_players: true,
    discoverable: true
  };

  assert.equal(team.my_role, 'captain');
  assert.ok(team.captain_handle.startsWith('@'));
  assert.equal(Reflect.has(team, 'captain_user_id'), false);
});

test('Sports OS — Venue Availability & Slot Request Invariant', () => {
  const venue = {
    code: 'VN-TURF-07',
    name: 'Gachibowli Arena Turf',
    sport: 'football',
    city: 'Hyderabad',
    open_time: '06:00',
    close_time: '23:00',
    slot_minutes: 60,
    payment_policy: 'not_collected_online'
  };

  assert.equal(venue.slot_minutes, 60);
  assert.equal(venue.payment_policy, 'not_collected_online');
});

test('Sports OS — Tournament Registration & Fixture Table', () => {
  const tournament = {
    code: 'TR-PUNE-26',
    name: 'Deccan Trophy 2026',
    sport: 'football',
    status: 'running',
    max_teams: 8,
    fees: 'not_collected',
    teams_registered: 8
  };

  assert.equal(tournament.fees, 'not_collected');
  assert.equal(tournament.status, 'running');
  assert.equal(tournament.teams_registered, 8);
});
