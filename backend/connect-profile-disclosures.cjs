'use strict';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeDisclosurePatch(body = {}) {
  const allowed = new Set(['email_public', 'phone_public', 'birthday', 'birthday_visibility']);
  // K5E stamps these two trusted actor-context fields after parsing and before
  // route dispatch. They are not business inputs and are never used as actor
  // authority here; all other unknown properties remain invalid.
  const trustedActorContext = new Set(['userId', 'user_id']);
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !allowed.has(key) && !trustedActorContext.has(key))) {
    return { ok: false, status: 400, code: 'INVALID_DISCLOSURE_FIELDS' };
  }
  if (typeof body.email_public !== 'boolean' || typeof body.phone_public !== 'boolean') {
    return { ok: false, status: 400, code: 'DISCLOSURE_CHOICE_REQUIRED' };
  }
  const birthday = body.birthday == null || body.birthday === '' ? null : String(body.birthday);
  if (birthday) {
    const parsed = new Date(`${birthday}T00:00:00Z`);
    if (!DATE_RE.test(birthday) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== birthday || parsed.getTime() > Date.now()) {
      return { ok: false, status: 400, code: 'INVALID_BIRTHDAY' };
    }
  }
  const birthdayVisibility = String(body.birthday_visibility || 'PRIVATE').toUpperCase();
  if (!['PRIVATE', 'MONTH_DAY'].includes(birthdayVisibility) || (birthdayVisibility === 'MONTH_DAY' && !birthday)) {
    return { ok: false, status: 400, code: 'INVALID_BIRTHDAY_VISIBILITY' };
  }
  return { ok: true, emailPublic: body.email_public, phonePublic: body.phone_public, birthday, birthdayVisibility };
}

module.exports = { normalizeDisclosurePatch };
