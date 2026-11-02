'use strict';

// Serialize and atomically commit the existing customer membership state and its
// activity record. This helper does not create payment intents or move money.
async function withMembershipTransaction(pool, userId, work) {
  const uid = Number(userId);
  if (!Number.isSafeInteger(uid) || uid <= 0) throw new TypeError('A valid session user id is required');
  if (typeof work !== 'function') throw new TypeError('A membership transaction callback is required');
  const client = await pool.connect();
  let open = false;
  try {
    await client.query('BEGIN');
    open = true;
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('q011.membership:' || $1::text, 0))`, [uid]);
    const result = await work(client);
    await client.query('COMMIT');
    open = false;
    return result;
  } catch (error) {
    if (open) {
      try { await client.query('ROLLBACK'); } catch (_) { /* preserve the original failure */ }
      open = false;
    }
    throw error;
  } finally {
    client.release();
  }
}

function normalizeAutoRenew(value, fallback) {
  if (value === undefined && typeof fallback === 'boolean') return { ok: true, value: fallback };
  if (typeof value === 'boolean') return { ok: true, value };
  if (typeof value === 'string' && /^(true|false)$/i.test(value.trim())) return { ok: true, value: value.trim().toLowerCase() === 'true' };
  return { ok: false, value: null };
}

module.exports = { withMembershipTransaction, normalizeAutoRenew };
