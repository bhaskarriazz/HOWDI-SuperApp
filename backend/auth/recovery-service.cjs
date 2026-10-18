'use strict';

const crypto = require('node:crypto');
const { normalizeEmail } = require('./email-normalization.cjs');

function createRecoveryService({pool,hashPassword}) {
  if (!pool || typeof hashPassword !== 'function') throw new TypeError('RECOVERY_DEPENDENCIES_REQUIRED');
  return {
    async request({email}) {
      const normalized=normalizeEmail(email);
      if(!normalized) return {status:200,payload:{ok:true}};
      const client=await pool.connect();
      let user;
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`email:IDENTIFIER:${normalized}`]);
        const identifier=(await client.query(`SELECT user_id,status FROM auth_email_identifiers WHERE email_normalized=$1 FOR SHARE`,[normalized])).rows[0];
        if(identifier) {
          if(identifier.status!=='VERIFIED') { await client.query('COMMIT'); return {status:200,payload:{ok:true}}; }
          user=(await client.query(`SELECT id FROM users WHERE id=$1 AND is_active=TRUE AND account_status='ACTIVE' FOR SHARE`,[identifier.user_id])).rows[0];
        } else {
          user=(await client.query(`SELECT id FROM users WHERE normalize(lower(btrim(email)),NFC)=$1 AND is_active=TRUE AND account_status='ACTIVE' LIMIT 1 FOR SHARE`,[normalized])).rows[0];
        }
        if(!user) { await client.query('COMMIT'); return {status:200,payload:{ok:true}}; }
        const raw=crypto.randomBytes(32).toString('base64url');
        await client.query('SELECT pg_advisory_xact_lock($1)',[user.id]);
        await client.query('UPDATE auth_recovery_challenges SET consumed_at=NOW() WHERE user_id=$1 AND consumed_at IS NULL',[user.id]);
        await client.query(`INSERT INTO auth_recovery_challenges(user_id,email_normalized,challenge_hash,expires_at)
          VALUES($1,$2,$3,NOW()+interval '15 minutes')`,[user.id,normalized,hashPassword(raw)]);
        await client.query('COMMIT');
        return {status:200,payload:{ok:true,challenge:process.env.NODE_ENV==='production'?undefined:raw}};
      } catch(e) { await client.query('ROLLBACK').catch(()=>{}); throw e; }
      finally { client.release(); }
    },
    async consume({challenge,newPassword}) {
      if(typeof challenge!=='string'||challenge.length<24||challenge.length>256||typeof newPassword!=='string'||newPassword.length<8||newPassword.length>256)
        return {status:400,payload:{status:'error',code:'RECOVERY_INVALID'}};
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        const challengeHash=hashPassword(challenge);
        const hint=(await client.query(`SELECT id,email_normalized FROM auth_recovery_challenges
          WHERE challenge_hash=$1 AND consumed_at IS NULL AND expires_at>NOW()`,[challengeHash])).rows[0];
        if(!hint){await client.query('ROLLBACK');return {status:400,payload:{status:'error',code:'RECOVERY_INVALID'}};}
        // Keep the global lock order consistent with identifier retirement:
        // identifier lock first, challenge row lock second.
        if(hint.email_normalized) await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`email:IDENTIFIER:${hint.email_normalized}`]);
        const row=(await client.query(`SELECT id,user_id,email_normalized FROM auth_recovery_challenges
          WHERE id=$1 AND challenge_hash=$2 AND consumed_at IS NULL AND expires_at>NOW() FOR UPDATE`,[hint.id,challengeHash])).rows[0];
        if(!row){await client.query('ROLLBACK');return {status:400,payload:{status:'error',code:'RECOVERY_INVALID'}};}
        if(row.email_normalized) {
          const owner=(await client.query(`SELECT user_id,status FROM auth_email_identifiers WHERE email_normalized=$1 FOR SHARE`,[row.email_normalized])).rows[0];
          if(owner && (owner.status!=='VERIFIED'||String(owner.user_id)!==String(row.user_id))) {
            await client.query('UPDATE auth_recovery_challenges SET consumed_at=NOW() WHERE id=$1',[row.id]);
            await client.query('COMMIT');return {status:400,payload:{status:'error',code:'RECOVERY_INVALID'}};
          }
          if(!owner) {
            const legacy=(await client.query(`SELECT 1 FROM users WHERE id=$1 AND normalize(lower(btrim(email)),NFC)=$2`,[row.user_id,row.email_normalized])).rows[0];
            if(!legacy){await client.query('ROLLBACK');return {status:400,payload:{status:'error',code:'RECOVERY_INVALID'}};}
          }
        } else {
          const retired=(await client.query(`SELECT 1 FROM auth_email_identifiers WHERE user_id=$1 AND status='RETIRED' LIMIT 1`,[row.user_id])).rows[0];
          if(retired){await client.query('ROLLBACK');return {status:400,payload:{status:'error',code:'RECOVERY_INVALID'}};}
        }
        const account=(await client.query(`SELECT id FROM users WHERE id=$1 AND is_active=TRUE AND account_status='ACTIVE' FOR UPDATE`,[row.user_id])).rows[0];
        if(!account){await client.query('ROLLBACK');return {status:400,payload:{status:'error',code:'RECOVERY_INVALID'}};}
        await client.query('UPDATE auth_recovery_challenges SET consumed_at=NOW() WHERE id=$1',[row.id]);
        await client.query('UPDATE users SET password_hash=$1,password_changed_at=NOW() WHERE id=$2',[hashPassword(newPassword),row.user_id]);
        await client.query(`UPDATE user_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason='PASSWORD_RECOVERY'
          WHERE user_id=$1 AND is_active=TRUE`,[row.user_id]);
        await client.query('COMMIT');
        return {status:200,payload:{ok:true}};
      } catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
      finally{client.release();}
    }
  };
}
module.exports={createRecoveryService};
