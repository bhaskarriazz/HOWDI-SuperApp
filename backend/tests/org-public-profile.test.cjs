'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setPublicProfile } = require('../org/org-domains.cjs');

function profileDb(initial) {
  let profile = initial ? { ...initial } : null;
  const auditEvents = [];
  const q = {
    async query(sql, params = []) {
      if (/SELECT t\.kind, k\.regulated/.test(sql)) return { rows: [{ kind: 'store', regulated: false }] };
      if (/INSERT INTO howdi_org\.howdi_org_public_profiles/.test(sql)) {
        const [tenantId, headline, about, category, city, showBranches, published,
          updateHeadline, updateAbout, updateCategory, updateCity, updateShowBranches, updatePublished] = params;
        if (!profile) profile = { tenant_id: tenantId, headline, about, category_label: category, city, show_branches: showBranches, published };
        else {
          if (updateHeadline) profile.headline = headline;
          if (updateAbout) profile.about = about;
          if (updateCategory) profile.category_label = category;
          if (updateCity) profile.city = city;
          if (updateShowBranches) profile.show_branches = showBranches;
          if (updatePublished) profile.published = published;
        }
        return { rows: [{ published: profile.published }] };
      }
      if (/SELECT headline, about, category_label, city, show_branches, published, updated_at/.test(sql)) {
        return { rows: profile ? [{ ...profile, updated_at: '2026-10-25T00:00:00.000Z' }] : [] };
      }
      if (/pg_advisory_xact_lock/.test(sql)) return { rows: [] };
      if (/SELECT seq, hash FROM howdi_org\.howdi_org_audit_events/.test(sql)) return { rows: [] };
      if (/INSERT INTO howdi_org\.howdi_org_audit_events/.test(sql)) {
        auditEvents.push({ action: params[5], detail: JSON.parse(params[8]) });
        return { rows: [] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  return { db: { asTenant: (_ctx, fn) => fn(q) }, auditEvents, read: () => profile };
}

const ctx = { tenantId: '12', code: 'ORG-ABC234', userId: '42', can: (cap) => cap === 'structure.manage' || cap === 'structure.view' };

test('profile clear_fields explicitly clears text while omitted values and booleans stay unchanged', async () => {
  const fixture = profileDb({ tenant_id: '12', headline: 'Headline', about: 'About', category_label: 'Shop', city: 'Warangal', show_branches: true, published: true });
  const result = await setPublicProfile(fixture.db, ctx, { clear_fields: ['headline', 'city'] });

  assert.equal(result.headline, null);
  assert.equal(result.about, 'About');
  assert.equal(result.category_label, 'Shop');
  assert.equal(result.city, null);
  assert.equal(result.show_branches, true);
  assert.equal(result.published, true);
  assert.deepEqual(fixture.auditEvents.at(-1), { action: 'profile.updated', detail: { published: true } });
});

test('legacy omitted, null and empty text values keep their prior no-op semantics', async () => {
  const fixture = profileDb({ tenant_id: '12', headline: 'Keep headline', about: 'Keep about', category_label: 'Keep category', city: 'Keep city', show_branches: true, published: true });
  const result = await setPublicProfile(fixture.db, ctx, { headline: null, about: '', category_label: null });

  assert.equal(result.headline, 'Keep headline');
  assert.equal(result.about, 'Keep about');
  assert.equal(result.category_label, 'Keep category');
  assert.equal(result.city, 'Keep city');
  // Legacy POST semantics for omitted boolean fields remain false.
  assert.equal(result.show_branches, false);
  assert.equal(result.published, false);
});

test('profile clearing rejects unknown, duplicate and ambiguous field names', async () => {
  const fixture = profileDb();
  for (const input of [
    { clear_fields: 'headline' },
    { clear_fields: ['tenant_id'] },
    { clear_fields: ['headline', 'headline'] },
    { clear_fields: ['headline'], headline: 'replacement' },
    { clear_fields: ['headline'], published: 'false' },
  ]) {
    await assert.rejects(setPublicProfile(fixture.db, ctx, input), (error) => error.http === 400 && error.code === 'INVALID_INPUT');
  }
});
