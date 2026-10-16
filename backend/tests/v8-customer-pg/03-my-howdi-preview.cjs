'use strict';
// Preview on: My HOWDI profile / family / size work with session-only identity and no internal ids; deletion, export and
// rewards are refused with nothing written; admin review routes need the admin session; no Shop table is touched.
const K = require('./lib.cjs');
const { check, api, pool } = K;
const LABEL = 'v8c 03 my-howdi preview';

K.run(LABEL, async () => {
  const started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' });
  check('server starts', started, K.serverLog().slice(-600)); if (!started) return;
  for (const t of ['howdi_v8_families', 'howdi_v8_family_members', 'howdi_v8_size_profiles']) check(`schema: ${t} created`, await K.tableExists(t));
  for (const t of ['howdi_v8_shop_orders', 'howdi_v8_addresses', 'howdi_v8_product_reviews', 'howdi_v8_review_reports', 'howdi_v8_ledger', 'howdi_v8_cart']) check(`no Shop table ${t}`, !(await K.tableExists(t)));

  const asha = await K.member('Asha Owner', 'asha_owner');
  const ravi = await K.member('Ravi Member', 'ravi_member');
  const meena = await K.member('Meena Outsider', 'meena_out');
  const ids = [asha.id, ravi.id, meena.id];
  const all = [];
  const call = async (m, p, o) => { const r = await api(m, p, o); all.push([`${m} ${p}`, r]); return r; };
  const unchanged = async (label) => {
    const n = (await pool.query(`SELECT (SELECT COUNT(*) FROM howdi_v8_account_deletions)::int d, (SELECT COUNT(*) FROM howdi_v8_rewards)::int r, (SELECT COUNT(*) FROM howdi_v8_vendor_reward_settings)::int s`)).rows[0];
    check(`${label}: no deletion, reward or seller-setting rows`, n.d === 0 && n.r === 0 && n.s === 0, JSON.stringify(n));
  };

  // ---- profile (contract used by App.jsx: d.profile.me)
  check('profile signed out → 401', (await call('GET', '/api/v8/me/profile')).status === 401);
  const prof = await call('GET', '/api/v8/me/profile', { token: asha.token });
  check('profile 200 with me/@handle/public_route', prof.status === 200 && prof.json.profile && prof.json.profile.me && prof.json.profile.me.public_username === 'asha_owner' && prof.json.profile.public_route === '/@asha_owner', prof.text.slice(0, 300));
  const patch = await call('PATCH', '/api/v8/me/profile', { token: asha.token, body: { name: 'Asha O.', headline: 'Potter', about: 'Clay since 2010', user_id: ravi.id, email: 'new@example.test', phone: '9000000000', password_hash: 'x' } });
  check('profile PATCH updates name/headline/about only', patch.status === 200 && patch.json.profile.name === 'Asha O.' && patch.json.profile.headline === 'Potter' && patch.json.profile.about === 'Clay since 2010', patch.text.slice(0, 300));
  const u = (await pool.query(`SELECT full_name, email, phone, password_hash FROM users WHERE id=$1`, [asha.id])).rows[0];
  check('client email/phone/password ignored; other users untouched', u.full_name === 'Asha O.' && u.email === asha.email && u.phone === asha.phone && u.password_hash === 'x'
    && (await pool.query(`SELECT full_name FROM users WHERE id=$1`, [ravi.id])).rows[0].full_name === 'Ravi Member', JSON.stringify(u));
  check('profile short name → 400', (await call('PATCH', '/api/v8/me/profile', { token: asha.token, body: { name: 'A' } })).status === 400);
  check('profile DELETE → 405', (await call('DELETE', '/api/v8/me/profile', { token: asha.token })).status === 405);

  // ---- family
  const f0 = await call('GET', '/api/v8/me/family', { token: asha.token });
  check('family empty state', f0.status === 200 && f0.json.family === null && Array.isArray(f0.json.invitations) && f0.json.max === 6, f0.text.slice(0, 200));
  const f1 = await call('POST', '/api/v8/me/family', { token: asha.token, body: { name: 'Rao family', owner_id: ravi.id } });
  check('create family (owner from session)', f1.status === 200 && f1.json.family && f1.json.family.is_owner === true && f1.json.family.owner.public_username === 'asha_owner', f1.text.slice(0, 300));
  check('owner stored from session', Number((await pool.query(`SELECT owner_id FROM howdi_v8_families`)).rows[0].owner_id) === asha.id);
  check('second family → 409', (await call('POST', '/api/v8/me/family', { token: asha.token, body: { name: 'Another' } })).status === 409);
  check('invite bad relation → 400', (await call('POST', '/api/v8/me/family/invite', { token: asha.token, body: { handle: '@ravi_member', relation: 'boss' } })).status === 400);
  check('invite unknown handle → 404', (await call('POST', '/api/v8/me/family/invite', { token: asha.token, body: { handle: '@nobody_here', relation: 'sibling' } })).status === 404);
  check('invite by raw user id → 404 (handles only)', (await call('POST', '/api/v8/me/family/invite', { token: asha.token, body: { handle: String(ravi.id), relation: 'sibling' } })).status === 404);
  const inv = await call('POST', '/api/v8/me/family/invite', { token: asha.token, body: { handle: '@ravi_member', relation: 'sibling' } });
  check('invite by @handle → invited', inv.status === 200 && inv.json.family.members.some((m) => m.person.public_username === 'ravi_member' && m.status === 'invited'), inv.text.slice(0, 300));
  check('non-owner cannot invite', (await call('POST', '/api/v8/me/family/invite', { token: ravi.token, body: { handle: '@meena_out', relation: 'other' } })).status === 403);
  const seen = await call('GET', '/api/v8/me/family', { token: ravi.token });
  check('invitee sees the invitation', seen.status === 200 && seen.json.invitations.length === 1 && seen.json.invitations[0].from.public_username === 'asha_owner', seen.text.slice(0, 300));
  check('outsider cannot accept someone else’s invitation', (await call('POST', '/api/v8/me/family/respond', { token: meena.token, body: { from: '@asha_owner', accept: true } })).status === 404);
  const acc = await call('POST', '/api/v8/me/family/respond', { token: ravi.token, body: { from: '@asha_owner', accept: true } });
  check('accept → active member', acc.status === 200 && acc.json.family && acc.json.family.is_owner === false && acc.json.family.members.some((m) => m.me && m.status === 'active'), acc.text.slice(0, 300));
  const notif = (await pool.query(`SELECT kind FROM howdi_v8_notifications WHERE user_id=$1 ORDER BY id`, [asha.id])).rows.map((r) => r.kind);
  check('owner notified in the V8 notification table', notif.includes('FAMILY_JOINED'), JSON.stringify(notif));
  check('member cannot close the group', (await call('DELETE', '/api/v8/me/family', { token: ravi.token })).status === 403);
  check('owner cannot "leave" (409 OWNER)', (await call('POST', '/api/v8/me/family/leave', { token: asha.token, body: {} })).status === 409);
  const left = await call('POST', '/api/v8/me/family/leave', { token: ravi.token, body: {} });
  check('member leaves', left.status === 200 && left.json.family === null);
  const closed = await call('DELETE', '/api/v8/me/family', { token: asha.token });
  check('owner closes the group', closed.status === 200 && closed.json.family === null && (await pool.query(`SELECT COUNT(*)::int n FROM howdi_v8_families`)).rows[0].n === 0);

  // ---- size profile
  check('size empty', (await call('GET', '/api/v8/me/size', { token: asha.token })).json.size === null);
  check('size without consent → 400', (await call('PUT', '/api/v8/me/size', { token: asha.token, body: { height_cm: 165 } })).status === 400);
  check('size out of range → 400', (await call('PUT', '/api/v8/me/size', { token: asha.token, body: { height_cm: 400, consent: true } })).status === 400);
  check('size empty body → 400', (await call('PUT', '/api/v8/me/size', { token: asha.token, body: { consent: true } })).status === 400);
  const sz = await call('PUT', '/api/v8/me/size', { token: asha.token, body: { height_cm: 165.26, chest_cm: 92, fit: 'loose', consent: true, user_id: ravi.id } });
  check('size saved and rounded', sz.status === 200 && sz.json.size && sz.json.size.height_cm === 165.3 && sz.json.size.chest_cm === 92 && sz.json.size.fit === 'loose', sz.text.slice(0, 300));
  check('size row belongs to the session user only', (await pool.query(`SELECT user_id FROM howdi_v8_size_profiles`)).rows.map((r) => Number(r.user_id)).join() === String(asha.id));
  check('other member sees no size', (await call('GET', '/api/v8/me/size', { token: ravi.token })).json.size === null);
  const del = await call('DELETE', '/api/v8/me/size', { token: asha.token });
  check('size deleted', del.status === 200 && del.json.size === null && (await pool.query(`SELECT COUNT(*)::int n FROM howdi_v8_size_profiles`)).rows[0].n === 0);

  // ---- closed features
  for (const [m, p, body] of [['GET', '/api/v8/me/deletion'], ['POST', '/api/v8/me/deletion', { reason: 'x' }], ['DELETE', '/api/v8/me/deletion'], ['GET', '/api/v8/me/export'],
    ['GET', '/api/v8/me/rewards'], ['POST', '/api/v8/me/rewards/redeem', { points: 10 }], ['PUT', '/api/v8/me/rewards/seller-setting', { funded_by: 'seller' }]]) {
    const r = await call(m, p, { token: asha.token, body });
    check(`${m} ${p} → 404 ME_FEATURE_DISABLED`, r.status === 404 && r.json && r.json.code === 'ME_FEATURE_DISABLED', `${r.status} ${r.text.slice(0, 120)}`);
  }
  await unchanged('after closed-feature calls');
  const adminQ = await api('GET', '/api/admin/v8/reviews/queue', { token: asha.token });
  check('admin review queue refused to a customer token', adminQ.status === 401 && adminQ.json.code === 'ADMIN_SESSION_REQUIRED');
  check('/api/v8/me/roles not served by this preview', (await call('GET', '/api/v8/me/roles', { token: asha.token })).status !== 200);
  for (const t of ['howdi_v8_shop_orders', 'howdi_v8_addresses', 'howdi_v8_product_reviews', 'howdi_v8_ledger']) check(`still no ${t}`, !(await K.tableExists(t)));
  check('still no wallet or PIN rows', (await pool.query(`SELECT (SELECT COUNT(*) FROM howdi_v8_wallets)::int + (SELECT COUNT(*) FROM howdi_v8_hpay_pins)::int n`)).rows[0].n === 0);

  // ---- no internal identifiers in any response
  for (const [name, r] of all) { const h = K.leaks(r, ids); check(`no internal ids: ${name}`, h.length === 0, h.join(', ')); }
  return;
});
