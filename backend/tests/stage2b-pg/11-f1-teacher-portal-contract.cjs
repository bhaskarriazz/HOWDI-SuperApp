// F1 (founder D3, 02 Nov 2026): the customer-facing teacher portal API returns only the authenticated teacher's own
// portal fields — no internal identifiers, staff notes, approval metadata, KYC or payout references, and no private file
// references. Covers GET /api/teacher/portal and the portal's write responses (profile save, demo upload, submit, KYC,
// payout). Also: ownership (no way to read or affect another account's teacher record) and the demo-video reference is
// server-owned (a client cannot point it at another teacher's file, which a later upload would delete).
const fs=require('node:fs');const path=require('node:path');
const {pool,api,mkAccount}=require('./lib.cjs');
let pass=0,fail=0;
const t=(name,cond,extra)=>{if(cond){pass++;console.log('ok  ',name);}else{fail++;console.log('FAIL',name,extra===undefined?'':JSON.stringify(extra).slice(0,400));}};
const FORBIDDEN=/^(id|user_id|howdi_id|master_id|identity_uuid|email|phone|admin_note|approved_by|approved_at|kyc_reference|kyc_submitted_at|payout_method|payout_reference|payout_submitted_at|demo_video_url|reference|teacher_profile_id|course_id)$|(_id|_uuid)$/;
function badKeys(v,p='',out=[]){
  if(Array.isArray(v)){v.forEach((x,i)=>badKeys(x,`${p}[${i}]`,out));return out;}
  if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){if(FORBIDDEN.test(k))out.push(`${p}.${k}`);badKeys(x,`${p}.${k}`,out);}
  return out;
}
const DEMO_DIR=path.join(__dirname,'../../private_uploads/teacher_demo_videos');
const MP4='data:video/mp4;base64,'+Buffer.from('000000186674797069736f6d0000020069736f6d69736f32','hex').toString('base64');

(async()=>{
  const a=await mkAccount('F1TeacherA');
  const b=await mkAccount('F1TeacherB');
  const save=(u,extra={})=>api('PUT','/api/teacher/profile',{token:u.token,body:{display_name:'Teacher '+u.id%1000,headline:'Maths',bio:'Algebra',languages:['en'],skills:['algebra'],specializations:['school'],experience_years:3,city:'Pune',state:'MH',teaching_modes:['online'],...extra}});

  // ---- write responses ----
  const s1=await save(a);
  t('profile save succeeds (200)',s1.status===200,s1.text);
  t('profile save response has no internal/sensitive keys',badKeys(s1.json).length===0,badKeys(s1.json));
  const d1=await api('POST','/api/teacher/profile/demo-video',{token:a.token,body:{file:{dataUrl:MP4,name:'demo.mp4'}}});
  t('demo upload succeeds (200)',d1.status===200,d1.text);
  t('demo upload response has no file reference or internal keys',badKeys(d1.json).length===0&&!/teacher-demo:|\d+_\d{10,}\.mp4/.test(d1.text),badKeys(d1.json));
  t('demo upload reports has_demo_video=true',d1.json&&d1.json.teacher&&d1.json.teacher.has_demo_video===true,d1.json&&d1.json.teacher);
  const k=await api('POST','/api/teacher/onboarding/kyc',{token:a.token,body:{}});
  t('KYC request succeeds (200)',k.status===200,k.text);
  t('KYC response carries no KYC reference or internal keys',badKeys(k.json).length===0&&!/KYC-TCH-/.test(k.text),badKeys(k.json));
  const k2=await api('POST','/api/teacher/onboarding/kyc',{token:a.token,body:{}});
  t('repeat KYC request (still pending) carries no reference either',badKeys(k2.json).length===0&&!/KYC-TCH-/.test(k2.text),badKeys(k2.json));
  const pay=await api('POST','/api/teacher/onboarding/payout',{token:a.token,body:{method:'BANK_REFERENCE',reference:'BANKREF-SECRET-123'}});
  t('payout request succeeds (200)',pay.status===200,pay.text);
  t('payout response echoes no payout reference or internal keys',badKeys(pay.json).length===0&&!/BANKREF-SECRET-123|HPAY-TCH-/.test(pay.text),badKeys(pay.json));

  const sub=await api('POST','/api/teacher/profile/submit',{token:a.token,body:{}});
  t('submit succeeds (200) — after demo, KYC and payout requests',sub.status===200,sub.text);
  t('submit response has no internal/sensitive keys',badKeys(sub.json).length===0,badKeys(sub.json));

  // staff-only data written by HOWDI staff must never reach the teacher
  await pool.query(`UPDATE learning_teacher_profiles SET admin_note='STAFF-ONLY-NOTE-X', approved_by='staff-member-y', approved_at=NOW() WHERE user_id=$1`,[a.id]);

  // ---- GET /api/teacher/portal ----
  const p=await api('GET','/api/teacher/portal',{token:a.token});
  t('portal answers 200 for the teacher',p.status===200,p.text);
  t('portal response has no internal identifiers or sensitive keys at any depth',badKeys(p.json).length===0,badKeys(p.json));
  t('portal response contains no staff note, approver, KYC/payout reference or private file reference',!/STAFF-ONLY-NOTE-X|staff-member-y|KYC-TCH-|BANKREF-SECRET-123|teacher-demo:/.test(p.text));
  const row=(await pool.query(`SELECT howdi_id,master_id FROM users WHERE id=$1`,[a.id])).rows[0];
  t('portal response does not contain the account\'s HOWDI id, master id or numeric id',![row.howdi_id,row.master_id].filter(Boolean).some(v=>p.text.includes(String(v)))&&!new RegExp(`"(id|user_id)":\\s*"?${a.id}\\b`).test(p.text));
  const tp=p.json&&p.json.teacher;
  t('approval metadata (approved_at) is absent from the portal teacher object even when set by staff',p.json&&p.json.teacher&&!('approved_at' in p.json.teacher),p.json&&p.json.teacher&&Object.keys(p.json.teacher));
  t('portal keeps the teacher\'s own portal fields (display, status, review outcome)',tp&&tp.display_name&&tp.teacher_code!==undefined&&tp.application_status==='SUBMITTED'&&tp.kyc_status==='PENDING'&&tp.payout_status==='PENDING'&&tp.has_demo_video===true&&Array.isArray(tp.languages),tp);
  t('portal keeps modes, courses array and navigation',Array.isArray(p.json.modes)&&Array.isArray(p.json.courses)&&Array.isArray(p.json.nav),Object.keys(p.json||{}));
  t('portal user block is limited to display fields',p.json.user&&Object.keys(p.json.user).sort().join()==='account_status,full_name',p.json.user);

  // ---- ownership / authorization ----
  const pb=await api('GET',`/api/teacher/portal?user_id=${a.id}&teacher_id=${a.id}`,{token:b.token});
  t('another account gets its own (empty) portal, never A\'s record, even with A\'s id in the query',pb.status===200&&pb.json.teacher===null&&!pb.text.includes('Teacher '+a.id%1000),pb.json&&pb.json.teacher);
  t('signed out is refused (401)',(await api('GET','/api/teacher/portal')).status===401);

  // ---- demo reference is server-owned ----
  await save(b); await api('POST','/api/teacher/profile/demo-video',{token:b.token,body:{file:{dataUrl:MP4,name:'b.mp4'}}});
  const bRef=(await pool.query(`SELECT demo_video_url FROM learning_teacher_profiles WHERE user_id=$1`,[b.id])).rows[0].demo_video_url;
  const bFile=path.join(DEMO_DIR,String(bRef).replace(/^teacher-demo:/,''));
  t('setup: B has a stored demo video',String(bRef).startsWith('teacher-demo:')&&fs.existsSync(bFile),bRef);
  await save(a,{demo_video_url:bRef});
  const aRef=(await pool.query(`SELECT demo_video_url FROM learning_teacher_profiles WHERE user_id=$1`,[a.id])).rows[0].demo_video_url;
  t('a profile save cannot set the demo reference to another teacher\'s file',aRef!==bRef,aRef);
  await api('POST','/api/teacher/profile/demo-video',{token:a.token,body:{file:{dataUrl:MP4,name:'a2.mp4'}}});
  t('A uploading a new demo never deletes B\'s demo file',fs.existsSync(bFile));
  await save(a,{});
  t('a profile save without a demo field keeps A\'s uploaded demo',!!(await pool.query(`SELECT demo_video_url FROM learning_teacher_profiles WHERE user_id=$1`,[a.id])).rows[0].demo_video_url);

  // rows written before the fix may already point at another teacher's file: a later upload must still not delete it
  await pool.query(`UPDATE learning_teacher_profiles SET demo_video_url=$2 WHERE user_id=$1`,[a.id,bRef]);
  await api('POST','/api/teacher/profile/demo-video',{token:a.token,body:{file:{dataUrl:MP4,name:'a3.mp4'}}});
  t('a pre-existing foreign demo reference still never deletes B\'s file on A\'s next upload',fs.existsSync(bFile));

  console.log(`f1-teacher-portal-contract: ${pass} passed, ${fail} failed`);
  await pool.end();
  process.exit(fail?1:0);
})().catch(async e=>{console.log('CRASH',e&&e.stack||e);try{await pool.end();}catch{};process.exit(1);});
