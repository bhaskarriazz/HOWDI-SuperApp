'use strict';
// Organisation OS — community board and volunteering (migration 0020). A members-only board per organisation: posts and polls (one vote each, closing optional), reports from
// members, and moderation (hide / remove / dismiss) by community.moderate holders, all audited. Volunteer opportunities with limited slots and organiser-marked attendance.
// Students and guardians hold no community capability, so minors never appear here. No public posting, no rewards, no payments.
const { OrgError } = require('./org-db.cjs');
const { appendAudit } = require('./org-audit.cjs');
const { newCode } = require('./org-events.cjs');
const NT = require('./org-notify.cjs');
const T = 'howdi_org.howdi_org_';
const need = (ctx, ...caps) => { if (!caps.some((c) => ctx.can(c))) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
const text = (v, f, min, max) => { const t = typeof v === 'string' ? v.trim() : ''; if (t.length < min || t.length > max) throw new OrgError(400, 'INVALID_INPUT', `Check ${f}.`); return t; };
const when = (v, f) => { const t = Date.parse(String(v || '')); if (!Number.isFinite(t) || !/^\d{4}-\d{2}-\d{2}T/.test(String(v))) throw new OrgError(400, 'INVALID_INPUT', `Check ${f} (a date and time).`); return new Date(t).toISOString(); };
const audit = (q, ctx, action, type, ref, detail) => appendAudit(q, { tenantId: ctx.tenantId, actorKind: 'member', actorUserId: ctx.userId, action, subjectType: type, subjectRef: String(ref), detail: detail || {} });
const PC = /^PST-[A-Z2-7]{6}$/, VC = /^VOL-[A-Z2-7]{6}$/;
const code = (v, re, what) => { const c = String(v || '').trim().toUpperCase(); if (!re.test(c)) throw new OrgError(400, 'INVALID_INPUT', `Check the ${what} code.`); return c; };

async function post(q, ctx, c, lock) { const p = (await q.query(`SELECT * FROM ${T}community_posts WHERE tenant_id = $1 AND public_code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, code(c, PC, 'post')])).rows[0]; if (!p) throw new OrgError(404, 'NOT_FOUND', 'No post with that code.'); return p; }

async function createPost(db, ctx, input) {
  need(ctx, 'community.post'); const kind = input.kind === 'poll' ? 'poll' : 'post'; const body = text(input.body, kind === 'poll' ? 'the question' : 'the post', 1, 1000);
  const opts = kind === 'poll' ? (Array.isArray(input.options) ? input.options : []).map((o) => text(o, 'an option', 1, 80)) : [];
  if (kind === 'poll' && (opts.length < 2 || opts.length > 6 || new Set(opts.map((o) => o.toLowerCase())).size !== opts.length)) throw new OrgError(400, 'INVALID_INPUT', 'A poll needs 2 to 6 different options.');
  const closes = kind === 'poll' && input.closes_at ? when(input.closes_at, 'the closing time') : null; if (closes && Date.parse(closes) <= Date.now()) throw new OrgError(400, 'INVALID_INPUT', 'The poll must close in the future.');
  return db.asTenant(ctx, async (q) => {
    if ((await q.query(`SELECT count(*)::int n FROM ${T}community_posts WHERE tenant_id = $1 AND author_user_id = $2 AND created_at > now() - interval '1 day'`, [ctx.tenantId, String(ctx.userId)])).rows[0].n >= 10) throw new OrgError(429, 'LIMIT', 'You have posted a lot today. Try again tomorrow.');
    for (let k = 0; k < 5; k++) {
      const c = newCode('PST');
      try {
        const r = await q.query(`INSERT INTO ${T}community_posts (tenant_id, public_code, author_user_id, kind, body, closes_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [ctx.tenantId, c, String(ctx.userId), kind, body, closes]);
        for (let i = 0; i < opts.length; i++) await q.query(`INSERT INTO ${T}community_poll_options (tenant_id, post_id, idx, label) VALUES ($1,$2,$3,$4)`, [ctx.tenantId, r.rows[0].id, i + 1, opts[i]]);
        return { code: c, kind, status: 'visible' };
      } catch (e) { if (e.code !== '23505') throw e; }
    }
    throw new OrgError(500, 'CODE_FAILED', 'Try again.');
  });
}
async function listPosts(db, ctx) {
  need(ctx, 'community.post', 'community.moderate'); const mod = ctx.can('community.moderate');
  return db.asTenant(ctx, async (q) => {
    const rows = (await q.query(`SELECT p.id, p.public_code AS code, p.kind, p.body, p.status, p.closes_at, p.created_at, p.author_user_id,
        (SELECT option_idx FROM ${T}community_poll_votes v WHERE v.post_id = p.id AND v.user_id = $2) AS my_vote,
        (SELECT count(*)::int FROM ${T}community_reports r WHERE r.post_id = p.id AND r.status = 'open') AS open_reports
      FROM ${T}community_posts p WHERE p.tenant_id = $1 AND (p.status = 'visible' OR ($3 AND p.status = 'hidden')) ORDER BY p.id DESC LIMIT 100`, [ctx.tenantId, String(ctx.userId), mod])).rows;
    const ids = rows.filter((r) => r.kind === 'poll').map((r) => r.id);
    const opts = ids.length ? (await q.query(`SELECT o.post_id, o.idx, o.label, (SELECT count(*)::int FROM ${T}community_poll_votes v WHERE v.post_id = o.post_id AND v.option_idx = o.idx) AS votes FROM ${T}community_poll_options o WHERE o.post_id = ANY($1::bigint[]) ORDER BY o.post_id, o.idx`, [ids])).rows : [];
    return rows.map(({ id, open_reports, ...r }) => ({ ...r, mine: String(r.author_user_id) === String(ctx.userId), ...(mod ? { open_reports } : {}), closed: Boolean(r.closes_at && new Date(r.closes_at) <= new Date()),
      options: r.kind === 'poll' ? opts.filter((o) => o.post_id === id).map((o) => ({ option: o.idx, label: o.label, votes: o.votes })) : undefined }));
  });
}
async function removeMine(db, ctx, input) {
  need(ctx, 'community.post');
  return db.asTenant(ctx, async (q) => { const p = await post(q, ctx, input.code, true); if (String(p.author_user_id) !== String(ctx.userId)) throw new OrgError(403, 'NOT_ALLOWED', 'You can remove only your own posts.'); if (p.status === 'removed') throw new OrgError(409, 'BAD_TRANSITION', 'Already removed.');
    await q.query(`UPDATE ${T}community_posts SET status = 'removed' WHERE id = $1`, [p.id]); return { code: p.public_code, status: 'removed' }; });
}
async function vote(db, ctx, input) {
  need(ctx, 'community.post'); const opt = Number(input.option);
  return db.asTenant(ctx, async (q) => {
    const p = await post(q, ctx, input.code, true); if (p.kind !== 'poll' || p.status !== 'visible') throw new OrgError(404, 'NOT_FOUND', 'No open poll with that code.');
    if (p.closes_at && new Date(p.closes_at) <= new Date()) throw new OrgError(409, 'CLOSED', 'This poll has closed.');
    if (!(await q.query(`SELECT 1 FROM ${T}community_poll_options WHERE post_id = $1 AND idx = $2`, [p.id, opt])).rows[0]) throw new OrgError(400, 'INVALID_INPUT', 'Choose one of the options.');
    try { await q.query(`INSERT INTO ${T}community_poll_votes (tenant_id, post_id, user_id, option_idx) VALUES ($1,$2,$3,$4)`, [ctx.tenantId, p.id, String(ctx.userId), opt]); } catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY', 'You have already voted. Votes cannot be changed.'); throw e; }
    return { code: p.public_code, voted: opt };
  });
}
async function report(db, ctx, input) {
  need(ctx, 'community.post'); const reason = text(input.reason, 'the reason', 3, 200);
  return db.asTenant(ctx, async (q) => {
    const p = await post(q, ctx, input.code); if (p.status !== 'visible') throw new OrgError(404, 'NOT_FOUND', 'No visible post with that code.'); if (String(p.author_user_id) === String(ctx.userId)) throw new OrgError(409, 'OWN_POST', 'You cannot report your own post. Remove it instead.');
    try { await q.query(`INSERT INTO ${T}community_reports (tenant_id, post_id, reporter_user_id, reason) VALUES ($1,$2,$3,$4)`, [ctx.tenantId, p.id, String(ctx.userId), reason]); } catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY', 'You have already reported this post.'); throw e; }
    return { code: p.public_code, reported: true };
  });
}
async function reports(db, ctx) {
  need(ctx, 'community.moderate');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT r.id::text AS id, r.reason, r.status, r.created_at, p.public_code AS post, p.kind, p.body, p.status AS post_status, p.author_user_id
    FROM ${T}community_reports r JOIN ${T}community_posts p ON p.id = r.post_id WHERE r.tenant_id = $1 AND r.status = 'open' ORDER BY r.id LIMIT 100`, [ctx.tenantId])).rows);
}
async function decide(db, ctx, input) {
  need(ctx, 'community.moderate'); const d = String(input.decision || ''); if (!['hide', 'remove', 'dismiss'].includes(d)) throw new OrgError(400, 'INVALID_INPUT', 'Choose hide, remove or dismiss.');
  const note = input.note ? text(input.note, 'the note', 1, 200) : null;
  return db.asTenant(ctx, async (q) => {
    const r = (await q.query(`SELECT r.id, r.post_id, r.reporter_user_id FROM ${T}community_reports r WHERE r.tenant_id = $1 AND r.id = $2 AND r.status = 'open' FOR UPDATE`, [ctx.tenantId, String(input.id || '').replace(/\D/g, '') || '0'])).rows[0];
    if (!r) throw new OrgError(404, 'NOT_FOUND', 'No open report with that number.'); if (String(r.reporter_user_id) === String(ctx.userId)) throw new OrgError(403, 'NOT_ALLOWED', 'You cannot decide a report you made.');
    const p = (await q.query(`SELECT public_code, author_user_id FROM ${T}community_posts WHERE id = $1`, [r.post_id])).rows[0];
    if (d === 'dismiss') await q.query(`UPDATE ${T}community_reports SET status='dismissed', decided_by_user_id=$2, decided_at=now() WHERE id=$1`, [r.id, String(ctx.userId)]);
    else { await q.query(`UPDATE ${T}community_posts SET status=$2, moderated_by_user_id=$3, moderation_note=$4 WHERE id=$1`, [r.post_id, d === 'hide' ? 'hidden' : 'removed', String(ctx.userId), note]);
      await q.query(`UPDATE ${T}community_reports SET status='actioned', decided_by_user_id=$2, decided_at=now() WHERE post_id=$1 AND status='open'`, [r.post_id, String(ctx.userId)]); }
    await audit(q, ctx, 'community.report_' + (d === 'dismiss' ? 'dismissed' : d === 'hide' ? 'hidden' : 'removed'), 'post', p.public_code, { subject_user_id: String(p.author_user_id) }); return { post: p.public_code, decision: d };
  });
}
async function restore(db, ctx, input) {
  need(ctx, 'community.moderate');
  return db.asTenant(ctx, async (q) => { const p = await post(q, ctx, input.code, true); if (p.status !== 'hidden') throw new OrgError(409, 'BAD_TRANSITION', 'Only a hidden post can be restored.');
    await q.query(`UPDATE ${T}community_posts SET status='visible', moderated_by_user_id=$2, moderation_note=NULL WHERE id=$1`, [p.id, String(ctx.userId)]); await audit(q, ctx, 'community.post_restored', 'post', p.public_code); return { code: p.public_code, status: 'visible' }; });
}

// ---------------------------------------------------------------- volunteering
async function opp(q, ctx, c, lock) { const o = (await q.query(`SELECT * FROM ${T}volunteer_opportunities WHERE tenant_id = $1 AND public_code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, code(c, VC, 'opportunity')])).rows[0]; if (!o) throw new OrgError(404, 'NOT_FOUND', 'No opportunity with that code.'); return o; }
async function createOpportunity(db, ctx, input) {
  need(ctx, 'community.manage'); const title = text(input.title, 'the title', 3, 120), details = input.details ? text(input.details, 'the details', 1, 1000) : '';
  const starts = when(input.starts_at, 'the start'), ends = when(input.ends_at, 'the end'); if (Date.parse(ends) <= Date.parse(starts)) throw new OrgError(400, 'INVALID_INPUT', 'It must end after it starts.');
  const slots = Number(input.slots); if (!Number.isInteger(slots) || slots < 1 || slots > 1000) throw new OrgError(400, 'INVALID_INPUT', 'Check the number of volunteers needed (1 to 1,000).');
  return db.asTenant(ctx, async (q) => {
    for (let k = 0; k < 5; k++) { const c = newCode('VOL'); try { await q.query(`INSERT INTO ${T}volunteer_opportunities (tenant_id, public_code, title, details, starts_at, ends_at, slots, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [ctx.tenantId, c, title, details, starts, ends, slots, String(ctx.userId)]);
      await audit(q, ctx, 'volunteer.created', 'opportunity', c); return { code: c, title, status: 'open', slots }; } catch (e) { if (e.code !== '23505') throw e; } }
    throw new OrgError(500, 'CODE_FAILED', 'Try again.');
  });
}
async function listOpportunities(db, ctx) {
  need(ctx, 'community.post', 'community.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT o.public_code AS code, o.title, o.details, o.starts_at, o.ends_at, o.slots, o.status,
      (SELECT count(*)::int FROM ${T}volunteer_signups s WHERE s.opportunity_id = o.id AND s.status IN ('signed_up','attended')) AS signed_up,
      (SELECT s.status FROM ${T}volunteer_signups s WHERE s.opportunity_id = o.id AND s.user_id = $2) AS my_status
    FROM ${T}volunteer_opportunities o WHERE o.tenant_id = $1 ORDER BY o.starts_at DESC LIMIT 100`, [ctx.tenantId, String(ctx.userId)])).rows);
}
async function setOppStatus(db, ctx, input) {
  need(ctx, 'community.manage'); const to = String(input.to || ''); if (!['closed', 'cancelled', 'open'].includes(to)) throw new OrgError(400, 'INVALID_INPUT', 'Choose open, closed or cancelled.');
  let notes = [];
  const res = await db.asTenant(ctx, async (q) => { const o = await opp(q, ctx, input.code, true); if (o.status === 'cancelled') throw new OrgError(409, 'BAD_TRANSITION', 'A cancelled opportunity cannot change.'); if (o.status === to) throw new OrgError(409, 'BAD_TRANSITION', `Already ${to}.`);
    await q.query(`UPDATE ${T}volunteer_opportunities SET status = $2 WHERE id = $1`, [o.id, to]); await audit(q, ctx, 'volunteer.' + to, 'opportunity', o.public_code);
    if (to === 'cancelled') notes = (await q.query(`SELECT user_id FROM ${T}volunteer_signups WHERE opportunity_id = $1 AND status = 'signed_up'`, [o.id])).rows.map((r) => ({ userId: r.user_id, kind: 'VOLUNTEER_CANCELLED', title: `Volunteering cancelled: ${String(o.title || o.public_code).slice(0, 80)}`, body: null, route: `/volunteer/${o.public_code}` }));
    return { code: o.public_code, status: to }; });
  await NT.emit(notes); return res;
}
async function signUp(db, ctx, input) {
  need(ctx, 'community.post');
  return db.asTenant(ctx, async (q) => {
    const o = await opp(q, ctx, input.code, true); if (o.status !== 'open') throw new OrgError(409, 'NOT_OPEN', 'This opportunity is not taking volunteers.');
    const ex = (await q.query(`SELECT id, status FROM ${T}volunteer_signups WHERE opportunity_id = $1 AND user_id = $2 FOR UPDATE`, [o.id, String(ctx.userId)])).rows[0];
    if (ex && ['signed_up', 'attended'].includes(ex.status)) return { code: o.public_code, status: ex.status };
    if ((await q.query(`SELECT count(*)::int n FROM ${T}volunteer_signups WHERE opportunity_id = $1 AND status IN ('signed_up','attended')`, [o.id])).rows[0].n >= o.slots) throw new OrgError(409, 'FULL', 'All volunteer places are taken.');
    if (ex) await q.query(`UPDATE ${T}volunteer_signups SET status='signed_up', marked_by_user_id=NULL, updated_at=now() WHERE id=$1`, [ex.id]);
    else await q.query(`INSERT INTO ${T}volunteer_signups (tenant_id, opportunity_id, user_id, status) VALUES ($1,$2,$3,'signed_up')`, [ctx.tenantId, o.id, String(ctx.userId)]);
    return { code: o.public_code, status: 'signed_up' };
  });
}
async function withdraw(db, ctx, input) {
  need(ctx, 'community.post');
  return db.asTenant(ctx, async (q) => { const o = await opp(q, ctx, input.code); const r = await q.query(`UPDATE ${T}volunteer_signups SET status='withdrawn', updated_at=now() WHERE opportunity_id=$1 AND user_id=$2 AND status='signed_up'`, [o.id, String(ctx.userId)]);
    if (!r.rowCount) throw new OrgError(404, 'NOT_FOUND', 'You have no sign-up to withdraw.'); return { code: o.public_code, status: 'withdrawn' }; });
}
async function signups(db, ctx, input) {
  need(ctx, 'community.manage');
  return db.asTenant(ctx, async (q) => { const o = await opp(q, ctx, input.code); return { code: o.public_code, title: o.title, slots: o.slots,
    people: (await q.query(`SELECT user_id AS volunteer_user_id, status FROM ${T}volunteer_signups WHERE opportunity_id = $1 ORDER BY id LIMIT 1000`, [o.id])).rows }; });
}
async function markAttendance(db, ctx, input) {
  need(ctx, 'community.manage'); const to = input.attended === false ? 'no_show' : 'attended';
  return db.asTenant(ctx, async (q) => {
    const o = await opp(q, ctx, input.code, true); if (new Date(o.starts_at) > new Date()) throw new OrgError(409, 'TOO_EARLY', 'Attendance can be marked once the opportunity has started.');
    const r = await q.query(`UPDATE ${T}volunteer_signups SET status=$3, marked_by_user_id=$4, updated_at=now() WHERE opportunity_id=$1 AND user_id=$2 AND status IN ('signed_up','attended','no_show')`, [o.id, String(input.userId || ''), to, String(ctx.userId)]);
    if (!r.rowCount) throw new OrgError(404, 'NOT_FOUND', 'That person is not signed up.'); await audit(q, ctx, 'volunteer.' + to, 'opportunity', o.public_code, { subject_user_id: String(input.userId) }); return { code: o.public_code, status: to };
  });
}
const GET = { posts: 'listPosts', reports: 'reports', volunteer: 'listOpportunities', 'volunteer/signups': 'signups' };
const POST = { posts: 'createPost', 'posts/remove': 'removeMine', 'posts/vote': 'vote', 'posts/report': 'report', 'reports/decide': 'decide', 'posts/restore': 'restore',
  volunteer: 'createOpportunity', 'volunteer/status': 'setOppStatus', 'volunteer/signup': 'signUp', 'volunteer/withdraw': 'withdraw', 'volunteer/attendance': 'markAttendance' };
module.exports = { createPost, listPosts, removeMine, vote, report, reports, decide, restore, createOpportunity, listOpportunities, setOppStatus, signUp, withdraw, signups, markAttendance, GET, POST };
