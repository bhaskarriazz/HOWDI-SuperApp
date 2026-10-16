'use strict';
// MOVE-ADDR-01 on the real server: the legacy address book GET /api/addresses/me has the shape the adapter maps from
// (addresses[].id/label/address_line1/address_line2/landmark/city/state), is session-authenticated (401 when signed out),
// returns only the caller's own rows, and the mapped Move DTO carries no phone, recipient name, pincode or identifier.
// The old Move source, GET /api/v8/shop/addresses, is refused. No write path is exercised.
const path = require('node:path');
const K = require('./lib.cjs');
const { check, api, pool } = K;
const LABEL = 'v8c 05 move places adapter';

K.run(LABEL, async () => {
  const started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' });
  check('server starts', started, K.serverLog().slice(-600)); if (!started) return;
  const { mapAddressesToPlaces, MOVE_PLACES_PATH } = await import(path.join(__dirname, '../../../apps/customer/src/v8/move/movePlaces.mjs'));
  check('adapter path is the address book', MOVE_PLACES_PATH === '/api/addresses/me');

  const asha = await K.member('Asha Mover', 'asha_moves');
  const ravi = await K.member('Ravi Other', 'ravi_other');
  const insert = (u, label, line1, line2, landmark, city, state, pin, dflt) => pool.query(
    `INSERT INTO user_addresses(user_id,label,full_name,phone,address_line1,address_line2,landmark,city,state,pincode,country,address_type,is_default) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'India','home',$11)`,
    [u.id, label, u.name, u.phone, line1, line2, landmark, city, state, pin, dflt]);
  await insert(asha, 'Home', '14 Kiln Lane', 'Flat 2B', 'Opp. temple tank', 'Warangal', 'Telangana', '506002', true);
  await insert(asha, 'Office', 'Tower 3, HITEC City', null, '', 'Hyderabad', 'Telangana', '500081', false);
  await insert(ravi, 'Ravi Home', '9 Other Street', null, '', 'Nizamabad', 'Telangana', '503001', true);
  const before = Number((await pool.query(`SELECT COUNT(*) n FROM user_addresses`)).rows[0].n);

  // ---- contract shape of the legacy endpoint
  const r = await api('GET', MOVE_PLACES_PATH, { token: asha.token });
  check('GET /api/addresses/me 200 success', r.status === 200 && r.json && r.json.status === 'success', `${r.status} ${r.text.slice(0, 160)}`);
  const rows = (r.json && r.json.addresses) || [];
  check('returns only the caller’s own addresses', Array.isArray(rows) && rows.length === 2 && rows.every((a) => ['Home', 'Office'].includes(a.label)), JSON.stringify(rows.map((a) => a.label)));
  for (const f of ['id', 'label', 'address_line1', 'address_line2', 'landmark', 'city', 'state']) check(`legacy row has field ${f}`, rows.length > 0 && f in rows[0]);
  check('legacy response already omits user_id', !rows.some((a) => 'user_id' in a));
  check('legacy response still carries phone/full_name (the adapter must drop them)', rows.some((a) => a.phone && a.full_name));

  // ---- the mapped Move DTO
  const items = mapAddressesToPlaces(r.json);
  const dto = JSON.stringify(items);
  check('two places mapped, default first', items.length === 2 && items[0].name === 'Home' && items[1].name === 'Office', dto);
  check('approved fields only', items.every((p) => JSON.stringify(Object.keys(p).sort()) === JSON.stringify(['city', 'key', 'landmark', 'line1', 'line2', 'name', 'state'])));
  check('DTO carries no phone, recipient name, pincode or country', !dto.includes(asha.phone) && !dto.includes(asha.name) && !dto.includes('506002') && !dto.includes('500081') && !dto.includes('India'));
  check('DTO carries no raw address id, user id or UUID', !rows.some((a) => dto.includes(String(a.id))) && !dto.includes(String(asha.id)) && !/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(dto) && K.forbiddenKeys(items).length === 0, K.forbiddenKeys(items).join(','));
  check('keys are opaque and unique', items.every((p) => /^ADR-[0-9A-F]{16}$/.test(p.key)) && new Set(items.map((p) => p.key)).size === 2);
  check('other member’s address is never visible', !dto.includes('Other Street') && !dto.includes('Nizamabad'));

  // ---- states: signed out / expired session, and the old source is closed
  const anon = await api('GET', MOVE_PLACES_PATH);
  check('signed out → 401 with sign-in message', anon.status === 401 && anon.json && /sign in/i.test(anon.json.message || ''), `${anon.status} ${anon.text.slice(0, 120)}`);
  const stale = await api('GET', MOVE_PLACES_PATH, { token: 'tok-expired-' + Date.now() });
  check('unknown/expired token → 401', stale.status === 401);
  const old = await api('GET', '/api/v8/shop/addresses', { token: asha.token });
  check('old Move source /api/v8/shop/addresses → 404 SHOP_FEATURE_DISABLED', old.status === 404 && old.json && old.json.code === 'SHOP_FEATURE_DISABLED');

  // ---- read-only: nothing written, no V8 address table
  check('no address rows created or changed by reads', Number((await pool.query(`SELECT COUNT(*) n FROM user_addresses`)).rows[0].n) === before);
  check('no howdi_v8_addresses table', !(await K.tableExists('howdi_v8_addresses')));
  return;
});
