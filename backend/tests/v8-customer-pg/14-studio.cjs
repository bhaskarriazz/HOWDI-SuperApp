'use strict';
// Studio: creator requests (opt-in, no payment), private media with rights declarations, farms/crops isolation, read-only schemes.
const K = require('./lib.cjs');
const { check, pool } = K;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
K.run('v8c 14 studio', async () => {
  const started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' });
  check('server starts', started, K.serverLog().slice(-600)); if (!started) return;
  const a = await K.member('Asha A', 'asha_a'), b = await K.member('Bo B', 'bo_b');
  const S = (m, p, t, body) => K.api(m, '/api/v8/studio' + p, { token: t, body });
  check('signed out refused', (await S('GET', '/artist')).status === 401);
  // requests
  let r = await S('POST', '/requests', b.token, { artist: '@asha_a', kind: 'booking', message: 'Can you play at our event?' });
  check('closed by default (404, same as unknown)', r.status === 404 && r.json.code === 'NOT_TAKING_REQUESTS', r.text.slice(0, 160));
  r = await S('PUT', '/artist', a.token, { accepting_requests: true, headline: 'Folk singer' }); check('artist opts in', r.status === 200 && r.json.accepting_requests === true, r.text.slice(0, 160));
  r = await S('POST', '/requests', a.token, { artist: 'asha_a', kind: 'booking', message: 'hello there' }); check('self refused', r.status === 409, r.text.slice(0, 120));
  r = await S('POST', '/requests', b.token, { artist: '@asha_a', kind: 'booking', message: 'Can you play at our event?', proposed_on: '2020-01-01' }); check('past date refused', r.status === 400);
  r = await S('POST', '/requests', b.token, { artist: '@asha_a', kind: 'booking', message: 'Can you play at our event?', proposed_on: '2099-01-01' }); check('request sent', r.status === 201 && /^REQ-/.test(r.json.request.code), r.text.slice(0, 160));
  const rc = r.json.request.code;
  check('duplicate refused', (await S('POST', '/requests', b.token, { artist: '@asha_a', kind: 'collaboration', message: 'again please' })).status === 409);
  r = await S('GET', '/requests?box=received', a.token); check('artist sees it, payment not collected', r.json.requests.length === 1 && r.json.requests[0].with === '@bo_b' && r.json.payment === 'not_collected', r.text.slice(0, 200));
  check('sender cannot respond', (await S('POST', `/requests/${rc}/respond`, b.token, { decision: 'accepted' })).status === 404);
  r = await S('POST', `/requests/${rc}/respond`, a.token, { decision: 'accepted', note: 'Yes' }); check('accepted', r.json.status === 'accepted');
  check('cannot decide twice', (await S('POST', `/requests/${rc}/respond`, a.token, { decision: 'declined' })).status === 409);
  // portfolio + media
  r = await S('POST', '/media', a.token, { title: 'Cover', file: { dataUrl: PNG } }); check('upload defaults to rights unknown, not publishable', r.status === 201 && r.json.media.rights.basis === 'unknown' && r.json.media.publishable === false && r.json.media.rights.verified === false, r.text.slice(0, 250));
  const mc = r.json.media.code;
  check('bad file type refused', (await S('POST', '/media', a.token, { title: 'x file', file: { dataUrl: 'data:text/html;base64,PGI+' } })).status === 400);
  check('licensed needs holder+note', (await S('POST', `/media/${mc}/rights`, a.token, { basis: 'licensed' })).json.code === 'RIGHTS_DETAILS_REQUIRED');
  r = await S('POST', `/media/${mc}/rights`, a.token, { basis: 'licensed', holder: 'Studio X', license_note: 'CC-BY 4.0' }); check('declared but unverified', r.json.media.rights.status.includes('not verified') && r.json.media.rights.verified === false, r.text.slice(0, 250));
  check('other member cannot read file', (await K.api('GET', `/api/v8/studio/media/${mc}/file`, { token: b.token })).status === 404);
  check('owner reads file', (await K.api('GET', `/api/v8/studio/media/${mc}/file`, { token: a.token })).status === 200);
  check('other member cannot attach it', (await S('POST', '/portfolio', b.token, { title: 'Mine now', kind: 'art', media: mc })).status === 404);
  r = await S('POST', '/portfolio', a.token, { title: 'First EP', kind: 'music', media: mc }); check('portfolio item private', r.status === 201 && r.json.item.visibility === 'private', r.text.slice(0, 160));
  check('portfolio not visible to others', (await S('GET', '/portfolio', b.token)).json.items.length === 0);
  // farms
  r = await S('POST', '/farms', a.token, { name: 'North plot', farm_type: 'crop', state: 'Punjab', district: 'Ludhiana', size_acres: 4.5 }); check('farm created', r.status === 201 && /^FRM-/.test(r.json.farm.code), r.text.slice(0, 200));
  const fc = r.json.farm.code;
  check('other member cannot add crop', (await S('POST', `/farms/${fc}/crops`, b.token, { crop: 'Wheat', season: 'rabi' })).status === 404);
  check('harvest before sowing refused', (await S('POST', `/farms/${fc}/crops`, a.token, { crop: 'Wheat', season: 'rabi', sown_on: '2026-11-10', expected_harvest_on: '2026-10-01' })).status === 400);
  r = await S('POST', `/farms/${fc}/crops`, a.token, { crop: 'Wheat', season: 'rabi', area_acres: 2, sown_on: '2026-11-10' }); check('crop added', r.status === 201 && r.json.crop.status === 'planned', r.text.slice(0, 200));
  const cc = r.json.crop.code;
  r = await S('POST', `/crops/${cc}/edit`, a.token, { status: 'growing' }); check('crop edited', r.json.crop.status === 'growing', r.text.slice(0, 160));
  check('other member cannot edit crop', (await S('POST', `/crops/${cc}/edit`, b.token, { status: 'abandoned' })).status === 404);
  check('other member sees no farms', (await S('GET', '/farms', b.token)).json.farms.length === 0);
  r = await S('GET', '/farms', a.token); check('own farm lists crop', r.json.farms[0].crops.length === 1);
  // schemes
  r = await S('GET', '/schemes', a.token); check('schemes empty and informational', r.status === 200 && r.json.schemes.length === 0 && /Information only/.test(r.json.note));
  check('no scheme write API', (await S('POST', '/schemes', a.token, { title: 'x' })).status === 404);
  const ev = await pool.query(`SELECT COUNT(*) n FROM howdi_studio_events`); check('audit written', Number(ev.rows[0].n) >= 8, JSON.stringify(ev.rows));
});
