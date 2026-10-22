'use strict';
// Connect knowledge settings (CNXKNOW1): own settings only (a spoofed userId is ignored), domain follows and muted topics toggle and read back, collections list.
const K = require('./lib.cjs');
const { check, pool } = K;
K.run('v8c 13 connect prefs', async () => {
  const started = await K.startWith({ HOWDI_V8_CUSTOMER_PREVIEW: '1', HOWDI_PREVIEW_SANDBOX: '1', NODE_ENV: 'development' });
  check('server starts', started, K.serverLog().slice(-600)); if (!started) return;
  const a = await K.member('Asha A', 'asha_a'), b = await K.member('Bo B', 'bo_b');
  const g = await K.api('GET', '/api/connect/knowledge/preferences', {}); check('signed out refused', g.status === 401, g.text.slice(0, 120));
  let r = await K.api('GET', '/api/connect/knowledge/preferences', { token: a.token }); check('empty by default', r.status === 200 && r.json.preferences === null && r.json.domain_follows.length === 0, r.text.slice(0, 200));
  r = await K.api('POST', '/api/connect/knowledge/preferences', { token: a.token, body: { userId: b.id, preferredLanguage: 'hi', localCity: 'Pune', serendipityEnabled: false, diversityLevel: 70, localPriority: 20 } });
  check('saved', r.status === 200, r.text.slice(0, 200));
  r = await K.api('GET', '/api/connect/knowledge/preferences', { token: a.token }); check('reads back', r.json.preferences && r.json.preferences.preferred_language === 'hi' && r.json.preferences.local_city === 'Pune' && r.json.preferences.serendipity_enabled === false && r.json.preferences.diversity_level === 70, r.text.slice(0, 300));
  const rb = await K.api('GET', '/api/connect/knowledge/preferences', { token: b.token }); check('spoofed userId did not write to someone else', rb.json.preferences === null);
  await K.api('POST', '/api/connect/knowledge/domain-follow', { token: a.token, body: { domain: 'EDUCATION' } });
  await K.api('POST', '/api/connect/knowledge/mute-topic', { token: a.token, body: { topicSlug: 'cricket' } });
  r = await K.api('GET', '/api/connect/knowledge/preferences', { token: a.token }); check('follow and mute listed', r.json.domain_follows.join() === 'EDUCATION' && r.json.muted_topics.join() === 'cricket', r.text.slice(0, 300));
  await K.api('POST', '/api/connect/knowledge/mute-topic', { token: a.token, body: { topicSlug: 'cricket' } });
  r = await K.api('GET', '/api/connect/knowledge/preferences', { token: a.token }); check('toggle removes the mute', r.json.muted_topics.length === 0);
  check('other member sees none of it', (await K.api('GET', '/api/connect/knowledge/preferences', { token: b.token })).json.domain_follows.length === 0);
  r = await K.api('GET', '/api/connect/post-collections', { token: a.token }); check('collections list (own, empty)', r.status === 200 && Array.isArray(r.json.collections) && r.json.collections.length === 0, r.text.slice(0, 200));
});
