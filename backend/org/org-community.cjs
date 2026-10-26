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
const EC = /^EVT-[A-Z2-7]{6}$/;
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
// Volunteer coordination: community.manage holders run every opportunity; an organiser of the linked event runs that event's opportunities.
const coordinates = async (q, ctx, o) => ctx.can('community.manage') || Boolean(o.event_id && (await q.query(`SELECT 1 FROM ${T}event_organisers WHERE event_id = $1 AND user_id = $2 AND active`, [o.event_id, String(ctx.userId)])).rows[0]);
const mustCoordinate = async (q, ctx, o) => { if (!(await coordinates(q, ctx, o))) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.'); };
async function opp(q, ctx, c, lock) { const o = (await q.query(`SELECT * FROM ${T}volunteer_opportunities WHERE tenant_id = $1 AND public_code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, code(c, VC, 'opportunity')])).rows[0]; if (!o) throw new OrgError(404, 'NOT_FOUND', 'No opportunity with that code.'); return o; }
async function createOpportunity(db, ctx, input) {
  need(ctx, 'community.manage', 'community.post'); const title = text(input.title, 'the title', 3, 120), details = input.details ? text(input.details, 'the details', 1, 1000) : '';
  const starts = when(input.starts_at, 'the start'), ends = when(input.ends_at, 'the end'); if (Date.parse(ends) <= Date.parse(starts)) throw new OrgError(400, 'INVALID_INPUT', 'It must end after it starts.');
  const slots = Number(input.slots); if (!Number.isInteger(slots) || slots < 1 || slots > 1000) throw new OrgError(400, 'INVALID_INPUT', 'Check the number of volunteers needed (1 to 1,000).');
  return db.asTenant(ctx, async (q) => {
    let ev = null;
    if (input.event) { const ec = String(input.event).trim().toUpperCase(); if (!EC.test(ec)) throw new OrgError(400, 'INVALID_INPUT', 'Check the event code.');
      ev = (await q.query(`SELECT id, public_code FROM ${T}events WHERE tenant_id = $1 AND public_code = $2`, [ctx.tenantId, ec])).rows[0]; if (!ev) throw new OrgError(404, 'NOT_FOUND', 'No event with that code.');
      if (!ctx.can('community.manage') && !(await q.query(`SELECT 1 FROM ${T}event_organisers WHERE event_id = $1 AND user_id = $2 AND active`, [ev.id, String(ctx.userId)])).rows[0]) throw new OrgError(403, 'NOT_ALLOWED', 'Only this event\'s organisers can ask for volunteers.'); }
    else if (!ctx.can('community.manage')) throw new OrgError(403, 'NOT_ALLOWED', 'Your role cannot do this.');
    for (let k = 0; k < 5; k++) { const c = newCode('VOL'); try { await q.query(`INSERT INTO ${T}volunteer_opportunities (tenant_id, public_code, title, details, starts_at, ends_at, slots, created_by_user_id, event_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [ctx.tenantId, c, title, details, starts, ends, slots, String(ctx.userId), ev ? ev.id : null]);
      await audit(q, ctx, 'volunteer.created', 'opportunity', c); return { code: c, title, status: 'open', slots, event: ev ? ev.public_code : null }; } catch (e) { if (e.code !== '23505') throw e; } }
    throw new OrgError(500, 'CODE_FAILED', 'Try again.');
  });
}
async function listOpportunities(db, ctx) {
  need(ctx, 'community.post', 'community.manage');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT o.public_code AS code, o.title, o.details, o.starts_at, o.ends_at, o.slots, o.status, (SELECT e.public_code FROM ${T}events e WHERE e.id = o.event_id) AS event,
      (SELECT count(*)::int FROM ${T}volunteer_signups s WHERE s.opportunity_id = o.id AND s.status IN ('signed_up','attended')) AS signed_up,
      (SELECT s.status FROM ${T}volunteer_signups s WHERE s.opportunity_id = o.id AND s.user_id = $2) AS my_status
    FROM ${T}volunteer_opportunities o WHERE o.tenant_id = $1 ORDER BY o.starts_at DESC LIMIT 100`, [ctx.tenantId, String(ctx.userId)])).rows);
}
async function setOppStatus(db, ctx, input) {
  need(ctx, 'community.manage', 'community.post'); const to = String(input.to || ''); if (!['closed', 'cancelled', 'open'].includes(to)) throw new OrgError(400, 'INVALID_INPUT', 'Choose open, closed or cancelled.');
  let notes = [];
  const res = await db.asTenant(ctx, async (q) => { const o = await opp(q, ctx, input.code, true); await mustCoordinate(q, ctx, o); if (o.status === 'cancelled') throw new OrgError(409, 'BAD_TRANSITION', 'A cancelled opportunity cannot change.'); if (o.status === to) throw new OrgError(409, 'BAD_TRANSITION', `Already ${to}.`);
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
  need(ctx, 'community.manage', 'community.post');
  return db.asTenant(ctx, async (q) => { const o = await opp(q, ctx, input.code); await mustCoordinate(q, ctx, o); return { code: o.public_code, title: o.title, slots: o.slots,
    people: (await q.query(`SELECT user_id AS volunteer_user_id, status FROM ${T}volunteer_signups WHERE opportunity_id = $1 ORDER BY id LIMIT 1000`, [o.id])).rows }; });
}
async function markAttendance(db, ctx, input) {
  need(ctx, 'community.manage', 'community.post'); const to = input.attended === false ? 'no_show' : 'attended';
  return db.asTenant(ctx, async (q) => {
    const o = await opp(q, ctx, input.code, true); await mustCoordinate(q, ctx, o); if (new Date(o.starts_at) > new Date()) throw new OrgError(409, 'TOO_EARLY', 'Attendance can be marked once the opportunity has started.');
    const r = await q.query(`UPDATE ${T}volunteer_signups SET status=$3, marked_by_user_id=$4, updated_at=now() WHERE opportunity_id=$1 AND user_id=$2 AND status IN ('signed_up','attended','no_show')`, [o.id, String(input.userId || ''), to, String(ctx.userId)]);
    if (!r.rowCount) throw new OrgError(404, 'NOT_FOUND', 'That person is not signed up.'); await audit(q, ctx, 'volunteer.' + to, 'opportunity', o.public_code, { subject_user_id: String(input.userId) }); return { code: o.public_code, status: to };
  });
}

// ---------------------------------------------------------------- discussions: comments on visible posts, reports, moderation
const CC = /^CMT-[A-Z2-7]{6}$/;
async function comment(db, ctx, input) {
  need(ctx, 'community.post'); const body = text(input.body, 'the comment', 1, 500);
  let notes = [];
  const res = await db.asTenant(ctx, async (q) => {
    const p = await post(q, ctx, input.code, true); if (p.status !== 'visible') throw new OrgError(404, 'NOT_FOUND', 'No visible post with that code.');
    if ((await q.query(`SELECT count(*)::int n FROM ${T}community_comments WHERE tenant_id = $1 AND author_user_id = $2 AND created_at > now() - interval '1 hour'`, [ctx.tenantId, String(ctx.userId)])).rows[0].n >= 30) throw new OrgError(429, 'LIMIT', 'You have commented a lot in the last hour. Try again later.');
    for (let k = 0; k < 5; k++) {
      const c = newCode('CMT');
      try {
        await q.query(`INSERT INTO ${T}community_comments (tenant_id, post_id, public_code, author_user_id, body) VALUES ($1,$2,$3,$4,$5)`, [ctx.tenantId, p.id, c, String(ctx.userId), body]);
        if (String(p.author_user_id) !== String(ctx.userId)) notes = [{ userId: p.author_user_id, kind: 'ORG_COMMENT', title: 'New comment on your post', body: null, route: '/community' }];
        return { code: c, post: p.public_code, status: 'visible' };
      } catch (e) { if (e.code !== '23505') throw e; }
    }
    throw new OrgError(500, 'CODE_FAILED', 'Try again.');
  });
  await NT.emit(notes); return res;
}
async function listComments(db, ctx, input) {
  need(ctx, 'community.post', 'community.moderate'); const mod = ctx.can('community.moderate');
  return db.asTenant(ctx, async (q) => {
    const p = await post(q, ctx, input.code); if (p.status !== 'visible' && !mod) throw new OrgError(404, 'NOT_FOUND', 'No visible post with that code.');
    return (await q.query(`SELECT c.public_code AS code, c.body, c.status, c.created_at, c.author_user_id, ((SELECT count(*)::int FROM ${T}community_comment_reports r WHERE r.comment_id = c.id AND r.status = 'open')) AS open_reports
      FROM ${T}community_comments c WHERE c.post_id = $1 AND (c.status = 'visible' OR ($2 AND c.status = 'hidden')) ORDER BY c.id LIMIT 300`, [p.id, mod])).rows
      .map(({ open_reports, ...r }) => ({ ...r, mine: String(r.author_user_id) === String(ctx.userId), ...(mod ? { open_reports } : {}) }));
  });
}
const cm = async (q, ctx, c, lock) => { const k = String(c || '').trim().toUpperCase(); if (!CC.test(k)) throw new OrgError(400, 'INVALID_INPUT', 'Check the comment code.');
  const r = (await q.query(`SELECT * FROM ${T}community_comments WHERE tenant_id = $1 AND public_code = $2${lock ? ' FOR UPDATE' : ''}`, [ctx.tenantId, k])).rows[0]; if (!r) throw new OrgError(404, 'NOT_FOUND', 'No comment with that code.'); return r; };
async function removeComment(db, ctx, input) {
  need(ctx, 'community.post');
  return db.asTenant(ctx, async (q) => { const c = await cm(q, ctx, input.comment, true); if (String(c.author_user_id) !== String(ctx.userId)) throw new OrgError(403, 'NOT_ALLOWED', 'You can remove only your own comments.');
    if (c.status === 'removed') throw new OrgError(409, 'BAD_TRANSITION', 'Already removed.'); await q.query(`UPDATE ${T}community_comments SET status='removed' WHERE id=$1`, [c.id]); return { code: c.public_code, status: 'removed' }; });
}
async function reportComment(db, ctx, input) {
  need(ctx, 'community.post'); const reason = text(input.reason, 'the reason', 3, 200);
  return db.asTenant(ctx, async (q) => {
    const c = await cm(q, ctx, input.comment); if (c.status !== 'visible') throw new OrgError(404, 'NOT_FOUND', 'No visible comment with that code.'); if (String(c.author_user_id) === String(ctx.userId)) throw new OrgError(409, 'OWN_POST', 'You cannot report your own comment. Remove it instead.');
    try { await q.query(`INSERT INTO ${T}community_comment_reports (tenant_id, comment_id, reporter_user_id, reason) VALUES ($1,$2,$3,$4)`, [ctx.tenantId, c.id, String(ctx.userId), reason]); } catch (e) { if (e.code === '23505') throw new OrgError(409, 'ALREADY', 'You have already reported this comment.'); throw e; }
    return { code: c.public_code, reported: true };
  });
}
async function commentReports(db, ctx) {
  need(ctx, 'community.moderate');
  return db.asTenant(ctx, async (q) => (await q.query(`SELECT r.id::text AS id, r.reason, r.created_at, c.public_code AS comment, c.body, c.status AS comment_status, p.public_code AS post
    FROM ${T}community_comment_reports r JOIN ${T}community_comments c ON c.id = r.comment_id JOIN ${T}community_posts p ON p.id = c.post_id WHERE r.tenant_id = $1 AND r.status = 'open' ORDER BY r.id LIMIT 100`, [ctx.tenantId])).rows);
}
async function decideComment(db, ctx, input) {
  need(ctx, 'community.moderate'); const d = String(input.decision || ''); if (!['hide', 'remove', 'dismiss'].includes(d)) throw new OrgError(400, 'INVALID_INPUT', 'Choose hide, remove or dismiss.');
  return db.asTenant(ctx, async (q) => {
    const r = (await q.query(`SELECT id, comment_id, reporter_user_id FROM ${T}community_comment_reports WHERE tenant_id = $1 AND id = $2 AND status = 'open' FOR UPDATE`, [ctx.tenantId, String(input.id || '').replace(/\D/g, '') || '0'])).rows[0];
    if (!r) throw new OrgError(404, 'NOT_FOUND', 'No open report with that number.'); if (String(r.reporter_user_id) === String(ctx.userId)) throw new OrgError(403, 'NOT_ALLOWED', 'You cannot decide a report you made.');
    const c = (await q.query(`SELECT public_code, author_user_id FROM ${T}community_comments WHERE id = $1`, [r.comment_id])).rows[0];
    if (d === 'dismiss') await q.query(`UPDATE ${T}community_comment_reports SET status='dismissed', decided_by_user_id=$2, decided_at=now() WHERE id=$1`, [r.id, String(ctx.userId)]);
    else { await q.query(`UPDATE ${T}community_comments SET status=$2, moderated_by_user_id=$3 WHERE id=$1`, [r.comment_id, d === 'hide' ? 'hidden' : 'removed', String(ctx.userId)]);
      await q.query(`UPDATE ${T}community_comment_reports SET status='actioned', decided_by_user_id=$2, decided_at=now() WHERE comment_id=$1 AND status='open'`, [r.comment_id, String(ctx.userId)]); }
    await audit(q, ctx, 'community.comment_' + (d === 'dismiss' ? 'dismissed' : d === 'hide' ? 'hidden' : 'removed'), 'comment', c.public_code, { subject_user_id: String(c.author_user_id) }); return { comment: c.public_code, decision: d };
  });
}
// ---------------------------------------------------------------- the member's own participation history in this organisation (read only, nobody else's activity)
async function history(db, ctx) {
  need(ctx, 'community.post', 'events.view', 'community.moderate'); const me = String(ctx.userId);
  return db.asTenant(ctx, async (q) => {
    const posts = (await q.query(`SELECT public_code AS code, kind, status, created_at FROM ${T}community_posts WHERE tenant_id = $1 AND author_user_id = $2 ORDER BY id DESC LIMIT 50`, [ctx.tenantId, me])).rows;
    const comments = (await q.query(`SELECT c.public_code AS code, c.status, c.created_at, p.public_code AS post FROM ${T}community_comments c JOIN ${T}community_posts p ON p.id = c.post_id WHERE c.tenant_id = $1 AND c.author_user_id = $2 ORDER BY c.id DESC LIMIT 50`, [ctx.tenantId, me])).rows;
    const votes = (await q.query(`SELECT p.public_code AS post, v.option_idx AS option, v.created_at FROM ${T}community_poll_votes v JOIN ${T}community_posts p ON p.id = v.post_id WHERE v.tenant_id = $1 AND v.user_id = $2 ORDER BY v.id DESC LIMIT 50`, [ctx.tenantId, me])).rows;
    const events = (await q.query(`SELECT e.public_code AS code, e.title, e.starts_at, r.status FROM ${T}event_registrations r JOIN ${T}events e ON e.id = r.event_id WHERE r.tenant_id = $1 AND r.user_id = $2 ORDER BY e.starts_at DESC LIMIT 50`, [ctx.tenantId, me])).rows;
    const volunteering = (await q.query(`SELECT o.public_code AS code, o.title, o.starts_at, s.status FROM ${T}volunteer_signups s JOIN ${T}volunteer_opportunities o ON o.id = s.opportunity_id WHERE s.tenant_id = $1 AND s.user_id = $2 ORDER BY o.starts_at DESC LIMIT 50`, [ctx.tenantId, me])).rows;
    return { posts, comments, votes, events, volunteering,
      totals: { posts: posts.length, comments: comments.length, votes: votes.length, events_attended: events.filter((e) => e.status === 'checked_in').length, volunteer_attended: volunteering.filter((v) => v.status === 'attended').length } };
  });
}
const GET = { posts: 'listPosts', reports: 'reports', volunteer: 'listOpportunities', 'volunteer/signups': 'signups', comments: 'listComments', 'comments/reports': 'commentReports', history: 'history' };
const POST = { posts: 'createPost', 'posts/remove': 'removeMine', 'posts/vote': 'vote', 'posts/report': 'report', 'reports/decide': 'decide', 'posts/restore': 'restore',
  volunteer: 'createOpportunity', 'volunteer/status': 'setOppStatus', 'volunteer/signup': 'signUp', 'volunteer/withdraw': 'withdraw', 'volunteer/attendance': 'markAttendance', comments: 'comment', 'comments/remove': 'removeComment', 'comments/report': 'reportComment', 'comments/decide': 'decideComment' };
module.exports = { comment, listComments, removeComment, reportComment, commentReports, decideComment, history, createPost, listPosts, removeMine, vote, report, reports, decide, restore, createOpportunity, listOpportunities, setOppStatus, signUp, withdraw, signups, markAttendance, GET, POST };
