'use strict';
// School OS — shared helpers: public codes, one-time invitation codes, contact hashing, input validation and capability checks.
//
// Nothing here talks to the database. Everything that does goes through the Organisation OS scoped handles (org/org-db.cjs), so
// every school query runs inside a transaction whose row-level-security context the server set after verifying the membership.

const crypto = require('crypto');
const { OrgError } = require('../org/org-db.cjs');

// ---------------------------------------------------------------- codes
// Crockford-style base32 without look-alikes, the same alphabet the organisation core uses for ORG- codes.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32 = (n) => { const b = crypto.randomBytes(n); let s = ''; for (let i = 0; i < n; i += 1) s += B32[b[i] % 32]; return s; };

const PREFIX = { guardianLink: 'GRD', invite: 'INV', importJob: 'IMP', assessment: 'ASM', fee: 'FEE', homework: 'HW', note: 'NT' };
const newCode = (prefix) => `${prefix}-${b32(6)}`;
const codeRe = (prefix) => new RegExp(`^${prefix}-[A-Z2-7]{6}$`);
const isCode = (prefix, v) => typeof v === 'string' && codeRe(prefix).test(v);

// A one-time invitation code: 12 characters in three readable groups (ABCD-EFGH-JKMN). Only its SHA-256 is ever stored, so a
// leaked database row cannot be used to claim anything, and the code itself is shown once — in the app or on the school's printout.
function newInviteCode() { return `${b32(4)}-${b32(4)}-${b32(4)}`; }
const normaliseInviteCode = (v) => String(v || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
function inviteHash(code) {
  const c = normaliseInviteCode(code);
  if (c.length !== 12) throw new OrgError(400, 'INVALID_CODE', 'Check the invitation code and try again.');
  return crypto.createHash('sha256').update(`howdi.school.invite.v1|${c}`).digest();
}

// A guardian's contact number is matched, never stored: only this hash goes into the database.
const PHONE_RE = /^[6-9][0-9]{9}$/;
function normalisePhone(v) {
  const d = String(v == null ? '' : v).replace(/[^0-9]/g, '').replace(/^(?:0|91)(?=[6-9][0-9]{9}$)/, '');
  return PHONE_RE.test(d) ? d : null;
}
function contactHash(phone) {
  const p = normalisePhone(phone);
  if (!p) throw new OrgError(400, 'INVALID_CONTACT', 'Enter a 10-digit mobile number.');
  return crypto.createHash('sha256').update(`howdi.school.contact.v1|${p}`).digest();
}

// A child is never named in the audit trail — not even by admission number. Events about a student carry this opaque, per-school
// reference instead, which the school's own tools can recompute from the record but nobody can read as a person.
const studentRef = (ctx, studentId) => `student:${crypto.createHash('sha256').update(`howdi.school.audit.student|${ctx.tenantId}|${studentId}`).digest('hex').slice(0, 12)}`;

// ---------------------------------------------------------------- capabilities and relationships
function need(ctx, capability) {
  if (!ctx || typeof ctx.can !== 'function' || !ctx.can(capability)) {
    throw new OrgError(403, 'NOT_ALLOWED', 'Your role in this school cannot do this.');
  }
}
const EDUCATION_KINDS = ['school', 'college', 'university', 'coaching_institute', 'training_institute'];

function needSchool(ctx) {
  if (!ctx || !EDUCATION_KINDS.includes(ctx.kind)) {
    throw new OrgError(400, 'NOT_A_SCHOOL', 'This Space is not an educational institution.');
  }
}

// ---------------------------------------------------------------- input validation (every message is written for a person to read)
function text(v, { field, min = 1, max = 200, pattern = null, optional = false } = {}) {
  if (v == null || v === '') {
    if (optional) return null;
    throw new OrgError(400, 'INVALID_INPUT', `Enter ${field}.`);
  }
  const s = String(v).trim().replace(/\s+/g, ' ');
  if (s.length < min || s.length > max) throw new OrgError(400, 'INVALID_INPUT', `${capital(field)} must be ${min}–${max} characters.`);
  if (pattern && !pattern.test(s)) throw new OrgError(400, 'INVALID_INPUT', `${capital(field)} is not in the expected format.`);
  return s;
}
function oneOf(v, allowed, field) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!allowed.includes(s)) throw new OrgError(400, 'INVALID_INPUT', `${capital(field)} must be one of: ${allowed.join(', ')}.`);
  return s;
}
function date(v, { field, optional = false } = {}) {
  if (v == null || v === '') {
    if (optional) return null;
    throw new OrgError(400, 'INVALID_INPUT', `Enter ${field}.`);
  }
  const s = String(v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) {
    throw new OrgError(400, 'INVALID_INPUT', `${capital(field)} must be a date like 2027-04-01.`);
  }
  return s;
}
function wholeNumber(v, { field, min = 0, max = 1e9 } = {}) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new OrgError(400, 'INVALID_INPUT', `${capital(field)} must be a whole number between ${min} and ${max}.`);
  return n;
}
function amount(v, { field = 'the amount' } = {}) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e9 || Math.round(n * 100) / 100 !== n) {
    throw new OrgError(400, 'INVALID_INPUT', `${capital(field)} must be a number with at most two decimals.`);
  }
  return n;
}
const capital = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

// A page of rows, newest first unless the query says otherwise. Cursors are opaque and carry only an id.
const PAGE = 50;
const encodeCursor = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function decodeCursor(s) {
  if (!s) return null;
  try { const o = JSON.parse(Buffer.from(String(s), 'base64url').toString('utf8')); return o && typeof o === 'object' ? o : null; } catch { return null; }
}
function page(rows, key = 'id') {
  const items = rows.slice(0, PAGE);
  return { items, next: rows.length > PAGE ? encodeCursor({ a: String(items[items.length - 1][key]) }) : null };
}
const cursorAfter = (s) => { const c = decodeCursor(s); return c && /^\d{1,19}$/.test(String(c.a || '')) ? String(c.a) : null; };

const rupees = (paise) => Number(paise || 0) / 100;
const toPaise = (rupeeAmount) => Math.round(amount(rupeeAmount) * 100);

module.exports = {
  EDUCATION_KINDS,
  PREFIX, newCode, isCode, codeRe, newInviteCode, normaliseInviteCode, inviteHash, normalisePhone, contactHash,
  studentRef, need, needSchool, text, oneOf, date, wholeNumber, amount, page, cursorAfter, encodeCursor, decodeCursor, PAGE,
  rupees, toPaise, OrgError,
};
