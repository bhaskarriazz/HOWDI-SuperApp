import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from './extModel.mjs';

test('display name: 2–60 plain characters', () => {
  assert.equal(m.validateDisplayName('A').ok, false);
  assert.equal(m.validateDisplayName('  Asha  ').value, 'Asha');
  assert.equal(m.validateDisplayName('a'.repeat(61)).ok, false);
  assert.equal(m.validateDisplayName('<b>x</b>').ok, false);
});

test('portfolio link: optional, https only, no spaces', () => {
  assert.equal(m.validatePortfolioUrl('').ok, true);
  assert.equal(m.validatePortfolioUrl('http://example.com').ok, false);
  assert.equal(m.validatePortfolioUrl('javascript:alert(1)').ok, false);
  assert.equal(m.validatePortfolioUrl('https://example.com/my work').ok, false);
  assert.equal(m.validatePortfolioUrl('https://example.com/p').value, 'https://example.com/p');
});

test('build request: field rules, budget band and a deadline not in the past', () => {
  const good = { name: 'Clinic site', description: 'A booking site for a small clinic with three pages.', budget: m.BUDGET_BANDS[1], deadline: '2030-01-10' };
  assert.equal(m.validateBuildRequest(good, '2026-11-03').ok, true);
  const r = m.validateBuildRequest({ ...good, budget: 'Free', deadline: '2026-01-01', description: 'short' }, '2026-11-03');
  assert.deepEqual(Object.keys(r.errors).sort(), ['budget', 'deadline', 'description']);
  assert.equal(m.validateBuildRequest({ ...good, deadline: '' }, '2026-11-03').value.deadline, null);
});

test('bids: lowest total first, ties by delivery time, lowest flagged', () => {
  const ranked = m.rankBids(m.SAMPLE_BIDS);
  assert.deepEqual(ranked.map((b) => b.id), ['bid-c', 'bid-a', 'bid-b']);
  assert.equal(ranked[0].lowest, true);
  assert.equal(ranked[1].lowest, false);
  const tie = m.rankBids([{ id: 'x', totalPaise: 1, days: 9 }, { id: 'y', totalPaise: 1, days: 3 }]);
  assert.deepEqual(tie.map((b) => b.id), ['y', 'x']);
});

test('milestones: progress and next step', () => {
  const p = m.milestoneProgress(m.SAMPLE_MILESTONES);
  assert.deepEqual([p.total, p.done, p.percent], [4, 1, 25]);
  assert.equal(p.next.id, 'm2');
  assert.equal(m.milestoneProgress([]).percent, 0);
  assert.equal(m.milestoneProgress([{ status: 'done' }]).next, null);
});

test('every sample is labelled synthetic', () => {
  for (const b of m.SAMPLE_BIDS) assert.equal(b.synthetic, true);
  for (const x of m.SAMPLE_MILESTONES) assert.equal(x.synthetic, true);
});
