'use strict';

const crypto = require('node:crypto');

const MAX_MEMBERS = 200;
const MAX_NAME = 48;
const MAX_QUERY = 80;
const CODE_PREFIX = 'aud_';
const AUDIENCE_NOT_READY = Object.freeze({
  status: 503,
  code: 'STORY_AUDIENCE_SCHEMA_REQUIRED',
  message: 'Saved Story audiences are temporarily unavailable. Your current audience has not been changed.',
});

class AudienceError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function cleanText(value, max) {
  return String(value ?? '').normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeName(value) {
  const name = cleanText(value, Number.MAX_SAFE_INTEGER);
  if (!name || [...name].length > MAX_NAME) throw new AudienceError(400, 'INVALID_AUDIENCE_NAME', 'Add a name up to 48 characters.');
  return name;
}

function normalizeEmoji(value) {
  // Preserve U+200D (ZWJ), which is required for family/occupation emoji sequences.
  const emoji = String(value ?? '').normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u2028\u2029\ufeff]/g, '').trim();
  const singleEmoji = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*|\p{Regional_Indicator}{2})$/u;
  if (emoji && (!singleEmoji.test(emoji) || [...emoji].length > 8)) throw new AudienceError(400, 'INVALID_AUDIENCE_EMOJI', 'Choose one emoji.');
  return emoji;
}

function normalizeMemberHandles(value) {
  if (!Array.isArray(value) || value.length > MAX_MEMBERS) {
    throw new AudienceError(400, 'INVALID_AUDIENCE_MEMBERS', `Choose up to ${MAX_MEMBERS} HOWDI accounts.`);
  }
  const handles = [];
  const seen = new Set();
  for (const raw of value) {
    const handle = String(raw ?? '').trim().replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9._]{3,30}$/.test(handle) || /^\d+$/.test(handle.replace(/[._]/g, ''))) {
      throw new AudienceError(400, 'INVALID_AUDIENCE_MEMBERS', 'One or more selected HOWDI accounts are invalid.');
    }
    if (!seen.has(handle)) { seen.add(handle); handles.push(handle); }
  }
  return handles;
}

function audienceCode() { return CODE_PREFIX + crypto.randomBytes(24).toString('base64url'); }

function createConnectStoryAudiences({ pool, getSessionUserFromRequest, sendJSON, getBody, rateLimit }) {
  if (!pool || typeof getSessionUserFromRequest !== 'function' || typeof sendJSON !== 'function' || typeof getBody !== 'function') {
    throw new TypeError('connect story audiences require pool, session, body and response dependencies');
  }
  let schemaReady = false;

  async function refreshSchemaReadiness() {
    try {
      const q = await pool.query(`SELECT (
        to_regclass('public.howdi_connect_story_audience_lists') IS NOT NULL
        AND to_regclass('public.howdi_connect_story_audience_members') IS NOT NULL
        AND to_regclass('public.howdi_connect_story_audience_snapshots') IS NOT NULL
        AND to_regclass('public.howdi_connect_story_publish_requests') IS NOT NULL
        AND to_regprocedure('public.howdi_connect_story_audience_allows(bigint,bigint)') IS NOT NULL
        AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.howdi_connect_story_audience_lists') AND c.relrowsecurity AND c.relforcerowsecurity)
        AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.howdi_connect_story_audience_members') AND c.relrowsecurity AND c.relforcerowsecurity)
        AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.howdi_connect_story_publish_requests') AND c.relrowsecurity AND c.relforcerowsecurity)
        AND EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('public.howdi_connect_story_audience_snapshots') AND c.relrowsecurity AND NOT c.relforcerowsecurity)
        AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=to_regclass('public.howdi_connect_story_audience_lists') AND p.polname='howdi_connect_story_audience_lists_owner')
        AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=to_regclass('public.howdi_connect_story_audience_members') AND p.polname='howdi_connect_story_audience_members_owner')
        AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=to_regclass('public.howdi_connect_story_publish_requests') AND p.polname='howdi_connect_story_publish_requests_owner')
        AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=to_regclass('public.howdi_connect_story_audience_snapshots') AND p.polname='howdi_connect_story_audience_snapshots_insert_owner' AND p.polcmd='a')
        AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=to_regclass('public.howdi_connect_story_audience_lists') AND a.attname='version' AND NOT a.attisdropped)
        AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=to_regclass('public.howdi_connect_story_publish_requests') AND a.attname='payload_fingerprint' AND NOT a.attisdropped)
        AND EXISTS (SELECT 1 FROM pg_proc f JOIN pg_class s ON s.oid=to_regclass('public.howdi_connect_story_audience_snapshots') JOIN pg_roles owner ON owner.oid=f.proowner
          WHERE f.oid=to_regprocedure('public.howdi_connect_story_audience_allows(bigint,bigint)') AND f.prosecdef AND f.provolatile='s' AND f.prorettype='bool'::regtype
            AND f.proconfig @> ARRAY['search_path=pg_catalog, public'] AND s.relowner=f.proowner AND owner.rolcanlogin IS FALSE AND owner.rolsuper IS FALSE AND owner.rolbypassrls IS FALSE
            AND NOT EXISTS (SELECT 1 FROM aclexplode(COALESCE(f.proacl,acldefault('f',f.proowner))) acl WHERE acl.grantee=0 AND acl.privilege_type='EXECUTE'))
        AND NOT (SELECT r.rolsuper OR r.rolbypassrls FROM pg_roles r WHERE r.rolname=current_user)
        AND has_schema_privilege(current_user,'public','USAGE')
        AND NOT has_schema_privilege(current_user,'public','CREATE')
        AND NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=ANY(ARRAY[
          to_regclass('public.howdi_connect_story_audience_lists'),to_regclass('public.howdi_connect_story_audience_members'),
          to_regclass('public.howdi_connect_story_audience_snapshots'),to_regclass('public.howdi_connect_story_publish_requests')])
          AND (c.relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user) OR pg_has_role(current_user,c.relowner,'MEMBER')))
        AND CASE WHEN to_regclass('public.howdi_connect_story_audience_lists') IS NOT NULL THEN
          has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_lists'),'SELECT')
          AND has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_lists'),'INSERT')
          AND has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_lists'),'UPDATE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_lists'),'DELETE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_lists'),'TRUNCATE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_lists'),'REFERENCES')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_lists'),'TRIGGER') ELSE FALSE END
        AND CASE WHEN to_regclass('public.howdi_connect_story_audience_members') IS NOT NULL THEN
          has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_members'),'SELECT')
          AND has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_members'),'INSERT')
          AND has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_members'),'DELETE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_members'),'UPDATE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_members'),'TRUNCATE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_members'),'REFERENCES')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_members'),'TRIGGER') ELSE FALSE END
        AND CASE WHEN to_regclass('public.howdi_connect_story_audience_snapshots') IS NOT NULL THEN has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_snapshots'),'INSERT') ELSE FALSE END
        AND CASE WHEN to_regclass('public.howdi_connect_story_audience_snapshots') IS NOT NULL THEN
          NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_snapshots'),'SELECT')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_snapshots'),'UPDATE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_snapshots'),'DELETE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_snapshots'),'TRUNCATE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_snapshots'),'REFERENCES')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_audience_snapshots'),'TRIGGER') ELSE FALSE END
        AND CASE WHEN to_regclass('public.howdi_connect_story_publish_requests') IS NOT NULL THEN
          has_table_privilege(current_user,to_regclass('public.howdi_connect_story_publish_requests'),'SELECT')
          AND has_table_privilege(current_user,to_regclass('public.howdi_connect_story_publish_requests'),'INSERT')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_publish_requests'),'UPDATE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_publish_requests'),'DELETE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_publish_requests'),'TRUNCATE')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_publish_requests'),'REFERENCES')
          AND NOT has_table_privilege(current_user,to_regclass('public.howdi_connect_story_publish_requests'),'TRIGGER') ELSE FALSE END
        AND has_function_privilege(current_user,to_regprocedure('public.howdi_connect_story_audience_allows(bigint,bigint)'),'EXECUTE')
      ) AS ready`);
      schemaReady = q.rows?.[0]?.ready === true;
    } catch {
      schemaReady = false;
    }
    return schemaReady;
  }

  async function requireActor(req) {
    let user = null;
    try { user = await getSessionUserFromRequest(req); } catch { user = null; }
    const id = Number(user?.id);
    if (!user || user.is_active === false || String(user.account_status || 'ACTIVE').toUpperCase() !== 'ACTIVE' || !Number.isSafeInteger(id) || id <= 0) {
      throw new AudienceError(401, 'LOGIN_REQUIRED', 'Sign in to manage Story audiences.');
    }
    return id;
  }

  async function withActorTransaction(actorId, work) {
    const client = await pool.connect();
    let begun = false;
    try {
      await client.query('BEGIN');
      begun = true;
      await client.query("SELECT set_config('howdi.connect_actor_user_id',$1,true)", [String(actorId)]);
      const value = await work(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      if (begun) { try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ } }
      throw error;
    } finally {
      client.release?.();
    }
  }

  function limited(res, actorId, operation) {
    if (typeof rateLimit !== 'function') return false;
    const limit = operation === 'contacts' ? 60 : operation === 'write' ? 30 : 120;
    const result = rateLimit(`connect-story-audience:${operation}:user:${actorId}`, limit, 60000);
    if (result?.allowed === false) {
      const retryAfter = Math.max(1, Math.ceil(Number(result.retryAfterMs || 60000) / 1000));
      res.setHeader?.('Retry-After', String(retryAfter));
      sendJSON(res, 429, { status: 'error', code: 'RATE_LIMITED', message: 'Too many Story audience requests. Wait a moment and try again.' });
      return true;
    }
    return false;
  }

  async function resolveSelectedHandles(client, actorId, handles) {
    if (!handles.length) return [];
    const rows = (await client.query(`
      SELECT u.id AS user_id, cp.public_username, u.full_name AS display_name,
             COALESCE(NULLIF(cp.avatar_data,''),NULLIF(ps.profile_image,''),'') AS avatar_url
      FROM unnest($2::text[]) AS requested(handle)
      JOIN howdi_connect_profiles cp ON LOWER(cp.public_username)=requested.handle
      JOIN users u ON u.id=cp.user_id
      LEFT JOIN user_profile_settings ps ON ps.user_id=u.id
      WHERE u.is_active IS TRUE AND UPPER(TRIM(COALESCE(u.account_status,'ACTIVE')))='ACTIVE'
        AND cp.discoverable IS TRUE
        AND EXISTS(SELECT 1 FROM howdi_connect_follows f WHERE f.follower_user_id=$1::bigint AND f.following_user_id=u.id)
        AND NOT EXISTS(SELECT 1 FROM howdi_connect_profile_blocks b WHERE
          (b.blocker_user_id=$1::bigint AND b.blocked_user_id=u.id) OR (b.blocker_user_id=u.id AND b.blocked_user_id=$1::bigint))
        AND u.id<>$1::bigint
      ORDER BY LOWER(cp.public_username)`, [actorId, handles])).rows;
    if (rows.length !== handles.length) throw new AudienceError(422, 'AUDIENCE_MEMBER_NOT_AVAILABLE', 'One or more selected accounts are no longer available. Review your selection.');
    return rows;
  }

  function listDto(row, members) {
    return {
      code: row.audience_code,
      name: row.name,
      emoji: row.emoji || '',
      version: Number(row.version || 1),
      memberCount: Number(row.member_count ?? members?.length ?? 0),
      members: members || [],
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    };
  }

  async function listOwned(client, actorId) {
    const lists = (await client.query(`SELECT l.audience_code,l.name,l.emoji,l.version,l.updated_at,
        COUNT(m.member_user_id)::int AS member_count
      FROM howdi_connect_story_audience_lists l
      LEFT JOIN howdi_connect_story_audience_members m ON m.audience_list_id=l.id
      WHERE l.owner_user_id=$1 AND l.is_active IS TRUE
      GROUP BY l.id ORDER BY l.updated_at DESC,l.id DESC`, [actorId])).rows;
    const memberRows = lists.length ? (await client.query(`SELECT l.audience_code,cp.public_username,u.full_name AS display_name,
        COALESCE(NULLIF(cp.avatar_data,''),NULLIF(ps.profile_image,''),'') AS avatar_url
      FROM howdi_connect_story_audience_lists l
      JOIN howdi_connect_story_audience_members m ON m.audience_list_id=l.id
      JOIN users u ON u.id=m.member_user_id
      JOIN howdi_connect_profiles cp ON cp.user_id=u.id
      LEFT JOIN user_profile_settings ps ON ps.user_id=u.id
      WHERE l.owner_user_id=$1 AND l.is_active IS TRUE
      ORDER BY l.audience_code,LOWER(cp.public_username)`, [actorId])).rows : [];
    const byCode = new Map();
    for (const row of memberRows) {
      const bucket = byCode.get(row.audience_code) || [];
      bucket.push({ public_username: row.public_username, display_name: row.display_name || `@${row.public_username}`, avatar_url: row.avatar_url || null });
      byCode.set(row.audience_code, bucket);
    }
    return lists.map((row) => listDto(row, byCode.get(row.audience_code) || []));
  }

  async function saveList(client, actorId, { code, name, emoji, handles }) {
    const resolved = await resolveSelectedHandles(client, actorId, handles);
    let row;
    if (code) {
      row = (await client.query(`SELECT id,audience_code,name,emoji,version,updated_at
        FROM howdi_connect_story_audience_lists
        WHERE owner_user_id=$1 AND audience_code=$2 AND is_active IS TRUE FOR UPDATE`, [actorId, code])).rows[0];
      if (!row) throw new AudienceError(404, 'AUDIENCE_NOT_FOUND', 'That saved audience is no longer available.');
      if (!handles.length) throw new AudienceError(400, 'EMPTY_STORY_AUDIENCE', 'Choose at least one HOWDI account before saving this audience.');
      row = (await client.query(`UPDATE howdi_connect_story_audience_lists
        SET name=$3,emoji=$4,version=version+1,updated_at=NOW()
        WHERE owner_user_id=$1 AND audience_code=$2 AND is_active IS TRUE
        RETURNING id,audience_code,name,emoji,version,updated_at`, [actorId, code, name, emoji])).rows[0];
      await client.query('DELETE FROM howdi_connect_story_audience_members WHERE audience_list_id=$1', [row.id]);
    } else {
      if (!handles.length) throw new AudienceError(400, 'EMPTY_STORY_AUDIENCE', 'Choose at least one HOWDI account before saving this audience.');
      row = (await client.query(`INSERT INTO howdi_connect_story_audience_lists
        (audience_code,owner_user_id,name,emoji)
        VALUES($1,$2,$3,$4)
        RETURNING id,audience_code,name,emoji,version,updated_at`, [audienceCode(), actorId, name, emoji])).rows[0];
    }
    if (resolved.length) {
      await client.query(`INSERT INTO howdi_connect_story_audience_members(audience_list_id,member_user_id)
        SELECT $1,member_user_id FROM unnest($2::bigint[]) AS selected(member_user_id)`, [row.id, resolved.map((x) => x.user_id)]);
    }
    return listDto({ ...row, member_count: resolved.length }, resolved.map((x) => ({ public_username: x.public_username, display_name: x.display_name || `@${x.public_username}`, avatar_url: x.avatar_url || null })));
  }

  async function handle(req, res, url) {
    const path = String(url?.pathname || '').replace(/\/+$/, '') || '/';
    const method = String(req.method || 'GET').toUpperCase();
    const isCollection = path === '/api/connect/story-audiences';
    const isContacts = path === '/api/connect/story-audiences/contacts';
    const item = path.match(/^\/api\/connect\/story-audiences\/(aud_[A-Za-z0-9_-]{20,80})$/);
    if (!isCollection && !isContacts && !item) return false;
    res.setHeader?.('Cache-Control', 'private, no-store');
    res.setHeader?.('Vary', 'Authorization');
    let actorId;
    try { actorId = await requireActor(req); }
    catch (error) { sendJSON(res, error.status || 401, { status: 'error', code: error.code || 'LOGIN_REQUIRED', message: error.message || 'Sign in to continue.' }); return true; }
    const operation = isContacts ? 'contacts' : (method === 'GET' ? 'read' : 'write');
    if (limited(res, actorId, operation)) return true;
    if (!(await refreshSchemaReadiness())) {
      sendJSON(res, AUDIENCE_NOT_READY.status, { status: 'error', code: AUDIENCE_NOT_READY.code, message: AUDIENCE_NOT_READY.message });
      return true;
    }
    try {
      if (isCollection && method === 'GET') {
        const audiences = await withActorTransaction(actorId, (client) => listOwned(client, actorId));
        sendJSON(res, 200, { status: 'success', audiences }); return true;
      }
      if (isContacts && method === 'GET') {
        const q = cleanText(url.searchParams.get('q'), MAX_QUERY).toLowerCase();
        if (q.length < 2) { sendJSON(res, 200, { status: 'success', contacts: [] }); return true; }
        const selectedCode = String(url.searchParams.get('audience_code') || '');
        const contacts = await withActorTransaction(actorId, async (client) => {
          let listId = null;
          if (selectedCode) {
            const list = (await client.query(`SELECT id FROM howdi_connect_story_audience_lists WHERE owner_user_id=$1 AND audience_code=$2 AND is_active IS TRUE`, [actorId, selectedCode])).rows[0];
            if (!list) throw new AudienceError(404, 'AUDIENCE_NOT_FOUND', 'That saved audience is no longer available.');
            listId = list.id;
          }
          return (await client.query(`SELECT u.full_name AS display_name,cp.public_username,
              COALESCE(NULLIF(cp.avatar_data,''),NULLIF(ps.profile_image,''),'') AS avatar_url,
              ($3::bigint IS NOT NULL AND EXISTS(SELECT 1 FROM howdi_connect_story_audience_members sm WHERE sm.audience_list_id=$3 AND sm.member_user_id=u.id)) AS selected
            FROM howdi_connect_follows f
            JOIN users u ON u.id=f.following_user_id
            JOIN howdi_connect_profiles cp ON cp.user_id=u.id
            LEFT JOIN user_profile_settings ps ON ps.user_id=u.id
            WHERE f.follower_user_id=$1 AND u.is_active IS TRUE AND UPPER(TRIM(COALESCE(u.account_status,'ACTIVE')))='ACTIVE'
              AND cp.discoverable IS TRUE
              AND (LOWER(cp.public_username) LIKE '%'||$2||'%' OR LOWER(u.full_name) LIKE '%'||$2||'%')
              AND NOT EXISTS(SELECT 1 FROM howdi_connect_profile_blocks b WHERE
                (b.blocker_user_id=$1 AND b.blocked_user_id=u.id) OR (b.blocker_user_id=u.id AND b.blocked_user_id=$1))
              AND u.id<>$1
            ORDER BY LOWER(cp.public_username) LIMIT 40`, [actorId, q, listId])).rows;
        });
        sendJSON(res, 200, { status: 'success', contacts: contacts.map((x) => ({ public_username: x.public_username, display_name: x.display_name || `@${x.public_username}`, avatar_url: x.avatar_url || null, selected: x.selected === true })) }); return true;
      }
      if (isCollection && method === 'POST') {
        const body = await getBody(req);
        const audience = await withActorTransaction(actorId, (client) => saveList(client, actorId, {
          code: null, name: normalizeName(body?.name), emoji: normalizeEmoji(body?.emoji),
          handles: normalizeMemberHandles(body?.members),
        }));
        sendJSON(res, 201, { status: 'success', audience }); return true;
      }
      if (item && method === 'PUT') {
        const body = await getBody(req);
        const audience = await withActorTransaction(actorId, (client) => saveList(client, actorId, {
          code: item[1], name: normalizeName(body?.name), emoji: normalizeEmoji(body?.emoji),
          handles: normalizeMemberHandles(body?.members),
        }));
        sendJSON(res, 200, { status: 'success', audience }); return true;
      }
      if (item && method === 'DELETE') {
        await withActorTransaction(actorId, async (client) => {
          const list = (await client.query(`UPDATE howdi_connect_story_audience_lists SET is_active=FALSE,updated_at=NOW()
            WHERE owner_user_id=$1 AND audience_code=$2 AND is_active IS TRUE RETURNING id`, [actorId, item[1]])).rows[0];
          if (!list) throw new AudienceError(404, 'AUDIENCE_NOT_FOUND', 'That saved audience is no longer available.');
          await client.query('DELETE FROM howdi_connect_story_audience_members WHERE audience_list_id=$1', [list.id]);
        });
        sendJSON(res, 200, { status: 'success', archived: true }); return true;
      }
      sendJSON(res, 405, { status: 'error', code: 'METHOD_NOT_ALLOWED', message: 'That Story audience action is not supported.' });
      return true;
    } catch (error) {
      if (error instanceof AudienceError) {
        sendJSON(res, error.status, { status: 'error', code: error.code, message: error.message });
      } else if (error?.code === '23505') {
        sendJSON(res, 409, { status: 'error', code: 'AUDIENCE_NAME_EXISTS', message: 'You already have a saved audience with that name.' });
      } else {
        sendJSON(res, 500, { status: 'error', code: 'STORY_AUDIENCE_FAILED', message: 'The saved audience could not be updated. Try again.' });
      }
      return true;
    }
  }

  async function preparePublish(actorId, code, insertStory, { requestKey, payloadFingerprint, expectedVersion } = {}) {
    if (!(await refreshSchemaReadiness())) return { ok: false, status: AUDIENCE_NOT_READY.status, code: AUDIENCE_NOT_READY.code, message: AUDIENCE_NOT_READY.message };
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(requestKey || '')) || !/^[0-9a-f]{64}$/.test(String(payloadFingerprint || '')) || !Number.isInteger(Number(expectedVersion)) || Number(expectedVersion) < 1) {
      return { ok: false, status: 400, code: 'INVALID_STORY_PUBLISH_KEY', message: 'This private Story needs a valid retry key and current audience version. Review the audience before sharing.' };
    }
    const readExisting = async (client) => (await client.query(`SELECT r.payload_fingerprint,r.audience_name,r.audience_emoji,r.recipient_count,
        s.id,s.content,s.media_data,s.media_type,s.music_track,s.filter_name,s.audience,s.created_at,s.expires_at,s.prompt_id
      FROM howdi_connect_story_publish_requests r JOIN howdi_connect_stories s ON s.id=r.story_id
      WHERE r.owner_user_id=$1 AND r.request_key=$2::uuid`, [actorId, requestKey])).rows[0] || null;
    const replayResult = (row) => {
      if (row.payload_fingerprint !== payloadFingerprint) throw new AudienceError(409, 'STORY_PUBLISH_KEY_REUSED', 'This saved retry key belongs to a different Story edit. Review your audience and try again.');
      if (new Date(row.expires_at).getTime() <= Date.now()) throw new AudienceError(410, 'STORY_PUBLISH_EXPIRED', 'This Story has already expired. Create a new Story to share it again.');
      return { created: { id: row.id, content: row.content, media_data: row.media_data, media_type: row.media_type, music_track: row.music_track, filter_name: row.filter_name, audience: row.audience, created_at: row.created_at, expires_at: row.expires_at, prompt_id: row.prompt_id }, list: { name: row.audience_name, emoji: row.audience_emoji || '' }, recipientCount: Number(row.recipient_count), replayed: true };
    };
    try {
      const story = await withActorTransaction(actorId, async (client) => {
        const prior = await readExisting(client);
        if (prior) return replayResult(prior);
        const list = (await client.query(`SELECT id,audience_code,name,emoji,version
          FROM howdi_connect_story_audience_lists WHERE owner_user_id=$1 AND audience_code=$2 AND is_active IS TRUE FOR UPDATE`, [actorId, code])).rows[0];
        if (!list) throw new AudienceError(409, 'AUDIENCE_CHANGED_REVIEW', 'That saved audience is unavailable. Choose an audience again before publishing.');
        if (Number(list.version) !== Number(expectedVersion)) throw new AudienceError(409, 'AUDIENCE_CHANGED_REVIEW', 'This saved audience changed after you selected it. Review the included accounts before publishing.');
        const afterListLock = await readExisting(client);
        if (afterListLock) return replayResult(afterListLock);
        const recipients = (await client.query(`SELECT m.member_user_id AS user_id
          FROM howdi_connect_story_audience_members m JOIN users u ON u.id=m.member_user_id
          WHERE m.audience_list_id=$1 AND m.member_user_id<>$2
            AND u.is_active IS TRUE AND UPPER(TRIM(COALESCE(u.account_status,'ACTIVE')))='ACTIVE'
            AND NOT EXISTS(SELECT 1 FROM howdi_connect_profile_blocks b WHERE
              (b.blocker_user_id=$2 AND b.blocked_user_id=m.member_user_id) OR (b.blocker_user_id=m.member_user_id AND b.blocked_user_id=$2))
          ORDER BY m.member_user_id FOR SHARE OF m,u`, [list.id, actorId])).rows;
        const total = Number((await client.query('SELECT COUNT(*)::int AS n FROM howdi_connect_story_audience_members WHERE audience_list_id=$1', [list.id])).rows[0]?.n || 0);
        if (!total) throw new AudienceError(409, 'EMPTY_PRIVATE_AUDIENCE', 'This private audience has no recipients. Add at least one person or choose another audience.');
        if (recipients.length !== total) throw new AudienceError(409, 'AUDIENCE_CHANGED_REVIEW', 'Some recipients are no longer available. Review this audience before publishing.');
        const created = await insertStory(client);
        const snapshot = await client.query(`INSERT INTO howdi_connect_story_audience_snapshots
          (story_id,owner_user_id,recipient_user_id,audience_name,audience_emoji)
          SELECT $1,$2,m.member_user_id,$3,$4 FROM howdi_connect_story_audience_members m
          WHERE m.audience_list_id=$5 AND m.member_user_id<>$2`, [created.id, actorId, list.name, list.emoji || '', list.id]);
        if (snapshot.rowCount !== recipients.length) throw new Error('STORY_AUDIENCE_SNAPSHOT_INCOMPLETE');
        const request = await client.query(`INSERT INTO howdi_connect_story_publish_requests
          (owner_user_id,request_key,payload_fingerprint,story_id,audience_name,audience_emoji,recipient_count)
          VALUES($1,$2::uuid,$3,$4,$5,$6,$7) ON CONFLICT(owner_user_id,request_key) DO NOTHING`,
        [actorId, requestKey, payloadFingerprint, created.id, list.name, list.emoji || '', recipients.length]);
        if (!request.rowCount) throw new Error('STORY_PUBLISH_IDEMPOTENCY_RACE');
        return { created, list, recipientCount: recipients.length, replayed: false };
      });
      return { ok: true, story };
    } catch (error) {
      if (error instanceof AudienceError) return { ok: false, status: error.status, code: error.code, message: error.message };
      if (error?.message === 'STORY_PUBLISH_IDEMPOTENCY_RACE') {
        try {
          const prior = await withActorTransaction(actorId, readExisting);
          if (prior) return { ok: true, story: replayResult(prior) };
        } catch (lookupError) {
          if (lookupError instanceof AudienceError) return { ok: false, status: lookupError.status, code: lookupError.code, message: lookupError.message };
        }
      }
      return { ok: false, status: 500, code: 'STORY_AUDIENCE_PUBLISH_FAILED', message: 'The Story could not be safely published to that audience. Try again.' };
    }
  }

  return Object.freeze({
    handle,
    refreshSchemaReadiness,
    isSchemaReady: () => schemaReady,
    preparePublish,
    constants: Object.freeze({ MAX_MEMBERS, MAX_NAME }),
  });
}

module.exports = { createConnectStoryAudiences, normalizeMemberHandles, normalizeName, normalizeEmoji, audienceCode, MAX_MEMBERS, MAX_NAME };
