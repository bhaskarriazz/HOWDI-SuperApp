'use strict';
// Organisation OS — tamper-evident audit trail.
//
// Each event stores:
//   content_hash = SHA-256("howdi_org.audit.v1\n" + canonical JSON of the event's content)
//   hash         = SHA-256(prev_hash || content_hash)        (prev_hash of the first event = 32 zero bytes)
// and a per-organisation sequence number (seq = 1, 2, 3, ...). verifyChain() recomputes every content hash and every
// link, and checks the sequence has no gaps, so editing, deleting, re-ordering or inserting rows is detected.
// Rewriting the *entire* chain or dropping its newest events needs privileged database access; that threat is covered
// operationally by exporting chainHead() outside the database (see the Slice 0 evidence package).
const crypto = require('crypto');

const ZERO = Buffer.alloc(32);
const PREFIX = 'howdi_org.audit.v1\n';

function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
}

function contentOf(e) {
  return {
    tenant: String(e.tenant_id),
    seq: String(e.seq),
    actor_kind: e.actor_kind,
    actor_user_id: e.actor_user_id == null ? null : String(e.actor_user_id),
    actor_admin: e.actor_admin == null ? null : String(e.actor_admin),
    action: e.action,
    subject_type: e.subject_type,
    subject_ref: e.subject_ref,
    detail: e.detail || {},
    created_at: new Date(e.created_at).toISOString(),
  };
}

const sha = (...parts) => { const h = crypto.createHash('sha256'); for (const p of parts) h.update(p); return h.digest(); };
const contentHash = (e) => sha(PREFIX + canonical(contentOf(e)));
const linkHash = (prev, content) => sha(prev, content);

// Appends one event inside the caller's transaction (q is an org-db scoped handle). Serialised per organisation.
async function appendAudit(q, ev) {
  const tenantId = String(ev.tenantId);
  await q.query(`SELECT pg_advisory_xact_lock(hashtextextended('howdi_org_audit:' || $1::text, 0))`, [tenantId]);
  const last = (await q.query(
    `SELECT seq, hash FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1 ORDER BY seq DESC LIMIT 1`, [tenantId])).rows[0];
  const row = {
    tenant_id: tenantId,
    seq: last ? (BigInt(last.seq) + 1n).toString() : '1',
    actor_kind: ev.actorKind,
    actor_user_id: ev.actorUserId == null ? null : String(ev.actorUserId),
    actor_admin: ev.actorAdmin == null ? null : String(ev.actorAdmin),
    action: ev.action,
    subject_type: ev.subjectType,
    subject_ref: String(ev.subjectRef),
    detail: ev.detail || {},
    created_at: new Date().toISOString(),
  };
  const prev = last ? last.hash : ZERO;
  const ch = contentHash(row);
  const h = linkHash(prev, ch);
  await q.query(
    `INSERT INTO howdi_org.howdi_org_audit_events
       (tenant_id, seq, actor_kind, actor_user_id, actor_admin, action, subject_type, subject_ref, detail, created_at,
        content_hash, prev_hash, hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13)`,
    [row.tenant_id, row.seq, row.actor_kind, row.actor_user_id, row.actor_admin, row.action, row.subject_type,
      row.subject_ref, JSON.stringify(row.detail), row.created_at, ch, prev, h]);
  return { seq: row.seq, hash: h.toString('hex') };
}

// Recomputes the whole chain for one organisation. Returns { ok, count, head, brokenAt, problem }.
async function verifyChain(q, tenantId) {
  const rows = (await q.query(
    `SELECT tenant_id, seq, actor_kind, actor_user_id, actor_admin, action, subject_type, subject_ref, detail, created_at,
            content_hash, prev_hash, hash
     FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1 ORDER BY seq`, [String(tenantId)])).rows;
  let prev = ZERO;
  let expected = 1n;
  for (const r of rows) {
    const seq = BigInt(r.seq);
    if (seq !== expected) return { ok: false, count: rows.length, brokenAt: String(r.seq), problem: `sequence gap: expected ${expected}` };
    if (!Buffer.from(r.prev_hash).equals(prev)) return { ok: false, count: rows.length, brokenAt: String(r.seq), problem: 'previous-hash link broken' };
    const ch = contentHash(r);
    if (!ch.equals(Buffer.from(r.content_hash))) return { ok: false, count: rows.length, brokenAt: String(r.seq), problem: 'content hash mismatch' };
    const h = linkHash(prev, ch);
    if (!h.equals(Buffer.from(r.hash))) return { ok: false, count: rows.length, brokenAt: String(r.seq), problem: 'event hash mismatch' };
    prev = h;
    expected += 1n;
  }
  return { ok: true, count: rows.length, head: rows.length ? { seq: String(rows[rows.length - 1].seq), hash: prev.toString('hex') } : null };
}

// The newest (seq, hash) for an organisation — export this outside the database to anchor the chain.
async function chainHead(q, tenantId) {
  const r = (await q.query(
    `SELECT seq, hash FROM howdi_org.howdi_org_audit_events WHERE tenant_id = $1 ORDER BY seq DESC LIMIT 1`, [String(tenantId)])).rows[0];
  return r ? { seq: String(r.seq), hash: Buffer.from(r.hash).toString('hex') } : null;
}

module.exports = { appendAudit, verifyChain, chainHead, canonical, contentHash, linkHash, ZERO };
