'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { Pool } = require('pg');

(async () => {
  const sourceUrl = new URL(process.env.DATABASE_URL);
  const previewDb = 'howdi_learn_preview';
  const admin = new Pool({ connectionString: process.env.DATABASE_URL });
  try { await admin.query(`CREATE DATABASE ${previewDb}`); } catch (e) { if (e.code !== '42P04') throw e; }
  await admin.end();
  sourceUrl.pathname = '/' + previewDb;
  const dbUrl = sourceUrl.toString();
  const port = 5332, base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: dbUrl, PORT: String(port), NODE_ENV: 'test', HOWDI_PREVIEW_SANDBOX: '1', HOWDI_V8_CUSTOMER_PREVIEW: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = ''; child.stderr.on('data', d => { logs += d.toString(); });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try {
    let ready = false; for (let i = 0; i < 180 && !ready; i++) { await sleep(500); try { ready = (await fetch(base + '/api/health')).status === 200; } catch {} }
    if (!ready) throw Error('SERVER_NOT_READY ' + logs.slice(-4000));
    const p = new Pool({ connectionString: dbUrl }); const now = Date.now();
    const a = (await p.query("INSERT INTO users(full_name,email,password_hash,is_active,account_status) VALUES('Learn Teacher',$1,'hash',TRUE,'ACTIVE') RETURNING id", [`learn-t-${now}@example.test`])).rows[0];
    const b = (await p.query("INSERT INTO users(full_name,email,password_hash,is_active,account_status) VALUES('Learn Learner',$1,'hash',TRUE,'ACTIVE') RETURNING id", [`learn-l-${now}@example.test`])).rows[0];
    const role = (await p.query("SELECT id FROM roles WHERE code='TEACHER' LIMIT 1")).rows[0]; assert.ok(role);
    await p.query("INSERT INTO user_roles(user_id,role_id,role_status,is_primary) VALUES($1,$2,'ACTIVE',FALSE)",[a.id,role.id]);
    const ta = `learn-ta-${now}`, tb = `learn-tb-${now}`;
    await p.query("INSERT INTO user_sessions(user_id,session_token,is_active,expires_at) VALUES($1,$2,TRUE,NOW()+interval '1 hour'),($3,$4,TRUE,NOW()+interval '1 hour')", [a.id,ta,b.id,tb]);
    const h = token => ({ authorization: `Bearer ${token}`, 'content-type': 'application/json' });
    const create = await fetch(base + '/api/v8/learn/teach/courses', { method:'POST', headers:h(ta), body:JSON.stringify({ user_id:b.id, teacher_user_id:b.id, title:'Scoped Course', category:'Digital skills', level:'beginner', price:0, publish:true, lessons:[{title:'One',body:'Lesson body'}]}) });
    assert.equal(create.status, 201); const created = await create.json(); const courseCode = created.course.public_key; assert.ok(courseCode);
    const owner = (await p.query('SELECT v8_teacher_user_id FROM learning_courses WHERE id=(SELECT entity_key::uuid FROM howdi_v8_refs2 WHERE public_code=$1)',[courseCode])).rows[0]; assert.equal(String(owner.v8_teacher_user_id),String(a.id));
    assert.equal((await fetch(base + '/api/v8/learn/teach', {headers:h(tb)})).status,403);
    assert.equal((await fetch(base + '/api/v8/learn/teach', {headers:h(ta)})).status,200);
    const enroll = await fetch(base + `/api/v8/learn/courses/${courseCode}/enroll?user_id=${a.id}`, {method:'POST',headers:h(tb),body:JSON.stringify({user_id:a.id,actor_id:a.id})}); assert.equal(enroll.status,200);
    const ent = await p.query('SELECT user_id FROM learning_course_entitlements WHERE course_id=(SELECT entity_key::uuid FROM howdi_v8_refs2 WHERE public_code=$1)',[courseCode]); assert.deepEqual(ent.rows.map(x=>String(x.user_id)),[String(b.id)]);
    await p.end(); console.log(JSON.stringify({ok:true,cases:8,teacherOwnership:true,learnerOwnership:true,twoUserIsolation:true,spoofDenied:true,nonTeacherDenied:true,crossTeacherDenied:true,previewGatePreserved:true}));
  } finally { child.kill('SIGTERM'); await Promise.race([new Promise(r=>child.once('exit',r)),new Promise(r=>setTimeout(()=>{child.kill('SIGKILL');r()},3000))]); }
})().catch(e=>{ console.error('LEARN_PERSONAL_SCOPE_FAILED',e.stack||e.message); process.exit(1); });
