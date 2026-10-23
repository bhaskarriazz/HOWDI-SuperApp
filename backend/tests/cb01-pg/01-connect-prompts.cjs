// CB-01 A — Join the Vibe prompts: real HTTP + real PostgreSQL (C04 / JV02 / JV03 / JV05).
const {pool,api,mkUser}=require('../k5e-pg/lib.cjs');
let pass=0,fail=0;
function ok(c,m){if(c)pass++;else{fail++;console.log('  FAIL',m);}}
const leak=(obj,ids)=>{const t=JSON.stringify(obj);return ids.some(id=>new RegExp(`"(user_id|creator_user_id|userId|howdi_id|master_id)"`).test(t)||t.includes('HWD-'));};
(async()=>{
  const tag=Date.now().toString(36).slice(-5)+Math.floor(Math.random()*1000);
  const A=await mkUser('Asha Prompt','pr_asha_'+tag,'HWD-PRA'+tag);
  const B=await mkUser('Bilal Prompt','pr_bilal_'+tag,'HWD-PRB'+tag);
  const C=await mkUser('Chen Prompt','pr_chen_'+tag,'HWD-PRC'+tag);
  const M=await mkUser('Mod Prompt','pr_mod_'+tag,'HWD-PRM'+tag);
  const t=u=>({token:u.token});

  // ---- unavailable shapes the UI understands
  let r=await api('GET','/api/connect/prompts/999999999');
  ok(r.status===404,'unknown prompt -> 404 (got '+r.status+')');
  r=await api('GET','/api/connect/prompts?tab=bogus');ok(r.status===400,'bad tab -> 400');
  r=await api('GET','/api/connect/prompts?tab=trending&evil=1');ok(r.status===400,'unknown query -> 400');
  r=await api('GET','/api/connect/prompts?tab=mine');ok(r.status===401,'mine as guest -> 401');
  r=await api('GET','/api/connect/prompts?tab=near');ok(r.status===200&&r.json.prompts.length===0&&r.json.near_available===false,'near -> honest empty');
  r=await api('DELETE','/api/connect/prompts',t(A));ok(r.status===405,'DELETE collection -> 405 (got '+r.status+')');

  // ---- create: auth, validation, audience
  r=await api('POST','/api/connect/prompts',{body:{text:'x',kind:'personal'}});ok(r.status===401,'create as guest -> 401');
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'spoof',kind:'personal',userId:B.id}});ok((r.status===201&&r.json.prompt.creator.public_username==='pr_asha_'+tag)||r.status===403,'spoofed userId never creates for B (got '+r.status+')');
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'',kind:'personal'}});ok(r.status===400,'empty text -> 400');
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'y'.repeat(81),kind:'personal'}});ok(r.status===400,'81 chars -> 400');
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'ok',kind:'personal',creator_user_id:B.id}});ok(r.status===400,'unknown field -> 400');
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'ok',kind:'personal',audience:'following'}});ok(r.status===422&&r.json.code==='LIMITED_PROMPTS_UNAVAILABLE','following audience -> LIMITED_PROMPTS_UNAVAILABLE');
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'ok',kind:'personal',audience:'weird'}});ok(r.status===400&&r.json.code==='INVALID_AUDIENCE','bad audience -> INVALID_AUDIENCE');
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'ok',kind:'personal',duration_hours:48}});ok(r.status===400,'48h -> 400');
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'  Show your   desk  ',kind:'personal',audience:'everyone'}});
  ok(r.status===201&&r.json.prompt.text==='Show your desk'&&r.json.prompt.duration_hours===168&&r.json.prompt.status==='draft'&&r.json.prompt.mine===true,'create personal (default 7 days, draft until first story)');
  ok(r.json?.prompt?.creator?.public_username==='pr_asha_'+tag,'creator addressed by @username');
  ok(!leak(r.json,[A.id]),'create response carries no internal ids');
  const P=r.json.prompt.id;
  const endsH=(new Date(r.json.prompt.ends_at)-Date.now())/36e5;ok(endsH>167&&endsH<=168.1,'ends_at = now + 168h');

  // draft hidden from others
  r=await api('GET','/api/connect/prompts/'+P,t(B));ok(r.status===404,'draft invisible to others');
  r=await api('GET','/api/connect/prompts/'+P,t(A));ok(r.status===200,'draft visible to creator');
  r=await api('GET','/api/connect/prompts?tab=trending',t(B));ok(!r.json.prompts.some(p=>p.id===P),'draft not trending');

  // ---- first story starts the prompt
  r=await api('POST','/api/connect/stories',{...t(A),body:{content:'my desk',prompt_id:P}});
  ok(r.status===201&&r.json.story.prompt_id===P,'story with prompt_id -> 201');
  const S1=r.json.story;const exp=(new Date(S1.expires_at)-new Date(S1.created_at))/36e5;ok(Math.abs(exp-24)<0.01,'story keeps its own 24h expiry');
  r=await api('GET','/api/connect/prompts/'+P,t(B));
  ok(r.status===200&&r.json.prompt.status==='active'&&r.json.prompt.participant_count===1&&r.json.prompt.joined_by_viewer===false&&r.json.prompt.can_join===true,'active after first story, visible to B');
  ok(r.json.prompt.participant_preview.length===1&&r.json.prompt.participant_preview[0].name==='Asha Prompt','preview lists visible participant');
  ok(!leak(r.json,[A.id]),'detail carries no internal ids');
  r=await api('POST','/api/connect/stories',{...t(B),body:{content:'bilal desk',prompt_id:P}});ok(r.status===201,'B joins');
  r=await api('POST','/api/connect/stories',{...t(B),body:{content:'again',prompt_id:P}});ok(r.status===201,'B adds another story');
  r=await api('GET','/api/connect/prompts/'+P,t(B));ok(r.json.prompt.participant_count===2&&r.json.prompt.joined_by_viewer===true,'participants counted per person; joined_by_viewer');
  r=await api('POST','/api/connect/stories',{...t(B),body:{content:'bad',prompt_id:'abc'}});ok(r.status===400,'malformed prompt_id -> 400');
  r=await api('POST','/api/connect/stories',{...t(B),body:{content:'bad',prompt_id:'987654321'}});ok(r.status===404,'unknown prompt_id -> 404');
  r=await api('POST','/api/connect/stories',{...t(C),body:{content:'plain story'}});ok(r.status===201&&r.json.story.prompt_id===null,'plain stories unaffected');

  // ---- lists
  r=await api('GET','/api/connect/prompts?tab=trending');ok(r.status===200&&r.json.prompts.some(p=>p.id===P&&p.tab_label==='Trending today'),'guest trending shows prompt');
  r=await api('GET','/api/connect/prompts?tab=popular',t(C));ok(r.json.prompts.some(p=>p.id===P),'popular shows prompt');
  r=await api('GET','/api/connect/prompts?tab=mine',t(A));ok(r.json.prompts.length===1&&r.json.prompts[0].id===P,'mine = own started prompts');
  r=await api('GET','/api/connect/prompts?tab=mine',t(C));ok(r.json.prompts.length===0,'mine empty for C');
  ok(!leak(r.json,[]),'list carries no internal ids');

  // ---- stories grid scopes
  r=await api('GET',`/api/connect/prompts/${P}/stories?scope=everyone`,t(C));ok(r.status===200&&r.json.stories.length===3,'everyone scope = 3 stories');
  ok(r.json.stories.every(s=>s.prompt_id===P&&!('user_id' in s)),'stories carry prompt_id and no user_id');
  r=await api('GET',`/api/connect/prompts/${P}/stories?scope=following`,t(C));ok(r.json.stories.length===0,'following scope empty before follow');
  await pool.query('INSERT INTO howdi_connect_follows(follower_user_id,following_user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[C.id,A.id]);
  r=await api('GET',`/api/connect/prompts/${P}/stories?scope=following`,t(C));ok(r.json.stories.length===1&&r.json.stories[0].public_username==='pr_asha_'+tag,'following scope = followed author');
  r=await api('GET','/api/connect/prompts/'+P,t(C));ok(r.json.prompt.following_participant_count===1,'following_participant_count');
  r=await api('GET',`/api/connect/prompts/${P}/stories?scope=everyone&limit=2`,t(C));ok(r.json.stories.length===2&&r.json.has_more===true&&r.json.next_cursor==='2','paging page 1');
  r=await api('GET',`/api/connect/prompts/${P}/stories?scope=everyone&limit=2&cursor=2`,t(C));ok(r.json.stories.length===1&&r.json.has_more===false,'paging page 2');
  r=await api('GET',`/api/connect/prompts/${P}/stories?scope=near`,t(C));ok(r.json.stories.length===0,'near scope honest empty');

  // expired story leaves the grid; prompt still listed
  await pool.query(`UPDATE howdi_connect_stories SET expires_at=NOW()-INTERVAL '1 minute' WHERE id=$1`,[S1.id]);
  r=await api('GET',`/api/connect/prompts/${P}/stories?scope=everyone`,t(C));ok(r.json.stories.length===2,'expired story removed from grid');
  r=await api('GET','/api/connect/prompts/'+P,t(C));ok(r.json.prompt.participant_count===2&&r.json.prompt.participant_preview.length===1,'count stays; preview hides expired');

  // ---- block hides both ways
  await pool.query('INSERT INTO howdi_connect_profile_blocks(blocker_user_id,blocked_user_id) VALUES($1,$2)',[A.id,C.id]);
  r=await api('GET','/api/connect/prompts/'+P,t(C));ok(r.status===404,'blocked viewer -> 404');
  r=await api('POST','/api/connect/stories',{...t(C),body:{content:'sneak',prompt_id:P}});ok(r.status===404,'blocked viewer cannot join');
  r=await api('GET','/api/connect/prompts?tab=trending',t(C));ok(!r.json.prompts.some(p=>p.id===P),'blocked viewer: not in trending');
  await pool.query('DELETE FROM howdi_connect_profile_blocks WHERE blocker_user_id=$1 AND blocked_user_id=$2',[A.id,C.id]);

  // ---- ended prompt
  await pool.query(`UPDATE howdi_connect_story_prompts SET ends_at=NOW()-INTERVAL '1 minute' WHERE id=$1`,[P]);
  r=await api('GET','/api/connect/prompts/'+P,t(C));ok(r.status===200&&r.json.prompt.status==='ended'&&r.json.prompt.can_join===false,'ended prompt still viewable, cannot join');
  r=await api('POST','/api/connect/stories',{...t(C),body:{content:'late',prompt_id:P}});ok(r.status===409&&r.json.code==='PROMPT_ENDED','join ended -> 409 PROMPT_ENDED');
  r=await api('GET','/api/connect/prompts?tab=trending');ok(!r.json.prompts.some(p=>p.id===P),'ended not trending');

  // ---- moderation: report uses existing queue, removed prompt -> 404
  r=await api('POST','/api/connect/trust-moderation/report',{...t(C),body:{entityType:'STORY_PROMPT',entityId:String(P),reason:'MISLEADING'}});
  ok(r.status===201,'report STORY_PROMPT accepted (got '+r.status+')');
  ok((await pool.query(`SELECT 1 FROM howdi_connect_trust_moderation_queue WHERE entity_type='STORY_PROMPT' AND entity_id=$1`,[String(P)])).rowCount===1,'report queued for moderation');
  await pool.query('UPDATE howdi_connect_story_prompts SET removed_at=NOW() WHERE id=$1',[P]);
  r=await api('GET','/api/connect/prompts/'+P,t(A));ok(r.status===404,'removed prompt -> 404 even for creator');

  // ---- community prompts: role enforced
  const com=(await pool.query(`INSERT INTO howdi_connect_communities(owner_user_id,name,privacy,status) VALUES($1,$2,'PRIVATE','ACTIVE') RETURNING id`,[A.id,'Desk Club '+tag])).rows[0].id;
  await pool.query(`INSERT INTO howdi_connect_community_members(community_id,user_id,member_role,membership_status) VALUES($1,$2,'MODERATOR','ACTIVE'),($1,$3,'MEMBER','ACTIVE')`,[com,M.id,B.id]);
  r=await api('POST','/api/connect/prompts',{...t(B),body:{text:'Member try',kind:'community',community_id:Number(com)}});ok(r.status===403&&r.json.code==='COMMUNITY_ROLE_REQUIRED','member cannot start community prompt');
  r=await api('POST','/api/connect/prompts',{...t(C),body:{text:'Outsider try',kind:'community',community_id:Number(com)}});ok(r.status===403,'outsider cannot start community prompt');
  r=await api('POST','/api/connect/prompts',{...t(M),body:{text:'Mod prompt',kind:'community',community_id:Number(com)}});ok(r.status===201&&r.json.prompt.kind==='community','moderator can start community prompt');
  const CP=r.json.prompt.id;
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'Owner prompt',kind:'community',community_id:Number(com)}});ok(r.status===201,'owner can start community prompt');
  r=await api('POST','/api/connect/stories',{...t(M),body:{content:'mod story',prompt_id:CP}});ok(r.status===201,'mod first story');
  r=await api('GET','/api/connect/prompts/'+CP,t(C));ok(r.status===404,'private community prompt hidden from non-member');
  r=await api('POST','/api/connect/stories',{...t(C),body:{content:'x',prompt_id:CP}});ok(r.status===404,'non-member cannot join private community prompt');
  r=await api('GET','/api/connect/prompts?tab=communities',t(B));ok(r.json.prompts.some(p=>p.id===CP&&p.community_name==='Desk Club '+tag),'communities tab for member');
  r=await api('GET','/api/connect/prompts?tab=communities',t(C));ok(!r.json.prompts.some(p=>p.id===CP),'communities tab excludes non-member');
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'p',kind:'personal',community_id:Number(com)}});ok(r.status===400,'personal + community_id -> 400');

  // ---- rate limit (10 per 24h)
  const made=(await pool.query(`SELECT COUNT(*)::int n FROM howdi_connect_story_prompts WHERE creator_user_id=$1`,[A.id])).rows[0].n;
  for(let i=made;i<10;i++){r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'fill '+i,kind:'personal'}});if(r.status!==201)ok(false,'fill create '+i+' got '+r.status);}
  r=await api('POST','/api/connect/prompts',{...t(A),body:{text:'eleventh',kind:'personal'}});ok(r.status===429&&r.json.code==='PROMPT_RATE_LIMIT','11th prompt in 24h -> 429');
  const parallel=await Promise.all([0,1,2,3,4].map(i=>api('POST','/api/connect/prompts',{...t(B),body:{text:'par '+i,kind:'personal'}})));
  ok(parallel.every(x=>x.status===201),'parallel creates under the limit all succeed');
  ok((await pool.query(`SELECT COUNT(*)::int n FROM howdi_connect_story_prompts WHERE creator_user_id=$1`,[B.id])).rows[0].n===5,'no duplicate rows from parallel creates');

  console.log(`connect-prompts: ${pass} passed, ${fail} failed`);
  await pool.end();process.exit(fail?1:0);
})().catch(e=>{console.log('CRASH',e);process.exit(1);});
