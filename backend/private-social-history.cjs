'use strict';

const { createCursorBox } = require('./connect-home-k5a.cjs');

const ROUTE = '/api/v8/me/social-activity';
const WINDOW_DAYS = 30;
const CURSOR_TTL_MS = 30 * 60 * 1000;
const KIND = Object.freeze({ 1: 'authored', 2: 'liked', 3: 'saved' });
const CODE_RE = { article: /^ART-[0-9A-F]{12}$/, post: /^PST-[0-9A-F]{12}$/ };
const INTEGER_ID = /^[1-9]\d{0,18}$/;
const SESSION_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

function activityQuery(connectPostVisibleSql) {
  const visiblePost = connectPostVisibleSql('p', '$1::bigint');
  return `
    WITH activity AS (
      SELECT p.id AS post_id,p.created_at AS occurred_at,1 AS activity_kind
      FROM public.howdi_community_posts p
      WHERE p.user_id=$1 AND p.created_at BETWEEN $2 AND $3
      UNION ALL
      SELECT r.post_id,r.created_at,2 FROM public.howdi_community_reactions r
      WHERE r.user_id=$1 AND r.reaction='LIKE' AND r.created_at BETWEEN $2 AND $3
      UNION ALL
      SELECT s.post_id,s.created_at,3 FROM public.howdi_connect_post_saves s
      WHERE s.user_id=$1 AND s.created_at BETWEEN $2 AND $3
    )
    SELECT a.post_id::text,
      pg_catalog.to_char(a.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS occurred_at,
      a.activity_kind,p.post_type,r.public_code
    FROM activity a
    JOIN public.howdi_community_posts p ON p.id=a.post_id
    JOIN public.users u ON u.id=p.user_id
    JOIN public.howdi_connect_profiles cp ON cp.user_id=p.user_id
    JOIN public.howdi_public_refs r ON r.entity_key=p.id::text AND r.entity_type=p.post_type
    WHERE p.post_type IN ('POST','ARTICLE') AND p.parent_post_id IS NULL
      AND p.post_status='PUBLISHED'
      AND COALESCE(p.subscribers_only,FALSE)=FALSE AND COALESCE(p.subscriber_only,FALSE)=FALSE
      AND cp.public_username ~ '^[a-z0-9._]{3,30}$'
      AND pg_catalog.regexp_replace(cp.public_username, '[._]', '', 'g') !~ '^[0-9]+$'
      AND COALESCE(cp.discoverable,TRUE)=TRUE AND u.is_active IS TRUE
      AND UPPER(TRIM(COALESCE(u.account_status,'')))='ACTIVE'
      AND ${visiblePost}
      AND ((p.post_type='POST' AND r.public_code ~ '^PST-[0-9A-F]{12}$')
        OR (p.post_type='ARTICLE' AND r.public_code ~ '^ART-[0-9A-F]{12}$'))
      AND ($4::timestamptz IS NULL OR (a.occurred_at,a.activity_kind,a.post_id)<($4::timestamptz,$5::integer,$6::bigint))
    ORDER BY a.occurred_at DESC,a.activity_kind DESC,a.post_id DESC LIMIT $7
  `;
}

function createPrivateSocialHistory({
  pool, getSessionUserFromRequest, sendJSON, connectPostVisibleSql,
  enabled = () => false, cursorKey, now = Date.now,
}) {
  const sql = typeof connectPostVisibleSql === 'function' ? activityQuery(connectPostVisibleSql) : null;
  const cursor = typeof cursorKey === 'string' && cursorKey.length >= 32
    ? createCursorBox({ key: `private-social-history-v1:${cursorKey}`, now }) : null;
  const fail = (res, status, code, message) => sendJSON(res, status, { status: 'error', code, message });
  const noSession = (res) => fail(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to view your activity.');
  const unavailable = (res) => fail(res, 503, 'SOCIAL_HISTORY_UNAVAILABLE', 'Social activity is temporarily unavailable.');
  async function requestSession(req) {
    const user = await getSessionUserFromRequest(req);
    const account = String(user?.id ?? '');
    const session = String(user?.__sr04SessionId ?? '');
    return INTEGER_ID.test(account) && SESSION_ID.test(session) ? { account, session } : null;
  }

  async function queryPage(params) {
    const db = await pool.connect();
    let releaseWithError;
    try {
      await db.query('BEGIN READ ONLY');
      await db.query("SET LOCAL statement_timeout = '4s'");
      await db.query("SET LOCAL lock_timeout = '1s'");
      await db.query('SET LOCAL search_path = pg_catalog, public, pg_temp');
      const { rows } = await db.query(sql, params);
      await db.query('COMMIT');
      return rows;
    } catch (error) {
      try { await db.query('ROLLBACK'); } catch (rollbackError) { releaseWithError = rollbackError; }
      throw error;
    } finally {
      db.release(releaseWithError);
    }
  }

  async function handle(req, res, url) {
    if (url.pathname !== ROUTE) return false;
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      // The held route does not consult native sessions or storage.
      if (!enabled() || !sql || !cursor) { unavailable(res); return true; }
      const session = await requestSession(req);
      if (!session) { noSession(res); return true; }
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        fail(res, 405, 'METHOD_NOT_ALLOWED', 'Use GET.');
        return true;
      }
      const owner = session.account;
      const params = url.searchParams;
      const limitText = params.get('limit') ?? '15';
      const invalidParams = [...params.keys()].some((key) => key !== 'cursor' && key !== 'limit')
        || params.getAll('cursor').length > 1 || params.getAll('limit').length > 1
        || !/^(?:[1-9]|[12][0-9]|30)$/.test(limitText);
      if (invalidParams) { fail(res, 400, 'INVALID_SOCIAL_HISTORY_PARAMETER', 'Check the activity filters.'); return true; }

      const viewer = cursor.viewerKey([owner, session.session].join(':')).slice(0, 32);
      const token = params.get('cursor');
      const clock = now();
      const page = token === null ? { snapshot: clock } : cursor.open(token);
      if (token !== null && (!page || page.version !== 1 || page.viewer !== viewer
        || !Number.isSafeInteger(page.snapshot) || page.snapshot > clock
        || !Number.isInteger(page.kind) || !Object.hasOwn(KIND, page.kind) || !INTEGER_ID.test(page.post) || !TIMESTAMP.test(page.at)
        || !Number.isFinite(Date.parse(page.at)))) {
        fail(res, 400, 'INVALID_SOCIAL_HISTORY_CURSOR', 'Refresh to load your activity.');
        return true;
      }
      if (clock - page.snapshot > CURSOR_TTL_MS) {
        fail(res, 410, 'SOCIAL_HISTORY_CURSOR_EXPIRED', 'Refresh to load your activity.');
        return true;
      }
      const upper = new Date(page.snapshot).toISOString();
      const cutoff = new Date(page.snapshot - WINDOW_DAYS * 86400000).toISOString();
      const limit = Number(limitText);
      const rows = await queryPage([owner, cutoff, upper, page.at ?? null, page.kind ?? null, page.post ?? null, limit + 1]);
      const items = rows.slice(0, limit).map((row) => {
        const targetType = row.post_type === 'ARTICLE' ? 'article' : 'post';
        if (!Number.isInteger(row.activity_kind) || !Object.hasOwn(KIND, row.activity_kind)
          || !CODE_RE[targetType].test(row.public_code) || !TIMESTAMP.test(row.occurred_at)
          || !['ARTICLE', 'POST'].includes(row.post_type)) throw Error('Invalid activity projection');
        return { action: KIND[row.activity_kind], occurredAt: row.occurred_at, targetType, targetRef: row.public_code };
      });
      let nextCursor = null;
      if (rows.length > limit) {
        const last = rows[limit - 1];
        if (!INTEGER_ID.test(last.post_id)) throw Error('Invalid activity position');
        nextCursor = cursor.seal({ version: 1, viewer, snapshot: page.snapshot, at: last.occurred_at, kind: last.activity_kind, post: last.post_id });
      }
      // Resolve the same request session again before sending account-private data.
      // The consumer still must discard an obsolete response when its account changes.
      const current = await requestSession(req);
      if (current?.account !== owner || current.session !== session.session) { noSession(res); return true; }
      sendJSON(res, 200, { status: 'success', items, nextCursor, historyWindowDays: WINDOW_DAYS });
    } catch {
      unavailable(res);
    }
    return true;
  }
  return { handle };
}

module.exports = { createPrivateSocialHistory };
