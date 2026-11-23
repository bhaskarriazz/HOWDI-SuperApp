'use strict';

const { randomBytes, randomInt } = require('node:crypto');
const requireFixture = require('./disposable-shop-learn.cjs');

const PRESERVED_WAVE5 = new Set([
  'cw2_q004_wave5_20261115_preview',
  'cw2_q004_wave5_org_20261115_preview',
]);
const CUSTOMER_AUTH_TEST_DATABASE = 'cw2_q004_r48_customer_auth_20261122_preview';

function fixtureTargets(...urls) {
  requireFixture(...urls);
  return urls.map((value) => {
    const url = new URL(value);
    const database = url.pathname.slice(1);
    if (PRESERVED_WAVE5.has(database)) throw new Error('Preserved Wave 5 databases cannot run R4.8 fixtures');
    if (url.search || url.hash) throw new Error('Fixture URLs must use explicit connection fields without URL options');
    if (!url.username) throw new Error('Fixture URLs must name an explicit PostgreSQL role');
    return {
      database,
      host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port || 5432),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
      lock_timeout: 3000,
    };
  });
}

function customerAuthFixtureTarget(url) {
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error('Customer auth tests require an explicit PostgreSQL fixture URL'); }
  const target = {
    database: parsed.pathname.slice(1),
    host: parsed.hostname === 'localhost' ? '127.0.0.1' : parsed.hostname.replace(/^\[|\]$/g, ''),
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    lock_timeout: 3000,
  };
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) ||
      !['127.0.0.1', '::1'].includes(target.host) || parsed.search || parsed.hash ||
      target.database !== CUSTOMER_AUTH_TEST_DATABASE || target.host !== '127.0.0.1' ||
      target.port !== 55433 || target.user !== 'howdi_b0_runtime') {
    throw new Error('Customer auth PostgreSQL tests require the exact approved loopback disposable database and restricted runtime role');
  }
  return target;
}

async function verifyFixtureConnection(queryable, target, { restricted = false } = {}) {
  const { rows: [identity] } = await queryable.query(`
    SELECT current_database() AS database, host(inet_server_addr()) AS host, inet_server_port() AS port,
           session_user AS login_role, current_user AS effective_role,
           NOT (r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
                OR pg_has_role(d.datdba, 'MEMBER')) AS restricted
    FROM pg_catalog.pg_roles r
    JOIN pg_catalog.pg_database d ON d.datname = current_database()
    WHERE r.rolname = current_user
  `);
  if (identity?.database !== target.database || identity.host !== target.host || identity.port !== target.port ||
      identity.login_role !== target.user || identity.effective_role !== target.user) {
    throw new Error('Connected PostgreSQL database or loopback endpoint does not match the disposable fixture');
  }
  if (restricted && identity.restricted !== true) throw new Error('Shop Reviews requires a restricted fixture runtime role');
}

async function withDisposableTransaction(Client, url, run) {
  const [target] = fixtureTargets(url);
  const client = new Client(target);
  try {
    await client.connect();
    await verifyFixtureConnection(client, target);
    await client.query('BEGIN');
    try {
      await run(client);
    } finally {
      await client.query('ROLLBACK');
    }
  } finally {
    await client.end();
  }
}

async function insertFixtureUsers(db, count, prefix) {
  const ids = [];
  for (let i = 0; i < count; i++) {
    const tag = randomBytes(10).toString('hex');
    const { rows: [row] } = await db.query(`
      INSERT INTO users(full_name,email,phone,password_hash)
      VALUES ($1,$2,$3,'not-a-login-fixture') RETURNING id
    `, [`${prefix} ${tag}`, `${prefix}-${tag}@example.test`, `8${randomInt(100000000, 1000000000)}`]);
    ids.push(row.id);
  }
  return ids;
}

module.exports = { fixtureTargets, customerAuthFixtureTarget, verifyFixtureConnection, withDisposableTransaction, insertFixtureUsers };
