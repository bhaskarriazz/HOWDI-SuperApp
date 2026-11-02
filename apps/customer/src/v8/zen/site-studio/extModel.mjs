// Q-012-A4 pure models for the Spark EXT screens (EXT-0019..0044). No backend exists for most of these yet, so the sample data here is
// SYNTHETIC and every screen that uses it says so. Nothing in this file calls a service, stores data or moves money.

export const SYNTHETIC_NOTE = 'Synthetic example data. No backend is connected for this screen yet, so nothing here is real or saved.';
export const PENDING_VISUAL = 'Zen V2 proposal, pending visual review.';

const plain = (s) => String(s == null ? '' : s).normalize('NFC').trim();
const bad = /[<>\u0000-\u001f\u007f]/u;

export function validateDisplayName(value) {
  const v = plain(value);
  if (v.length < 2 || v.length > 60) return { ok: false, message: 'Use 2 to 60 characters for your display name.' };
  if (bad.test(v)) return { ok: false, message: 'Use plain text: no < > or control characters.' };
  return { ok: true, value: v };
}

export function validatePortfolioUrl(value) {
  const v = plain(value);
  if (v === '') return { ok: true, value: '' }; // optional
  if (v.length > 200 || /\s/.test(v)) return { ok: false, message: 'Use a link without spaces, up to 200 characters.' };
  let u; try { u = new URL(v); } catch { return { ok: false, message: 'Enter a full link starting with https://.' }; }
  if (u.protocol !== 'https:' || !u.hostname) return { ok: false, message: 'Only https:// links are accepted.' };
  return { ok: true, value: u.toString() };
}

export const BUDGET_BANDS = Object.freeze(['Under ₹25,000', '₹25,000 – ₹75,000', '₹75,000 – ₹2,00,000', 'Above ₹2,00,000', 'Not sure yet']);

export function validateBuildRequest({ name, description, budget, deadline } = {}, today = new Date().toISOString().slice(0, 10)) {
  const errors = {};
  const n = plain(name); if (n.length < 3 || n.length > 80 || bad.test(n)) errors.name = 'Name the project in 3 to 80 plain characters.';
  const d = plain(description); if (d.length < 20 || d.length > 500 || bad.test(d)) errors.description = 'Describe the project in 20 to 500 plain characters.';
  if (!BUDGET_BANDS.includes(budget)) errors.budget = 'Choose a budget band.';
  if (deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || deadline < today)) errors.deadline = 'Choose a date today or later, or leave it empty.';
  return { ok: Object.keys(errors).length === 0, errors, value: { name: n, description: d, budget, deadline: deadline || null } };
}

// Lowest total first; ties by the shorter delivery time. Each bid says whether it fits the stated budget band.
export function rankBids(bids = []) {
  const sorted = [...bids].sort((a, b) => a.totalPaise - b.totalPaise || a.days - b.days);
  return sorted.map((b, i) => ({ ...b, rank: i + 1, lowest: i === 0 }));
}

export function milestoneProgress(milestones = []) {
  const total = milestones.length;
  const done = milestones.filter((m) => m.status === 'done').length;
  const next = milestones.find((m) => m.status !== 'done') || null;
  return { total, done, percent: total ? Math.round((done / total) * 100) : 0, next };
}

export const SAMPLE_BIDS = Object.freeze([
  { id: 'bid-a', freelancer: 'Studio Aarav', totalPaise: 4800000, days: 21, synthetic: true, note: 'Two revision rounds, handoff pack included.' },
  { id: 'bid-b', freelancer: 'Meera Design Co', totalPaise: 5600000, days: 14, synthetic: true, note: 'Three revision rounds, includes SEO setup.' },
  { id: 'bid-c', freelancer: 'Rahul Web Works', totalPaise: 4200000, days: 35, synthetic: true, note: 'One revision round; training not included.' },
]);

export const SAMPLE_MILESTONES = Object.freeze([
  { id: 'm1', title: 'Brief and content agreed', status: 'done', synthetic: true },
  { id: 'm2', title: 'First design for review', status: 'in_progress', synthetic: true },
  { id: 'm3', title: 'Revisions and approval', status: 'pending', synthetic: true },
  { id: 'm4', title: 'Handoff pack and training', status: 'pending', synthetic: true },
]);
