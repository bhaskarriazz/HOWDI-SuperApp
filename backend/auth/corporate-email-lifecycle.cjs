'use strict';

const crypto = require('node:crypto');
const { normalizeEmail } = require('./email-normalization.cjs');

const GENERIC = Object.freeze({ ok: true, message: 'If the address can be used for this action, a verification code has been sent.' });
const MANAGE_PERMISSION = 'identity.corporate_credentials.manage';

function createCorporateEmailLifecycle({ pool, transport, hashKey }) {
  if (!pool || !transport) throw new TypeError('CORPORATE_EMAIL_LIFECYCLE_DEPENDENCIES_REQUIRED');
  if (!hashKey && process.env.NODE_ENV === 'production') throw new Error('HOWDI_EMAIL_OTP_HASH_KEY_REQUIRED');
  const key = Buffer.from(hashKey || crypto.randomBytes(32));
  if (process.env.NODE_ENV === 'production' && key.length < 32) throw new Error('HOWDI_EMAIL_OTP_HASH_KEY_TOO_SHORT');
  const digest = value => crypto.createHmac('sha256', key).update(String(value)).digest('hex');
  const error = (status, code) => ({ status, payload: { status: 'error', code } });

  async function permissionContext(client, ctx, permission = MANAGE_PERMISSION) {
    if (!ctx?.userId || !ctx?.sessionId) return null;
    return (await client.query(`SELECT s.id session_id,s.user_id,o.id organization_id,me.id membership_episode_id
      FROM user_sessions s JOIN users u ON u.id=s.user_id
      JOIN session_contexts sc ON sc.session_id=s.id AND sc.user_id=s.user_id
      JOIN organizations o ON o.id=sc.organization_id
      JOIN organization_membership_episodes me ON me.organization_id=o.id AND me.user_id=s.user_id
        AND me.lifecycle_status='ACTIVE' AND me.effective_to IS NULL
      JOIN organization_membership_roles mr ON mr.membership_id=me.id AND mr.lifecycle_status='ACTIVE'
      JOIN organization_roles r ON r.id=mr.role_id AND r.organization_id=o.id AND r.lifecycle_status='ACTIVE'
      JOIN organization_role_permissions rp ON rp.role_id=r.id
      JOIN organization_permissions p ON p.id=rp.permission_id AND p.permission_key=$3
      WHERE s.id=$1 AND s.user_id=$2 AND s.is_active=TRUE AND s.expires_at>NOW()
        AND u.is_active=TRUE AND u.account_status='ACTIVE' AND o.lifecycle_status='ACTIVE'
        AND sc.revoked_at IS NULL AND sc.expires_at>NOW()
      ORDER BY me.effective_from DESC LIMIT 1
      FOR SHARE OF s,u,sc,o,me,mr,r,rp`, [ctx.sessionId, ctx.userId, permission])).rows[0] || null;
  }

  async function changeMembership({ctx,membershipEpisodeId,action,reasonCode}) {
    const episode=String(membershipEpisodeId||'');
    const actionKey=String(action||'').toUpperCase();
    const reason=String(reasonCode||'').trim();
    if(!/^\d+$/.test(episode)||!['SUSPEND','REVOKE'].includes(actionKey)||!/^[-A-Za-z0-9_.:]{1,80}$/.test(reason)) return error(400,'MEMBERSHIP_LIFECYCLE_INPUT_INVALID');
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const actor=await permissionContext(client,ctx,'organization.members.manage');
      if(!actor){await client.query('ROLLBACK');return error(403,'ORGANIZATION_PERMISSION_REQUIRED');}
      const target=(await client.query(`SELECT id,organization_id,user_id,lifecycle_status FROM organization_membership_episodes
        WHERE id=$1 AND organization_id=$2 AND effective_to IS NULL AND lifecycle_status IN ('INVITED','ACTIVE','SUSPENDED') FOR UPDATE`,[episode,actor.organization_id])).rows[0];
      if(!target){await client.query('ROLLBACK');return error(404,'MEMBERSHIP_EPISODE_NOT_FOUND');}
      if(actionKey==='SUSPEND'&&target.lifecycle_status==='SUSPENDED'){await client.query('ROLLBACK');return error(409,'MEMBERSHIP_NOT_ACTIVE');}
      const newStatus=actionKey==='SUSPEND'?'SUSPENDED':'REVOKED';
      await client.query(`UPDATE organization_membership_episodes SET lifecycle_status=$2,
        effective_to=CASE WHEN $2='REVOKED' THEN NOW() ELSE effective_to END,
        revoked_at=CASE WHEN $2='REVOKED' THEN NOW() ELSE revoked_at END
        WHERE id=$1`,[target.id,newStatus]);
      await client.query(`UPDATE session_contexts SET revoked_at=NOW() WHERE user_id=$1 AND organization_id=$2 AND revoked_at IS NULL`,[target.user_id,target.organization_id]);
      await client.query(`INSERT INTO organization_membership_lifecycle_events
        (organization_id,membership_episode_id,subject_user_id,actor_user_id,actor_membership_episode_id,actor_session_id,event_type,prior_status,reason_code)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[target.organization_id,target.id,target.user_id,actor.user_id,actor.membership_episode_id,actor.session_id,newStatus,target.lifecycle_status,reason]);
      await client.query('COMMIT');
      return {status:200,payload:{ok:true,membershipEpisodeId:String(target.id),status:newStatus}};
    }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
    finally{client.release();}
  }

  async function provisionMembership({ctx,targetUserId,reasonCode}) {
    const targetId=String(targetUserId||''),reason=String(reasonCode||'').trim();
    if(!/^\d+$/.test(targetId)||!/^[-A-Za-z0-9_.:]{1,80}$/.test(reason)) return error(400,'MEMBERSHIP_PROVISION_INPUT_INVALID');
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const actor=await permissionContext(client,ctx,'organization.members.manage');
      if(!actor){await client.query('ROLLBACK');return error(403,'ORGANIZATION_PERMISSION_REQUIRED');}
      const target=(await client.query(`SELECT id FROM users WHERE id=$1 AND is_active=TRUE AND account_status='ACTIVE' FOR SHARE`,[targetId])).rows[0];
      if(!target){await client.query('ROLLBACK');return error(404,'TARGET_IDENTITY_UNAVAILABLE');}
      const current=(await client.query(`SELECT id FROM organization_membership_episodes
        WHERE organization_id=$1 AND user_id=$2 AND effective_to IS NULL AND lifecycle_status IN ('INVITED','ACTIVE','SUSPENDED') FOR UPDATE`,[actor.organization_id,targetId])).rows[0];
      if(current){await client.query('ROLLBACK');return error(409,'MEMBERSHIP_EPISODE_ALREADY_CURRENT');}
      const hadHistory=(await client.query(`SELECT 1 FROM organization_membership_episodes WHERE organization_id=$1 AND user_id=$2 LIMIT 1`,[actor.organization_id,targetId])).rows[0];
      const episode=(await client.query(`INSERT INTO organization_membership_episodes(organization_id,user_id,lifecycle_status)
        VALUES($1,$2,'ACTIVE') RETURNING id`,[actor.organization_id,targetId])).rows[0];
      const eventType=hadHistory?'REJOINED':'PROVISIONED';
      await client.query(`INSERT INTO organization_membership_lifecycle_events
        (organization_id,membership_episode_id,subject_user_id,actor_user_id,actor_membership_episode_id,actor_session_id,event_type,prior_status,reason_code)
        VALUES($1,$2,$3,$4,$5,$6,$7,'NONE',$8)`,[actor.organization_id,episode.id,targetId,actor.user_id,actor.membership_episode_id,actor.session_id,eventType,reason]);
      await client.query('COMMIT');
      return {status:201,payload:{ok:true,membershipEpisodeId:String(episode.id),status:'ACTIVE',rolesGranted:0}};
    }catch(e){await client.query('ROLLBACK').catch(()=>{});if(e.code==='23505')return error(409,'MEMBERSHIP_EPISODE_ALREADY_CURRENT');throw e;}
    finally{client.release();}
  }

  async function managedDomain(client, email, organizationId) {
    const domain = email.slice(email.lastIndexOf('@') + 1);
    return (await client.query(`SELECT d.domain,d.organization_id FROM organization_managed_email_domains d
      JOIN organizations o ON o.id=d.organization_id
      WHERE d.domain=$1 AND d.organization_id=$2 AND d.lifecycle_status='VERIFIED'
        AND o.lifecycle_status='ACTIVE'`, [domain, organizationId])).rows[0] || null;
  }

  async function retire({ ctx, email: rawEmail }) {
    const email = normalizeEmail(rawEmail);
    if (!email) return error(400, 'EMAIL_INVALID');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`email:IDENTIFIER:${email}`]);
      const actor = await permissionContext(client, ctx);
      if (!actor) { await client.query('ROLLBACK'); return error(403, 'ORGANIZATION_PERMISSION_REQUIRED'); }
      if (!await managedDomain(client, email, actor.organization_id)) { await client.query('ROLLBACK'); return error(403, 'MANAGED_DOMAIN_REQUIRED'); }
      const identifier = (await client.query(`SELECT email_normalized,user_id,status,identifier_kind FROM auth_email_identifiers
        WHERE email_normalized=$1 FOR UPDATE`, [email])).rows[0];
      if (!identifier || identifier.status !== 'VERIFIED' || identifier.identifier_kind === 'ORGANIZATION_MANAGED' && identifier.status === 'RETIRED') {
        await client.query('ROLLBACK'); return error(409, 'CORPORATE_IDENTIFIER_NOT_ACTIVE');
      }
      const priorRelationship = (await client.query(`SELECT 1 FROM organization_membership_episodes
        WHERE organization_id=$1 AND user_id=$2 LIMIT 1`, [actor.organization_id, identifier.user_id])).rows[0];
      if (!priorRelationship) { await client.query('ROLLBACK'); return error(404, 'CORPORATE_IDENTITY_NOT_IN_ORGANIZATION'); }

      await client.query(`UPDATE auth_email_identifiers SET identifier_kind='ORGANIZATION_MANAGED',status='RETIRED',retired_at=NOW()
        WHERE email_normalized=$1`, [email]);
      await client.query(`UPDATE auth_email_challenges SET consumed_at=NOW()
        WHERE email_normalized=$1 AND consumed_at IS NULL`, [email]);
      await client.query(`UPDATE auth_corporate_email_challenges SET consumed_at=NOW()
        WHERE email_normalized=$1 AND consumed_at IS NULL`, [email]);
      await client.query(`UPDATE auth_corporate_email_reassignments SET lifecycle_status='CANCELLED'
        WHERE email_normalized=$1 AND lifecycle_status='PENDING'`, [email]);
      await client.query(`UPDATE auth_recovery_challenges SET consumed_at=NOW()
        WHERE (email_normalized=$1 OR (email_normalized IS NULL AND user_id=$2)) AND consumed_at IS NULL`, [email, identifier.user_id]);
      // Sessions are not credential-bound in the accepted schema. Revoke all of
      // this person's active sessions to avoid retaining authority minted from
      // the retired credential; independent credentials can create new sessions.
      await client.query(`UPDATE user_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason='CORPORATE_IDENTIFIER_RETIRED'
        WHERE user_id=$1 AND is_active=TRUE`, [identifier.user_id]);
      await client.query(`UPDATE session_contexts SET revoked_at=NOW()
        WHERE user_id=$1 AND organization_id=$2 AND revoked_at IS NULL`, [identifier.user_id, actor.organization_id]);
      await client.query(`INSERT INTO auth_corporate_email_ownership_events
        (email_normalized,organization_id,event_type,previous_user_id,actor_user_id,actor_membership_episode_id,actor_session_id,event_detail)
        VALUES($1,$2,'RETIRED',$3,$4,$5,$6,'{"sessions_revoked":true}'::jsonb)`,
      [email, actor.organization_id, identifier.user_id, actor.user_id, actor.membership_episode_id, actor.session_id]);
      await client.query('COMMIT');
      return { status: 200, payload: { ok: true, retired: true } };
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
    finally { client.release(); }
  }

  async function provisionReassignment({ ctx, email: rawEmail, newUserId }) {
    const email = normalizeEmail(rawEmail);
    if (!email || !/^\d+$/.test(String(newUserId || ''))) return error(400, 'CORPORATE_REASSIGNMENT_INVALID');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`email:IDENTIFIER:${email}`]);
      const actor = await permissionContext(client, ctx);
      if (!actor) { await client.query('ROLLBACK'); return error(403, 'ORGANIZATION_PERMISSION_REQUIRED'); }
      if (!await managedDomain(client, email, actor.organization_id)) { await client.query('ROLLBACK'); return error(403, 'MANAGED_DOMAIN_REQUIRED'); }
      const identifier = (await client.query(`SELECT user_id,status,identifier_kind FROM auth_email_identifiers
        WHERE email_normalized=$1 FOR UPDATE`, [email])).rows[0];
      if (!identifier || identifier.identifier_kind !== 'ORGANIZATION_MANAGED' || identifier.status !== 'RETIRED') {
        await client.query('ROLLBACK'); return error(409, 'CORPORATE_IDENTIFIER_NOT_RETIRED');
      }
      // Expired claims must not reserve the identifier forever. Retire them
      // under the same per-email lock before the partial unique pending index
      // is evaluated by the new claim insert.
      await client.query(`UPDATE auth_corporate_email_reassignments
        SET lifecycle_status='EXPIRED'
        WHERE email_normalized=$1 AND lifecycle_status='PENDING' AND expires_at<=NOW()`, [email]);
      if (String(identifier.user_id) === String(newUserId)) { await client.query('ROLLBACK'); return error(409, 'CORPORATE_REASSIGNMENT_SAME_OWNER'); }
      const target = (await client.query(`SELECT u.id FROM users u WHERE u.id=$1 AND u.is_active=TRUE AND u.account_status='ACTIVE'
        AND EXISTS(SELECT 1 FROM organization_membership_episodes me WHERE me.organization_id=$2 AND me.user_id=u.id
          AND me.lifecycle_status='ACTIVE' AND me.effective_to IS NULL) FOR SHARE OF u`, [newUserId, actor.organization_id])).rows[0];
      if (!target) { await client.query('ROLLBACK'); return error(403, 'TARGET_MEMBERSHIP_REQUIRED'); }
      const pending = (await client.query(`INSERT INTO auth_corporate_email_reassignments
        (email_normalized,organization_id,previous_user_id,new_user_id,provisioned_by_user_id,provisioned_by_membership_episode_id,provisioned_by_session_id,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,NOW()+INTERVAL '7 days') RETURNING id`,
      [email, actor.organization_id, identifier.user_id, newUserId, actor.user_id, actor.membership_episode_id, actor.session_id])).rows[0];
      await client.query(`INSERT INTO auth_corporate_email_ownership_events
        (email_normalized,organization_id,event_type,previous_user_id,new_user_id,actor_user_id,actor_membership_episode_id,actor_session_id,reassignment_id)
        VALUES($1,$2,'REASSIGNMENT_PROVISIONED',$3,$4,$5,$6,$7,$8)`,
      [email, actor.organization_id, identifier.user_id, newUserId, actor.user_id, actor.membership_episode_id, actor.session_id, pending.id]);
      await client.query('COMMIT');
      return { status: 202, payload: { ok: true, verificationRequired: true } };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      if (e.code === '23505') return error(409, 'CORPORATE_REASSIGNMENT_ALREADY_PENDING');
      throw e;
    } finally { client.release(); }
  }

  async function requestReassignmentVerification({ ctx, email: rawEmail, requestIp = '' }) {
    const email = normalizeEmail(rawEmail);
    if (!email || !ctx?.userId || !ctx?.sessionId) return error(400, 'CORPORATE_REASSIGNMENT_INVALID');
    const client = await pool.connect();
    let code, challengeId;
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`email:IDENTIFIER:${email}`]);
      const reassignment = (await client.query(`SELECT c.id,c.organization_id FROM auth_corporate_email_reassignments c
        JOIN organizations o ON o.id=c.organization_id
        JOIN organization_membership_episodes me ON me.organization_id=c.organization_id AND me.user_id=c.new_user_id
          AND me.lifecycle_status='ACTIVE' AND me.effective_to IS NULL
        JOIN users u ON u.id=c.new_user_id AND u.is_active=TRUE AND u.account_status='ACTIVE'
        JOIN organization_managed_email_domains d ON d.organization_id=c.organization_id AND d.domain=split_part(c.email_normalized,'@',2) AND d.lifecycle_status='VERIFIED'
        WHERE c.email_normalized=$1 AND c.new_user_id=$2 AND c.lifecycle_status='PENDING' AND c.expires_at>NOW()
          AND o.lifecycle_status='ACTIVE' LIMIT 1 FOR SHARE OF c,o,me,u,d`, [email, ctx.userId])).rows[0];
      const session = (await client.query(`SELECT id FROM user_sessions WHERE id=$1 AND user_id=$2 AND is_active=TRUE AND expires_at>NOW() FOR SHARE`, [ctx.sessionId, ctx.userId])).rows[0];
      if (!reassignment || !session) { await client.query('ROLLBACK'); return { status: 200, payload: GENERIC }; }
      const rate = (await client.query(`SELECT count(*)::int n,max(created_at) last_at FROM auth_corporate_email_challenges
        WHERE email_normalized=$1 AND created_at>NOW()-INTERVAL '10 minutes'`, [email])).rows[0];
      if (rate.n >= 5 || rate.last_at && Date.now()-new Date(rate.last_at).getTime()<30000) {
        await client.query('COMMIT'); return { status: 200, payload: GENERIC };
      }
      await client.query(`UPDATE auth_corporate_email_challenges SET consumed_at=NOW() WHERE email_normalized=$1 AND consumed_at IS NULL`, [email]);
      code = String(crypto.randomInt(0, 1000000)).padStart(6,'0');
      const fingerprint = crypto.createHmac('sha256',key).update(`ip:${requestIp}`).digest('hex').slice(0,32);
      challengeId=(await client.query(`INSERT INTO auth_corporate_email_challenges
        (reassignment_id,email_normalized,user_id,session_id,code_hash,request_fingerprint,expires_at)
        VALUES($1,$2,$3,$4,$5,$6,NOW()+INTERVAL '5 minutes') RETURNING id`,
      [reassignment.id,email,ctx.userId,ctx.sessionId,digest(`CORPORATE_REASSIGN:${email}:${code}`),fingerprint])).rows[0].id;
      await client.query('COMMIT');
    } catch(e) { await client.query('ROLLBACK').catch(()=>{}); throw e; }
    finally { client.release(); }
    try {
      await transport.sendOtp({to:email,code,purpose:'CORPORATE_REASSIGN',expiresInSeconds:300});
      return {status:200,payload:GENERIC};
    } catch {
      await pool.query('UPDATE auth_corporate_email_challenges SET consumed_at=NOW() WHERE id=$1 AND consumed_at IS NULL',[challengeId]).catch(()=>{});
      return error(503,'EMAIL_DELIVERY_UNAVAILABLE');
    }
  }

  async function verifyReassignment({ ctx, email: rawEmail, code: rawCode }) {
    const email=normalizeEmail(rawEmail), code=typeof rawCode==='string'?rawCode.trim():'';
    if(!email||!/^\d{6}$/.test(code)||!ctx?.userId||!ctx?.sessionId) return error(400,'EMAIL_OTP_INVALID');
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`email:IDENTIFIER:${email}`]);
      const challenge=(await client.query(`SELECT id,reassignment_id,attempts,max_attempts FROM auth_corporate_email_challenges
        WHERE email_normalized=$1 AND user_id=$2 AND session_id=$3 AND consumed_at IS NULL AND expires_at>NOW()
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,[email,ctx.userId,ctx.sessionId])).rows[0];
      if(!challenge||challenge.attempts>=challenge.max_attempts){await client.query('ROLLBACK');return error(400,'EMAIL_OTP_INVALID');}
      const expected=digest(`CORPORATE_REASSIGN:${email}:${code}`);
      if(!crypto.timingSafeEqual(Buffer.from((await client.query('SELECT code_hash FROM auth_corporate_email_challenges WHERE id=$1',[challenge.id])).rows[0].code_hash),Buffer.from(expected))){
        await client.query('UPDATE auth_corporate_email_challenges SET attempts=attempts+1 WHERE id=$1',[challenge.id]);
        await client.query('COMMIT');return error(400,'EMAIL_OTP_INVALID');
      }
      const record=(await client.query(`SELECT c.*,me.id new_user_membership_episode_id,o.lifecycle_status org_status,d.lifecycle_status domain_status,
        me.lifecycle_status membership_status,u.is_active,u.account_status
        FROM auth_corporate_email_reassignments c JOIN organizations o ON o.id=c.organization_id
        JOIN organization_managed_email_domains d ON d.organization_id=c.organization_id AND d.domain=split_part(c.email_normalized,'@',2)
        JOIN organization_membership_episodes me ON me.organization_id=c.organization_id AND me.user_id=c.new_user_id AND me.effective_to IS NULL
        JOIN users u ON u.id=c.new_user_id
        WHERE c.id=$1 AND c.email_normalized=$2 AND c.new_user_id=$3 AND c.lifecycle_status='PENDING' AND c.expires_at>NOW()
        FOR UPDATE OF c,o,d,me,u`,[challenge.reassignment_id,email,ctx.userId])).rows[0];
      const session=(await client.query(`SELECT id FROM user_sessions WHERE id=$1 AND user_id=$2 AND is_active=TRUE AND expires_at>NOW() FOR SHARE`,[ctx.sessionId,ctx.userId])).rows[0];
      if(!record||record.org_status!=='ACTIVE'||record.domain_status!=='VERIFIED'||record.membership_status!=='ACTIVE'||record.is_active!==true||record.account_status!=='ACTIVE'||!session){
        await client.query('UPDATE auth_corporate_email_challenges SET consumed_at=NOW() WHERE id=$1',[challenge.id]);
        await client.query('COMMIT');return error(403,'CORPORATE_REASSIGNMENT_NO_LONGER_AUTHORIZED');
      }
      const current=(await client.query('SELECT user_id,status,identifier_kind FROM auth_email_identifiers WHERE email_normalized=$1 FOR UPDATE',[email])).rows[0];
      if(!current||String(current.user_id)!==String(record.previous_user_id)||current.status!=='RETIRED'||current.identifier_kind!=='ORGANIZATION_MANAGED'){
        await client.query('ROLLBACK');return error(409,'CORPORATE_IDENTIFIER_OWNERSHIP_CHANGED');
      }
      await client.query(`UPDATE auth_corporate_email_challenges SET consumed_at=NOW() WHERE id=$1`,[challenge.id]);
      await client.query(`UPDATE auth_corporate_email_reassignments SET lifecycle_status='VERIFIED',verified_at=NOW(),verified_by_session_id=$2 WHERE id=$1`,[record.id,ctx.sessionId]);
      await client.query(`UPDATE auth_email_identifiers SET user_id=$2,status='VERIFIED',source='EMAIL_OTP_CORPORATE_REASSIGN',verified_at=NOW(),retired_at=NULL
        WHERE email_normalized=$1`,[email,record.new_user_id]);
      await client.query(`UPDATE auth_email_challenges SET consumed_at=NOW() WHERE email_normalized=$1 AND consumed_at IS NULL`,[email]);
      await client.query(`INSERT INTO auth_corporate_email_ownership_events
        (email_normalized,organization_id,event_type,previous_user_id,new_user_id,actor_user_id,actor_membership_episode_id,actor_session_id,reassignment_id)
        VALUES($1,$2,'OWNERSHIP_REASSIGNED',$3,$4,$5,$6,$7,$8)`,
      [email,record.organization_id,record.previous_user_id,record.new_user_id,record.new_user_id,record.new_user_membership_episode_id,ctx.sessionId,record.id]);
      await client.query('COMMIT');
      return {status:200,payload:{ok:true,verified:true}};
    } catch(e){await client.query('ROLLBACK').catch(()=>{});if(e.code==='23505')return error(409,'CORPORATE_IDENTIFIER_OWNED');throw e;}
    finally{client.release();}
  }

  return Object.freeze({provisionMembership,changeMembership,retire,provisionReassignment,requestReassignmentVerification,verifyReassignment});
}

module.exports={createCorporateEmailLifecycle,MANAGE_PERMISSION};
