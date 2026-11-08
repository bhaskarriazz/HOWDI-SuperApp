'use strict';
const L = require('./lib.cjs');

(async () => {
  const started = await L.start();
  L.check('server starts on fresh database', started, L.serverLog().slice(-600));
  if (!started) return L.finish('k5b suspended viewer and cache control');
  L.reserveIds(20000);

  const privateOwner = await L.member('K5B27 Private Owner', {
    username: 'k5b27_private_owner', privateProfile: true,
  });
  const activeFollower = await L.member('K5B27 Active Follower', {
    username: 'k5b27_active_follower',
  });
  await L.follow(activeFollower, privateOwner);
  const suspendedFollower = await L.member('K5B27 Suspended Follower', {
    username: 'k5b27_suspended_follower', accountStatus: 'SUSPENDED',
  });
  await L.follow(suspendedFollower, privateOwner);
  const inactiveFollower = await L.member('K5B27 Inactive Follower', {
    username: 'k5b27_inactive_follower', isActive: false,
  });
  await L.follow(inactiveFollower, privateOwner);

  const revokedSuspendedSession = (await L.pool.query(
    `SELECT is_active, revoked_reason FROM user_sessions WHERE session_token=$1 LIMIT 1`,
    [suspendedFollower.token],
  )).rows[0];
  L.check('suspending an account revokes its existing session',
    revokedSuspendedSession?.is_active === false && revokedSuspendedSession?.revoked_reason === 'ACCOUNT_SUSPENDED',
    revokedSuspendedSession);

  let r = await L.searchPeople('k5b27_private_owner', { token: activeFollower.token });
  L.check('active accepted follower can find private profile', r.status === 200 &&
    (r.json?.results || []).some((item) => item.public_username === 'k5b27_private_owner'));
  r = await L.searchPeople('k5b27_private_owner', { token: suspendedFollower.token });
  L.check('suspended accepted follower cannot find private profile', r.status === 200 &&
    !(r.json?.results || []).some((item) => item.public_username === 'k5b27_private_owner'));
  const nonexistent = await L.searchPeople('k5b27_no_such_profile', { token: suspendedFollower.token });
  L.check('suspended viewer cannot distinguish private profile from a missing profile',
    r.status === 200 && nonexistent.status === 200 &&
    JSON.stringify(r.json?.results || []) === JSON.stringify(nonexistent.json?.results || []));
  r = await L.searchPeople('k5b27_private_owner', { token: inactiveFollower.token });
  L.check('inactive accepted follower cannot find private profile', r.status === 200 &&
    !(r.json?.results || []).some((item) => item.public_username === 'k5b27_private_owner'));

  for (const type of ['people', 'creators', 'posts', 'articles', 'vibes', 'groups', 'channels', 'products', 'workers', 'teachers']) {
    const response = await L.searchWithHeaders(type, 'k5b27', { token: activeFollower.token });
    L.check(`${type} search response is no-store`, response.status === 200 && response.cacheControl === 'no-store',
      { status: response.status, cacheControl: response.cacheControl });
  }
  const invalid = await L.searchWithHeaders('people', 'x', { token: activeFollower.token });
  L.check('invalid search response is also no-store', invalid.status === 400 && invalid.cacheControl === 'no-store',
    { status: invalid.status, cacheControl: invalid.cacheControl });

  await L.finish('k5b suspended viewer and cache control');
})().catch(async (error) => {
  console.error('K5B suspended viewer/cache runtime error:', error);
  console.error('Backend log:', L.serverLog().slice(-3000));
  L.check('suspended viewer/cache HTTP checks completed without transport/server error', false, error?.message || String(error));
  await L.finish('k5b suspended viewer and cache control');
});
