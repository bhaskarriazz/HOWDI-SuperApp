const {pool,api,mkUser}=require('./lib.cjs');
let pass=0,fail=0;
function ok(condition,message){if(condition)pass++;else{fail++;console.error('FAIL',message);}}
const q=async(sql,params)=>(await pool.query(sql,params)).rows;
const t=user=>({token:user?.token});
const responseDiag=response=>{
  const code=String(response?.json?.code||'');
  const safeCode=/^[A-Z0-9_]{1,64}$/.test(code)?code:'<none>';
  return `status=${response?.status??'<missing>'} code=${safeCode}`;
};
const hasExactJsonKeys=(response,keys)=>Boolean(response?.json&&typeof response.json==='object'
  &&!Array.isArray(response.json)
  &&Object.keys(response.json).sort().join('|')===[...keys].sort().join('|'));
const isGenericSignIn=response=>response?.status===401&&response.json?.status==='error'
  &&response.json?.message==='Please sign in to continue.'
  &&hasExactJsonKeys(response,['status','message']);
const isReplayDisabled=response=>response?.status===403&&response.json?.status==='error'
  &&response.json?.code==='REPLAY_DISABLED_PENDING_CONSENT'
  &&response.json?.message==='Recording and replay are unavailable until the consent safeguards are approved.'
  &&hasExactJsonKeys(response,['status','code','message']);
const hasNoReplayFixture=response=>!/(REVIEW-FIXTURE|historical-fixture|data:audio\/webm)/i.test(response?.text||'');

(async()=>{
  const tag=Date.now().toString(36).slice(-6);
  const A=await mkUser('Q001 Replay Host','q1_host_'+tag,'Q1-H'+tag);
  const B=await mkUser('Q001 Replay Member','q1_member_'+tag,'Q1-M'+tag);
  const C=await mkUser('Q001 Replay Other','q1_other_'+tag,'Q1-O'+tag);

  // Space replay is disabled even if a client requests it at creation.
  let r=await api('POST','/api/connect/communities',{...t(A),body:{userId:A.id,name:'Q001 Space '+tag,communityType:'SPACE',privacy:'PUBLIC',replayEnabled:true}});
  const spaceId=r.json?.community?.id;
  ok(r.status===201&&r.json.community.replay_enabled===false,'Space create forces replay_enabled=false');
  ok((await q('SELECT replay_enabled FROM howdi_connect_communities WHERE id=$1',[spaceId]))[0]?.replay_enabled===false,'Space replay flag persisted false');
  await pool.query(`UPDATE howdi_connect_communities SET replay_enabled=TRUE WHERE id=$1`,[spaceId]);
  await pool.query(`INSERT INTO howdi_connect_space_replays(community_id,owner_user_id,media_data,duration_seconds,file_size_bytes) VALUES($1,$2,'data:audio/webm;base64,REVIEW-FIXTURE',1,24)`,[spaceId,A.id]);
  const spaceReplaySnapshot=()=>q(`SELECT community_id,owner_user_id,media_type,md5(media_data) AS media_digest,
      duration_seconds,file_size_bytes,status,created_at,updated_at,subscribers_only
    FROM howdi_connect_space_replays WHERE community_id=$1 ORDER BY community_id`,[spaceId]);
  const spaceRowsBeforeReads=await spaceReplaySnapshot();
  r=await api('GET',`/api/connect/spaces/${spaceId}/replay?userId=${A.id}`);
  ok(isGenericSignIn(r)&&hasNoReplayFixture(r),
    `anonymous Space replay GET returns only generic 401 (${responseDiag(r)})`);
  for(const [label,options,claimedUserId] of [
    ['host',t(A),A.id],
    ['member',t(B),B.id],
    ['member forging host',t(B),A.id]
  ]){
    r=await api('GET',`/api/connect/spaces/${spaceId}/replay?userId=${claimedUserId}`,options);
    ok(isReplayDisabled(r)&&hasNoReplayFixture(r),
      `authenticated Space replay GET returns only disabled 403 to ${label} (${responseDiag(r)})`);
  }
  await pool.query(`INSERT INTO howdi_connect_profile_blocks(blocker_user_id,blocked_user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`,[A.id,C.id]);
  r=await api('GET',`/api/connect/spaces/${spaceId}/replay?userId=${A.id}`,t(C));
  ok(isReplayDisabled(r)&&hasNoReplayFixture(r),
    `blocked authenticated account receives only disabled 403 (${responseDiag(r)})`);

  await pool.query(`UPDATE user_sessions SET expires_at=NOW()-INTERVAL '1 second' WHERE session_token=$1`,[B.token]);
  r=await api('GET',`/api/connect/spaces/${spaceId}/replay?userId=${A.id}`,t(B));
  ok(isGenericSignIn(r)&&hasNoReplayFixture(r),
    `expired Space replay session receives only generic 401 (${responseDiag(r)})`);
  await pool.query(`UPDATE user_sessions SET expires_at=NOW()+INTERVAL '1 day',is_active=TRUE,revoked_at=NULL WHERE session_token=$1`,[B.token]);
  await pool.query(`UPDATE user_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason='Q003 replay test' WHERE session_token=$1`,[B.token]);
  r=await api('GET',`/api/connect/spaces/${spaceId}/replay?userId=${A.id}`,t(B));
  ok(isGenericSignIn(r)&&hasNoReplayFixture(r),
    `revoked Space replay session receives only generic 401 (${responseDiag(r)})`);
  await pool.query(`UPDATE user_sessions SET is_active=TRUE,revoked_at=NULL,revoked_reason=NULL,expires_at=NOW()+INTERVAL '1 day' WHERE session_token=$1`,[B.token]);
  ok(JSON.stringify(await spaceReplaySnapshot())===JSON.stringify(spaceRowsBeforeReads),
    'Space replay GET denials leave historical replay records and media unchanged');

  const replayBefore=(await q('SELECT media_data FROM howdi_connect_space_replays WHERE community_id=$1',[spaceId]))[0]?.media_data;
  r=await api('POST',`/api/connect/spaces/${spaceId}/replay`,{...t(A),body:{userId:A.id,mediaType:'audio/webm',mediaData:'data:audio/webm;base64,NEW-UNCONSENTED',durationSeconds:1,fileSizeBytes:1}});
  ok(r.status===403&&r.json?.code==='REPLAY_DISABLED_PENDING_CONSENT','Space replay upload fails closed');
  ok((await q('SELECT media_data FROM howdi_connect_space_replays WHERE community_id=$1',[spaceId]))[0]?.media_data===replayBefore,'Space upload denial preserves historical media without replacing it');
  const anonymousRowsBefore=await spaceReplaySnapshot();
  const unauthorizedUpload=await api('POST',`/api/connect/spaces/${spaceId}/replay`,{body:{userId:A.id,mediaData:'data:audio/webm;base64,ANON'}});
  ok(unauthorizedUpload.status===401&&unauthorizedUpload.json?.message==='Please sign in to continue.',
    `anonymous forged-host upload denied by authentication guard (${responseDiag(unauthorizedUpload)})`);
  const anonymousRowsAfter=await spaceReplaySnapshot();
  ok(JSON.stringify(anonymousRowsAfter)===JSON.stringify(anonymousRowsBefore),
    `anonymous forged-host upload creates, deletes, or changes no replay record or media (${responseDiag(unauthorizedUpload)})`);
  const memberUpload=await api('POST',`/api/connect/spaces/${spaceId}/replay`,{...t(B),body:{userId:A.id,mediaData:'data:audio/webm;base64,FORGED-HOST'}});
  ok(memberUpload.status===403&&memberUpload.json?.code==='REPLAY_DISABLED_PENDING_CONSENT','member upload with forged host identity denied');
  ok((await q('SELECT media_data FROM howdi_connect_space_replays WHERE community_id=$1',[spaceId]))[0]?.media_data===replayBefore,'unauthorized uploads do not mutate historical media');

  // Live replay toggles and historical replay reads/writes are disabled too.
  r=await api('POST','/api/connect/communities',{...t(A),body:{userId:A.id,name:'Q001 Live '+tag,communityType:'LIVE',privacy:'PUBLIC'}});
  const liveId=r.json?.community?.id;
  const liveFlags=(await q('SELECT replay_enabled,live_replay_enabled FROM howdi_connect_communities WHERE id=$1',[liveId]))[0];
  ok(liveFlags?.replay_enabled===false&&liveFlags?.live_replay_enabled===false,'Live creation does not enable Space or Live replay');
  await pool.query(`UPDATE howdi_connect_communities SET live_replay_enabled=TRUE WHERE id=$1`,[liveId]);
  r=await api('PATCH',`/api/connect/live/${liveId}/studio`,{...t(A),body:{userId:A.id,replayEnabled:true}});
  ok(r.status===200&&r.json?.room?.live_replay_enabled===false,'Live studio cannot enable replay');
  ok((await q('SELECT live_replay_enabled FROM howdi_connect_communities WHERE id=$1',[liveId]))[0]?.live_replay_enabled===false,'Live replay flag persisted false');
  await pool.query(`UPDATE howdi_connect_communities SET live_replay_enabled=TRUE,session_status='LIVE',started_at=NOW() WHERE id=$1`,[liveId]);
  await pool.query(`INSERT INTO howdi_connect_live_replays(community_id,replay_status,replay_url) VALUES($1,'READY','historical-fixture')`,[liveId]);
  const liveReplaySnapshot=()=>q(`SELECT community_id,replay_status,duration_seconds,source_type,
      md5(replay_url) AS replay_url_digest,created_at,updated_at
    FROM howdi_connect_live_replays WHERE community_id=$1 ORDER BY community_id`,[liveId]);
  const liveRowsBeforeReads=await liveReplaySnapshot();
  r=await api('GET',`/api/connect/live-replays?userId=${A.id}`);
  ok(isGenericSignIn(r)&&hasNoReplayFixture(r),
    `anonymous Live replay-list GET returns only generic 401 (${responseDiag(r)})`);
  for(const [label,options,claimedUserId] of [['host',t(A),A.id],['other account',t(B),A.id]]){
    r=await api('GET',`/api/connect/live-replays?userId=${claimedUserId}`,options);
    ok(isReplayDisabled(r)&&hasNoReplayFixture(r),
      `authenticated Live replay-list GET returns only disabled 403 to ${label} (${responseDiag(r)})`);
  }
  await pool.query(`UPDATE user_sessions SET expires_at=NOW()-INTERVAL '1 second' WHERE session_token=$1`,[B.token]);
  r=await api('GET',`/api/connect/live-replays?userId=${A.id}`,t(B));
  ok(isGenericSignIn(r)&&hasNoReplayFixture(r),
    `expired Live replay-list session receives only generic 401 (${responseDiag(r)})`);
  await pool.query(`UPDATE user_sessions SET expires_at=NOW()+INTERVAL '1 day',is_active=TRUE,revoked_at=NULL WHERE session_token=$1`,[B.token]);
  await pool.query(`UPDATE user_sessions SET is_active=FALSE,revoked_at=NOW(),revoked_reason='Q003 replay test' WHERE session_token=$1`,[B.token]);
  r=await api('GET',`/api/connect/live-replays?userId=${A.id}`,t(B));
  ok(isGenericSignIn(r)&&hasNoReplayFixture(r),
    `revoked Live replay-list session receives only generic 401 (${responseDiag(r)})`);
  await pool.query(`UPDATE user_sessions SET is_active=TRUE,revoked_at=NULL,revoked_reason=NULL,expires_at=NOW()+INTERVAL '1 day' WHERE session_token=$1`,[B.token]);
  ok(JSON.stringify(await liveReplaySnapshot())===JSON.stringify(liveRowsBeforeReads),
    'Live replay-list denials leave historical replay records and URLs unchanged');
  r=await api('GET',`/api/connect/live/${liveId}/creator-dashboard`,t(A));
  ok(r.status===200&&r.json?.replay===null&&r.json?.room?.live_replay_enabled===false,'Live dashboard suppresses historical replay and flag');
  r=await api('POST',`/api/connect/realtime/${liveId}/end`,{...t(A),body:{userId:A.id}});
  ok(r.status===200,'Live session can end with legacy replay flag set');
  ok((await q('SELECT replay_status FROM howdi_connect_live_replays WHERE community_id=$1',[liveId]))[0]?.replay_status==='READY','Live end does not mutate existing replay record');

  console.log(`PASS ${pass}  FAIL ${fail}`);
  await pool.end();
  process.exit(fail?1:0);
})().catch(async error=>{console.error('CRASH',error);try{await pool.end();}catch{}process.exit(2);});
