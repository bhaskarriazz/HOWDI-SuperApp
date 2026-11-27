'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../school/school-people.cjs');
const C = require('../school/school-core.cjs');

const code = C.newCode(C.PREFIX.importJob);
const ctx = { tenantId: '11', userId: '17', can: (capability) => capability === 'roster.import' };
const phone = '9876500101';
const hash = C.contactHash(phone).toString('hex');
const hint = '•••••01';
const student = { admission_no: 'TEST-1', full_name: 'Fictional Student', class: 'Class 8',
  section: 'A', guardian_name: 'Fictional Guardian', guardian_relation: 'guardian' };

function fixture(kind, stored = []) {
  const rows = stored.map((row) => ({ ...row }));
  const audits = [];
  const job = { id: '91', public_code: code, status: 'validated', kind, counts: {} };
  const db = { asTenant: async (caller, fn) => {
    assert.equal(caller, ctx);
    return fn({
      async query(sql, params) {
        if (sql.includes('SELECT pg_advisory_xact_lock') || sql.includes('SELECT seq, hash FROM')) return { rows: [] };
        if (sql.includes('INSERT INTO howdi_org.howdi_org_audit_events')) {
          audits.push(params);
          return { rows: [] };
        }
        if (sql.includes('INSERT INTO howdi_org.howdi_school_import_jobs')) return { rows: [job] };
        if (sql.includes('SELECT id, public_code, kind, status, counts')) return { rows: [job] };
        if (sql.includes('INSERT INTO howdi_org.howdi_school_import_rows')) {
          rows.push({ row_no: params[2], data: JSON.parse(params[3]), errors: JSON.parse(params[4]), action: params[5] });
          return { rows: [] };
        }
        if (sql.includes('SELECT row_no, data, errors, action')) return { rows };
        if (sql.includes('SELECT data, errors FROM')) return { rows: rows.filter((row) => row.row_no === params[2]) };
        if (sql.includes('UPDATE howdi_org.howdi_school_import_rows SET')) {
          Object.assign(rows.find((row) => row.row_no === params[2]), {
            data: JSON.parse(params[3]), errors: JSON.parse(params[4]), action: params[5],
          });
          return { rows: [] };
        }
        if (sql.includes('JOIN howdi_org.howdi_school_years')) return { rows: [{ id: '8', label: 'Class 8', name: 'A' }] };
        if (sql.includes('count(*)::int AS total')) return { rows: [{}] };
        if (sql.includes('UPDATE howdi_org.howdi_school_import_jobs SET')) return { rows: [] };
        assert.fail('Unexpected query in import fixture');
      },
    });
  } };
  return { db, rows, audits };
}

test('student and staff imports hash valid contacts even when another field is invalid', async () => {
  for (const [kind, key, row] of [
    ['student', 'guardian_contact', { ...student, section: 'Z', guardian_contact: phone }],
    ['staff', 'contact', { full_name: 'Fictional Staff', role: 'bad', contact: phone }],
  ]) {
    const { db, rows } = fixture(kind);
    const result = await P.createImport(db, ctx, { kind, rows: [row] });
    assert.equal(result.counts.needs_fix, 1);
    assert.equal(rows[0].action, 'pending');
    assert.equal(rows[0].data[key], undefined);
    assert.equal(rows[0].data[`${key}_hash`], hash);
    assert.equal(rows[0].data[`${key}_hint`], hint);
  }
});

test('import GET hides both legacy clear contacts and stored binding hashes', async () => {
  const { db, rows } = fixture('student', [
    { row_no: 1, action: 'pending', errors: [], data: { ...student, guardian_contact: phone } },
    { row_no: 2, action: 'ok', errors: [], data: { ...student, guardian_contact_hash: hash, guardian_contact_hint: hint } },
  ]);
  const result = await P.getImport(db, ctx, code);
  assert.equal(result.rows[0].data.guardian_contact, undefined);
  assert.equal(result.rows[1].data.guardian_contact_hash, undefined);
  assert.equal(result.rows[1].data.guardian_contact_hint, hint);
  assert.equal(rows[0].data.guardian_contact, phone, 'read does not mutate staged data');
});

test('partial correction retains only the earlier server-side contact binding and appends a safe audit event', async () => {
  const { db, rows, audits } = fixture('student', [
    { row_no: 1, action: 'pending', errors: [{ field: 'section' }], data: { ...student, section: 'Z', guardian_contact: phone } },
  ]);
  const result = await P.updateImportRow(db, ctx, code, 1, {
    data: { section: 'A', guardian_contact_hash: 'a'.repeat(64), guardian_contact_hint: 'forged' },
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.action, 'ok');
  assert.equal(result.data.guardian_contact_hint, hint);
  assert.equal(result.data.guardian_contact_hash, undefined);
  assert.equal(rows[0].data.guardian_contact, undefined);
  assert.equal(rows[0].data.guardian_contact_hash, hash);
  assert.equal(audits.length, 1);
  const event = JSON.stringify(audits[0]);
  assert.match(event, /school\.import_row_updated/);
  assert.ok(!event.includes(phone) && !event.includes(hash) && !event.includes(student.full_name));
});

test('explicit invalid contact cannot reuse the old binding or be marked ready', async () => {
  const { db, rows } = fixture('staff', [
    { row_no: 1, action: 'ok', errors: [], data: { full_name: 'Fictional Staff', role: 'teacher', contact_hash: hash } },
  ]);
  const pending = await P.updateImportRow(db, ctx, code, 1, { data: { contact: 'invalid' } });
  assert.equal(pending.action, 'pending');
  assert.equal(pending.errors[0].field, 'contact');
  assert.equal(rows[0].data.contact_hash, undefined);
  await assert.rejects(P.updateImportRow(db, ctx, code, 1, { action: 'ok' }), { code: 'ROW_NEEDS_FIX' });
  assert.equal(rows[0].action, 'pending');
});

test('skipping a legacy staff row removes its clear contact from the update and keeps validation errors', async () => {
  const errors = [{ field: 'role' }];
  const { db, rows } = fixture('staff', [
    { row_no: 1, action: 'pending', errors, data: { full_name: 'Fictional Staff', contact: phone } },
  ]);
  const result = await P.updateImportRow(db, ctx, code, 1, { action: 'skip' });
  assert.equal(result.action, 'skip');
  assert.deepEqual(result.errors, errors);
  assert.deepEqual(result.data, { full_name: 'Fictional Staff', contact_hint: hint });
  assert.equal(rows[0].data.contact, undefined);
  assert.equal(rows[0].data.contact_hash, hash);
});

test('without roster.import the row cannot be read or updated', async () => {
  const db = { asTenant: async () => assert.fail('No tenant query is authorized') };
  const caller = { ...ctx, can: () => false };
  await assert.rejects(P.getImport(db, caller, code), { code: 'NOT_ALLOWED' });
  await assert.rejects(P.updateImportRow(db, caller, code, 1, { action: 'skip' }), { code: 'NOT_ALLOWED' });
});
