"use strict";
// CB-01 A — Connect "Join the Vibe" story prompts (C04 / JV02 / JV03 / JV05).
// Contract: apps/customer/src/v8/connect/prompts.js. Session-owned; members are addressed by @public_username only —
// no internal user ids leave this module. Stories keep their own 24 h expiry (howdi_connect_stories.expires_at);
// a prompt only links them. No money, no publishing outside Connect, no paid providers.

const TABS = new Set(["trending", "popular", "near", "communities", "mine"]);
const SCOPES = new Set(["following", "everyone", "near"]);
const DURATIONS = new Set([24, 72, 168]);
const AUDIENCES = new Set(["everyone", "following", "close_friends"]);
const COMMUNITY_ROLES = ["OWNER", "ADMIN", "MODERATOR"];
const CREATE_FIELDS = new Set(["text", "kind", "community_id", "audience", "duration_hours"]);
const MAX_TEXT = 80;
const DAILY_CREATE_LIMIT = 10;

function createConnectPrompts({ pool, sendJSON, getBody, getSessionUserFromRequest, clean, storyVisibleSql, blockedBetweenSql, privateOkSql }) {
  let ready = false;
  let readinessCheck = null;
  // Schema is installed only through migration 0039. Customer requests must never
  // create tables, alter Stories, or silently widen the audience check.
  const ensure = () => {
    if (ready) return Promise.resolve(true);
    if (readinessCheck) return readinessCheck;
    readinessCheck = (async () => {
    const state = (await pool.query(`SELECT
      to_regclass('public.howdi_connect_story_prompts') IS NOT NULL
      AND to_regclass('public.howdi_connect_stories') IS NOT NULL
      AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.howdi_connect_stories') AND attname='prompt_id' AND NOT attisdropped) ready`)).rows[0];
      ready = state?.ready === true;
      return ready;
    })().catch((e) => { ready = false; throw e; }).finally(() => { readinessCheck = null; });
    return readinessCheck;
  };

  const fail = (res, http, code, message) => { res.setHeader?.("Cache-Control", "no-store"); return sendJSON(res, http, { status: "error", code, message }); };
  const ok = (res, body, http = 200) => { res.setHeader?.("Cache-Control", "no-store"); return sendJSON(res, http, { status: "success", ...body }); };
  async function viewer(req) { let u = null; try { u = await getSessionUserFromRequest(req); } catch { u = null; } const id = Number(u && u.id); return u && u.is_active !== false && Number.isSafeInteger(id) && id > 0 ? id : 0; }

  // A prompt is visible when: not removed; creator not blocked either way and creator's profile is visible to the viewer;
  // community prompts additionally need an ACTIVE community that is PUBLIC or where the viewer is an ACTIVE member.
  const visibleSql = (p, v) => `(${p}.removed_at IS NULL
      AND (${p}.creator_user_id=${v}
        OR ${p}.audience='everyone'
        OR (${p}.audience='following' AND EXISTS(SELECT 1 FROM howdi_connect_follows paf WHERE paf.follower_user_id=${p}.creator_user_id AND paf.following_user_id=${v}))
        OR (${p}.audience='close_friends' AND EXISTS(SELECT 1 FROM howdi_connect_close_friends pacf WHERE pacf.user_id=${p}.creator_user_id AND pacf.friend_user_id=${v})))
      AND (${v}=0 OR ${p}.creator_user_id=${v} OR NOT ${blockedBetweenSql(v, p + ".creator_user_id")})
      AND ${privateOkSql(p + ".creator_user_id", v)}
      AND (${p}.community_id IS NULL OR EXISTS(SELECT 1 FROM howdi_connect_communities pc WHERE pc.id=${p}.community_id AND UPPER(pc.status)='ACTIVE'
            AND (UPPER(pc.privacy)='PUBLIC' OR pc.owner_user_id=${v} OR EXISTS(SELECT 1 FROM howdi_connect_community_members pm WHERE pm.community_id=pc.id AND pm.user_id=${v} AND UPPER(pm.membership_status)='ACTIVE')))))`;
  const storiesOf = (p, v) => `(SELECT COUNT(DISTINCT ps.user_id) FROM howdi_connect_stories ps WHERE ps.prompt_id=${p}.id AND ${storyVisibleSql("ps", v)})`;
  const selectSql = (v) => `SELECT p.id,p.text,p.kind,p.community_id,p.audience,p.duration_hours,p.starts_at,p.ends_at,p.removed_at,p.created_at,
      (p.creator_user_id=${v}) mine,u.full_name creator_name,cp.public_username creator_username,c.name community_name,
      ${storiesOf("p", v)}::int participant_count,
      CASE WHEN ${v}>0 THEN (SELECT COUNT(DISTINCT fs.user_id) FROM howdi_connect_stories fs JOIN howdi_connect_follows ff ON ff.following_user_id=fs.user_id AND ff.follower_user_id=${v} WHERE fs.prompt_id=p.id AND ${storyVisibleSql("fs", v)})::int END following_participant_count,
      CASE WHEN ${v}>0 THEN EXISTS(SELECT 1 FROM howdi_connect_stories js WHERE js.prompt_id=p.id AND js.user_id=${v} AND ${storyVisibleSql("js", v)}) ELSE FALSE END joined_by_viewer,
      (SELECT COALESCE(json_agg(json_build_object('name',x.full_name) ORDER BY x.at DESC),'[]'::json) FROM (
         SELECT su.full_name,MAX(s.created_at) at FROM howdi_connect_stories s JOIN users su ON su.id=s.user_id
         WHERE s.prompt_id=p.id AND ${storyVisibleSql("s", v)} GROUP BY su.id,su.full_name ORDER BY MAX(s.created_at) DESC LIMIT 4) x) participant_preview,
      (SELECT COUNT(*) FROM howdi_connect_stories rs WHERE rs.prompt_id=p.id AND rs.created_at>NOW()-INTERVAL '24 hours' AND ${storyVisibleSql("rs", v)})::int recent_24h
    FROM howdi_connect_story_prompts p JOIN users u ON u.id=p.creator_user_id
    LEFT JOIN howdi_connect_profiles cp ON cp.user_id=p.creator_user_id
    LEFT JOIN howdi_connect_communities c ON c.id=p.community_id`;

  function shape(r, tabLabel) {
    const now = Date.now();
    const status = r.removed_at ? "removed" : new Date(r.ends_at).getTime() <= now ? "ended" : Number(r.participant_count) === 0 ? "draft" : "active";
    const out = {
      id: String(r.id), text: r.text, kind: r.kind, audience: r.audience, status,
      creator: { name: r.creator_name || "", public_username: r.creator_username || "" },
      starts_at: r.starts_at, ends_at: r.ends_at, duration_hours: Number(r.duration_hours),
      participant_count: Number(r.participant_count || 0),
      participant_preview: Array.isArray(r.participant_preview) ? r.participant_preview.slice(0, 4) : [],
      joined_by_viewer: Boolean(r.joined_by_viewer), mine: Boolean(r.mine),
      can_join: status === "active" || status === "draft",
    };
    if (r.following_participant_count !== null && r.following_participant_count !== undefined) out.following_participant_count = Number(r.following_participant_count);
    if (r.community_id) { out.community_id = Number(r.community_id); out.community_name = r.community_name || ""; }
    if (tabLabel) out.tab_label = tabLabel;
    return out;
  }

  const parseCursor = (raw) => { if (raw == null || raw === "") return 0; return /^\d{1,6}$/.test(String(raw)) ? Number(raw) : -1; };
  const parseLimit = (raw) => { if (raw == null || raw === "") return 12; const n = Number(raw); return Number.isInteger(n) && n >= 1 && n <= 24 ? n : -1; };

  async function list(req, res, url) {
    const allowed = new Set(["tab", "cursor", "limit", "userId", "user_id"]); // userId/user_id: stamped by the shared session guard, ignored
    if ([...url.searchParams.keys()].some((k) => !allowed.has(k))) return fail(res, 400, "INVALID_QUERY", "Unsupported query parameter");
    const tab = url.searchParams.get("tab") || "trending";
    if (!TABS.has(tab)) return fail(res, 400, "INVALID_TAB", "Choose a supported tab");
    const offset = parseCursor(url.searchParams.get("cursor")), limit = parseLimit(url.searchParams.get("limit"));
    if (offset < 0 || limit < 0) return fail(res, 400, "INVALID_QUERY", "Invalid paging");
    const v = await viewer(req);
    if ((tab === "mine" || tab === "communities") && !v) return fail(res, 401, "SIGN_IN_REQUIRED", "Sign in to see these prompts");
    // HOWDI holds no location for stories or prompts, so "Near you" is honestly empty (never invented).
    if (tab === "near") return ok(res, { prompts: [], next_cursor: null, has_more: false, near_available: false });
    if (!(await ensure())) return fail(res, 503, "PROMPT_SCHEMA_NOT_READY", "Story prompts are temporarily unavailable until the Connect schema is installed");
    let where = `${visibleSql("p", "$1::bigint")}`, order;
    if (tab === "trending") { where += ` AND p.ends_at>NOW() AND ${storiesOf("p", "$1::bigint")}>0`; order = `recent_24h DESC, participant_count DESC, id DESC`; }
    else if (tab === "popular") { where += ` AND p.ends_at>NOW()-INTERVAL '7 days' AND ${storiesOf("p", "$1::bigint")}>0`; order = `participant_count DESC, id DESC`; }
    else if (tab === "communities") { where += ` AND p.kind='community' AND ${storiesOf("p", "$1::bigint")}>0 AND EXISTS(SELECT 1 FROM howdi_connect_community_members mm WHERE mm.community_id=p.community_id AND mm.user_id=$1 AND UPPER(mm.membership_status)='ACTIVE')`; order = `ends_at>NOW() DESC, created_at DESC, id DESC`; }
    else { where += ` AND p.creator_user_id=$1 AND ${storiesOf("p", "$1::bigint")}>0`; order = `created_at DESC, id DESC`; }
    const rows = (await pool.query(`SELECT * FROM (${selectSql("$1::bigint")} WHERE ${where}) q ORDER BY ${order} LIMIT ${limit + 1} OFFSET ${offset}`, [v])).rows;
    const label = { trending: "Trending today", popular: "Popular this week", communities: "From your communities", mine: "" }[tab];
    const more = rows.length > limit;
    return ok(res, { prompts: rows.slice(0, limit).map((r) => shape(r, label)), next_cursor: more ? String(offset + limit) : null, has_more: more });
  }

  async function loadVisible(id, v) {
    return (await pool.query(`${selectSql("$2::bigint")} WHERE p.id=$1 AND ${visibleSql("p", "$2::bigint")}`, [id, v])).rows[0] || null;
  }

  async function detail(req, res, id) {
    if (!(await ensure())) return fail(res, 503, "PROMPT_SCHEMA_NOT_READY", "Story prompts are temporarily unavailable until the Connect schema is installed");
    const v = await viewer(req);
    const r = await loadVisible(id, v);
    // Drafts (no story yet) are only visible to their creator.
    if (!r || (Number(r.participant_count) === 0 && !r.mine)) return fail(res, 404, "PROMPT_UNAVAILABLE", "This prompt isn't available");
    return ok(res, { prompt: shape(r) });
  }

  async function stories(req, res, url, id) {
    const allowed = new Set(["scope", "cursor", "limit", "userId", "user_id"]);
    if ([...url.searchParams.keys()].some((k) => !allowed.has(k))) return fail(res, 400, "INVALID_QUERY", "Unsupported query parameter");
    const scope = url.searchParams.get("scope") || "everyone";
    if (!SCOPES.has(scope)) return fail(res, 400, "INVALID_SCOPE", "Choose a supported scope");
    const offset = parseCursor(url.searchParams.get("cursor")), limit = parseLimit(url.searchParams.get("limit"));
    if (offset < 0 || limit < 0) return fail(res, 400, "INVALID_QUERY", "Invalid paging");
    if (!(await ensure())) return fail(res, 503, "PROMPT_SCHEMA_NOT_READY", "Story prompts are temporarily unavailable until the Connect schema is installed");
    const v = await viewer(req);
    const r = await loadVisible(id, v);
    if (!r || (Number(r.participant_count) === 0 && !r.mine)) return fail(res, 404, "PROMPT_UNAVAILABLE", "This prompt isn't available");
    if (scope === "near") return ok(res, { stories: [], next_cursor: null, has_more: false, near_available: false });
    if (scope === "following" && !v) return ok(res, { stories: [], next_cursor: null, has_more: false });
    const followSql = scope === "following" ? ` AND (s.user_id=$2 OR EXISTS(SELECT 1 FROM howdi_connect_follows f WHERE f.follower_user_id=$2 AND f.following_user_id=s.user_id))` : "";
    const rows = (await pool.query(`
      SELECT s.id,s.content,s.media_data,s.media_type,s.music_track,s.filter_name,s.audience,s.created_at,s.expires_at,
             u.full_name,cp.public_username,COALESCE(cp.avatar_data,ps.profile_image,'') profile_image,(s.user_id=$2) mine
      FROM howdi_connect_stories s JOIN users u ON u.id=s.user_id
      LEFT JOIN howdi_connect_profiles cp ON cp.user_id=s.user_id LEFT JOIN user_profile_settings ps ON ps.user_id=s.user_id
      WHERE s.prompt_id=$1 AND ${storyVisibleSql("s", "$2::bigint")}${followSql}
      ORDER BY s.created_at DESC, s.id DESC LIMIT ${limit + 1} OFFSET ${offset}`, [id, v])).rows;
    const more = rows.length > limit;
    return ok(res, { stories: rows.slice(0, limit).map((s) => ({ ...s, id: String(s.id), prompt_id: String(id) })), next_cursor: more ? String(offset + limit) : null, has_more: more });
  }

  async function create(req, res) {
    const v = await viewer(req);
    if (!v) return fail(res, 401, "SIGN_IN_REQUIRED", "Sign in to start a prompt");
    let body; try { body = await getBody(req); } catch { return fail(res, 400, "INVALID_BODY", "Invalid request body"); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail(res, 400, "INVALID_BODY", "Invalid request body");
    // The shared session guard stamps userId/user_id with the caller's own id; any other value is a spoof.
    for (const k of ["userId", "user_id"]) if (body[k] != null && Number(body[k]) !== v) return fail(res, 403, "FORBIDDEN", "You can only start a prompt from your own account");
    if (Object.keys(body).some((k) => !CREATE_FIELDS.has(k) && k !== "userId" && k !== "user_id" && body[k] !== undefined && body[k] !== null)) return fail(res, 400, "UNSUPPORTED_FIELD", "Unsupported field");
    const text = clean(String(body.text ?? "")).replace(/\s+/g, " ").trim();
    if (!text || [...text].length > MAX_TEXT) return fail(res, 400, "INVALID_TEXT", `Write a prompt of 1–${MAX_TEXT} characters`);
    const kind = String(body.kind || "personal");
    if (kind !== "personal" && kind !== "community") return fail(res, 400, "INVALID_KIND", "Choose a personal or community prompt");
    const audience = String(body.audience || "everyone");
    if (!AUDIENCES.has(audience)) return fail(res, 400, "INVALID_AUDIENCE", "Choose who can join");
    if (!(await ensure())) return fail(res, 503, "PROMPT_SCHEMA_NOT_READY", "Story prompts are temporarily unavailable until the Connect schema is installed");
    if (audience !== "everyone") {
      // The expanded audience constraint is an explicit schema migration. Never
      // widen or rewrite it opportunistically from a customer request.
      const constraint = (await pool.query(`SELECT pg_get_constraintdef(oid) definition
        FROM pg_constraint WHERE conrelid='howdi_connect_story_prompts'::regclass
          AND conname='howdi_connect_story_prompts_audience_check' LIMIT 1`)).rows[0]?.definition || "";
      const normalized = constraint.toLowerCase();
      if (!normalized.includes("following") || !normalized.includes("close_friends")) {
        return fail(res, 503, "PROMPT_AUDIENCE_SCHEMA_NOT_READY", "Limited prompt audiences are unavailable until the Connect schema update is installed");
      }
    }
    const duration = body.duration_hours == null ? 168 : Number(body.duration_hours);
    if (!DURATIONS.has(duration)) return fail(res, 400, "INVALID_DURATION", "Choose 24 hours, 3 days or 7 days");
    let communityId = null;
    if (kind === "community") {
      if (!/^\d{1,18}$/.test(String(body.community_id ?? ""))) return fail(res, 400, "INVALID_COMMUNITY", "Choose a community");
      communityId = String(body.community_id);
      const allowed = (await pool.query(`SELECT 1 FROM howdi_connect_communities c WHERE c.id=$1 AND UPPER(c.status)='ACTIVE' AND (c.owner_user_id=$2 OR EXISTS(
          SELECT 1 FROM howdi_connect_community_members m WHERE m.community_id=c.id AND m.user_id=$2 AND UPPER(m.membership_status)='ACTIVE' AND UPPER(m.member_role)=ANY($3::text[])))`, [communityId, v, COMMUNITY_ROLES])).rowCount;
      if (!allowed) return fail(res, 403, "COMMUNITY_ROLE_REQUIRED", "Only community owners, admins and moderators can start a community prompt");
    } else if (body.community_id != null && body.community_id !== "") return fail(res, 400, "INVALID_COMMUNITY", "Personal prompts don't belong to a community");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('howdi_connect_story_prompts'), $1::int)", [v % 2147483647]);
      const n = Number((await client.query(`SELECT COUNT(*)::int n FROM howdi_connect_story_prompts WHERE creator_user_id=$1 AND created_at>NOW()-INTERVAL '24 hours'`, [v])).rows[0].n);
      if (n >= DAILY_CREATE_LIMIT) { await client.query("ROLLBACK"); return fail(res, 429, "PROMPT_RATE_LIMIT", "You've started a lot of prompts today. Please try again tomorrow."); }
      const row = (await client.query(`INSERT INTO howdi_connect_story_prompts(creator_user_id,text,kind,community_id,audience,duration_hours,ends_at)
          VALUES($1,$2,$3,$4,$5,$6,NOW()+make_interval(hours=>$6)) RETURNING id`, [v, text, kind, communityId, audience, duration])).rows[0];
      await client.query("COMMIT");
      const full = await loadVisible(row.id, v);
      return ok(res, { prompt: shape(full) }, 201);
    } catch (e) { try { await client.query("ROLLBACK"); } catch { /* ignore */ } throw e; } finally { client.release(); }
  }

  // Used by POST /api/connect/stories: validates prompt_id for this author. → {ok:true,id} | {http,code,message}
  async function checkJoin(userId, raw) {
    if (!/^\d{1,18}$/.test(String(raw ?? ""))) return { http: 400, code: "INVALID_PROMPT", message: "Invalid prompt" };
    if (!(await ensure())) return { http: 503, code: "PROMPT_SCHEMA_NOT_READY", message: "Story prompts are temporarily unavailable until the Connect schema is installed" };
    const r = await loadVisible(String(raw), Number(userId));
    if (!r || (Number(r.participant_count) === 0 && !r.mine)) return { http: 404, code: "PROMPT_UNAVAILABLE", message: "This prompt isn't available" };
    if (new Date(r.ends_at).getTime() <= Date.now()) return { http: 409, code: "PROMPT_ENDED", message: "This prompt has ended" };
    return { ok: true, id: String(r.id) };
  }

  async function handle(req, res, url) {
    const path = url.pathname;
    if (!path.startsWith("/api/connect/prompts")) return false;
    if (path === "/api/connect/prompts" || path === "/api/connect/prompts/") {
      if (req.method === "GET") { await list(req, res, url); return true; }
      if (req.method === "POST") { await create(req, res); return true; }
      fail(res, 405, "METHOD_NOT_ALLOWED", "Method not allowed"); return true;
    }
    const m = path.match(/^\/api\/connect\/prompts\/(\d{1,18})(\/stories)?\/?$/);
    if (!m) { fail(res, 404, "PROMPT_UNAVAILABLE", "This prompt isn't available"); return true; }
    if (req.method !== "GET") { fail(res, 405, "METHOD_NOT_ALLOWED", "Method not allowed"); return true; }
    if (m[2]) await stories(req, res, url, m[1]); else await detail(req, res, m[1]);
    return true;
  }

  return { handle, ensure, checkJoin };
}

module.exports = { createConnectPrompts, MAX_TEXT, DAILY_CREATE_LIMIT };
