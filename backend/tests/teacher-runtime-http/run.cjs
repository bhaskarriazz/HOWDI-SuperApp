// Teacher runtime over real HTTP (Round 5, local only): Connect visibility by profile state, post/group restrictions,
// personal Connect preservation, teacher identity isolation, suspended historical statement access and cross-teacher
// settlement isolation, plus refusal of earnings writes for a suspended teacher.
// TR_PG_URL: a PostgreSQL superuser URL on a LOOPBACK host. The runner creates a fresh database for the run.
const { Pool } = require("pg");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const net = require("node:net");
const path = require("node:path");

const BASE_URL = process.env.TR_PG_URL;
if (!BASE_URL) { console.error("TR_PG_URL is required"); process.exit(2); }
const BACKEND = path.join(__dirname, "..", "..");
const DB_NAME = "tr_" + crypto.randomBytes(5).toString("hex");
const withDb = (name) => { const u = new URL(BASE_URL); u.pathname = "/" + name; return u.toString(); };

let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log("  FAIL", m); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); s.on("error", rej); });

(async () => {
  const admin = new Pool({ connectionString: BASE_URL, max: 2 });
  await admin.query(`CREATE DATABASE ${DB_NAME}`);
  const db = new Pool({ connectionString: withDb(DB_NAME), max: 4 });
  let srv = null;
  try {
    const port = await freePort();
    srv = spawn(process.execPath, [path.join(BACKEND, "server.js")], {
      cwd: BACKEND, stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, DATABASE_URL: withDb(DB_NAME), PORT: String(port), HOST: "127.0.0.1", NODE_ENV: "test", HOWDI_STAFF_SECRET_KEY: crypto.randomBytes(32).toString("hex"), HOWDI_CONNECT_REF_SECRET: "teacher-runtime-http-secret", HOWDI_DEV_OTP_LOG: "1" },
    });
    srv.stdout.on("data", () => {}); srv.stderr.on("data", () => {});
    const BASE = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 120; i++) { try { await fetch(BASE + "/"); break; } catch { await sleep(500); } }
    const api = async (method, p, { token, body } = {}) => {
      const h = { "content-type": "application/json" }; if (token) h.authorization = "Bearer " + token;
      const r = await fetch(BASE + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
      return { status: r.status, json, text };
    };

    // ---- accounts through the real register route ----
    const mk = async (label) => {
      const tag = crypto.randomBytes(4).toString("hex");
      const phone = "9" + String(700000000 + Math.floor(Math.random() * 90000000)).padStart(9, "0").slice(-9);
      const email = `${label}.${tag}@example.test`;
      const password = "Str0ng!Pass_" + crypto.randomBytes(4).toString("hex") + "9";
      const r = await api("POST", "/api/auth/register", { body: { full_name: `${label} ${tag}`, email, phone, password } });
      if (!r.json || r.json.status !== "success") throw new Error("register failed " + label + " " + r.text.slice(0, 200));
      const row = (await db.query("SELECT id,howdi_id FROM users WHERE phone=$1", [phone])).rows[0];
      return { id: Number(row.id), howdiId: row.howdi_id, token: r.json.token, label };
    };
    const A = await mk("approved");     // APPROVED teacher
    const S = await mk("suspended");    // SUSPENDED teacher
    const R = await mk("rejected");     // REJECTED teacher
    const B = await mk("otherapproved");// second APPROVED teacher (cross-teacher isolation)
    const L = await mk("learner");      // ordinary member, no teacher profile
    const Q = await mk("roleless");     // approved profile but no active TEACHER role

    // ---- teacher roles and profiles (direct seed; the gate is what is under test) ----
    let role = (await db.query("SELECT id FROM roles WHERE code='TEACHER' LIMIT 1")).rows[0];
    if (!role) role = (await db.query("INSERT INTO roles(code,name) VALUES('TEACHER','Teacher') RETURNING id")).rows[0];
    const prof = {};
    for (const [u, status, name] of [[A, "APPROVED", "Approved Teacher"], [S, "SUSPENDED", "Suspended Teacher"], [R, "REJECTED", "Rejected Teacher"], [B, "APPROVED", "Other Teacher"]]) {
      await db.query(`INSERT INTO user_roles(user_id,role_id,role_status) VALUES($1,$2,'ACTIVE') ON CONFLICT DO NOTHING`, [u.id, role.id]);
      const row = (await db.query(`INSERT INTO learning_teacher_profiles(user_id,application_status,display_name,headline) VALUES($1,$2,$3,'Profile text for ${name.split(' ')[0].toLowerCase()}') RETURNING id`, [u.id, status, name])).rows[0];
      prof[u.label] = row.id;
    }
    prof.roleless = (await db.query(`INSERT INTO learning_teacher_profiles(user_id,application_status,display_name) VALUES($1,'APPROVED','Roleless Teacher') RETURNING id`, [Q.id])).rows[0].id;
    await db.query(`UPDATE learning_teacher_profiles SET teacher_code='HOWDI-TCH-'||upper(substr(md5(id::text),1,8)) WHERE application_status IN ('APPROVED','SUSPENDED')`);

    const privateIdentityKeys = /"(?:howdi_id|master_id|identity_uuid|howdi_uuid|master_uuid|user_id|teacher_profile_id|owner_teacher_profile_id|owner_reference|participant_reference)"\s*:/i;
    const assertNoTeacherIdentity = (response, label, profileId) => {
      ok(!privateIdentityKeys.test(response.text), `${label}: response keys omit internal identity references`);
      for (const value of [A.howdiId, S.howdiId, R.howdiId, B.howdiId, String(prof.approved), String(prof.suspended), String(prof.rejected), String(prof.otherapproved), ...(profileId ? [String(profileId)] : [])]) {
        if (value) ok(!response.text.includes(value), `${label}: response omits internal identity value ${value}`);
      }
    };

    const rolelessSchedule = await api("GET", "/api/teacher/schedule", { token: Q.token });
    ok(rolelessSchedule.status === 403 && rolelessSchedule.json?.code === "TEACHER_NOT_APPROVED", `approved profile without active TEACHER role cannot read schedule (got ${rolelessSchedule.status})`);
    const rolelessPublish = await api("POST", "/api/teacher/connect/posts", { token: Q.token, body: { content: "Roleless teacher must not publish" } });
    ok(rolelessPublish.status === 403 && rolelessPublish.json?.code === "TEACHER_NOT_APPROVED", `approved profile without active TEACHER role cannot publish (got ${rolelessPublish.status})`);

    // ---- Connect visibility by profile state ----
    for (const [u, expectVisible] of [[A, true], [S, false], [R, false]]) {
      const r = await api("GET", "/api/teacher/connect", { token: u.token });
      ok(r.status === 200, `${u.label}: personal Connect teacher surface answers 200 (got ${r.status})`);
      assertNoTeacherIdentity(r, `${u.label} Teacher Connect`, prof[u.label]);
      const visible = r.json && r.json.teacher !== null && r.json.teacher !== undefined;
      ok(visible === expectVisible, `${u.label}: teacher identity visible=${visible}, expected ${expectVisible}`);
      // The member sees their own profile headline (self-view). What must be absent is any approved-teacher indicator.
      if (!expectVisible) { const own = r.json && r.json.profile ? JSON.stringify(r.json.profile) : ""; ok(!/application_status/.test(r.text) && !/"teacher":\{/.test(r.text) && !/APPROVED/.test(own), `${u.label}: own response carries no approved-teacher state`); }
    }
    const lr = await api("GET", "/api/teacher/connect", { token: L.token });
    ok(lr.status === 404, "a member without a teacher profile gets 404 on the teacher surface (got " + lr.status + ")");

    // ---- personal Connect is preserved for suspended and rejected teachers ----
    for (const u of [S, R]) {
      const oh = await api("GET", "/api/connect/office-hours?domain=EDUCATION", { token: u.token });
      ok(oh.status === 200, `${u.label}: personal Connect office-hours still reads (got ${oh.status})`);
      const home = await api("GET", "/api/connect/knowledge-economy/dashboard", { token: u.token });
      ok(home.status === 200, `${u.label}: personal Connect dashboard still reads (got ${home.status})`);
      const anon = await api("GET", "/api/connect/office-hours?domain=EDUCATION");
      ok(anon.status === 401, "anonymous Connect read is still refused (got " + anon.status + ")");
    }

    // ---- post and group creation restrictions ----
    for (const u of [S, R]) {
      const p = await api("POST", "/api/teacher/connect/posts", { token: u.token, body: { content: "Should not publish" } });
      ok(p.status === 403 && p.json && p.json.code === "TEACHER_NOT_APPROVED", `${u.label}: post creation refused 403 TEACHER_NOT_APPROVED (got ${p.status})`);
      const g = await api("POST", "/api/teacher/connect/groups", { token: u.token, body: { name: "Should not form" } });
      ok(g.status === 403 && g.json && g.json.code === "TEACHER_NOT_APPROVED", `${u.label}: group creation refused 403 TEACHER_NOT_APPROVED (got ${g.status})`);
    }
    const ap = await api("POST", "/api/teacher/connect/posts", { token: A.token, body: { content: "Approved teacher post for the HTTP test" } });
    ok(ap.status >= 200 && ap.status < 300, `approved teacher can publish a post (got ${ap.status})`);
    const ag = await api("POST", "/api/teacher/connect/groups", { token: A.token, body: { name: "Approved HTTP test group" } });
    ok(ag.status >= 200 && ag.status < 300, `approved teacher can create a group (got ${ag.status})`);

    // ---- suspended teacher: no earnings write, no payout-bearing action; read of own historical statement only ----
    const month = new Date().toISOString().slice(0, 7);
    const program = (await db.query(`INSERT INTO hpay_programs(program_key,program_name,program_type) VALUES('learn_earn','Learn & Earn','LEARN') ON CONFLICT DO NOTHING RETURNING id`)).rows[0]
      || (await db.query(`SELECT id FROM hpay_programs WHERE program_key='learn_earn' LIMIT 1`)).rows[0];
    const acct = {};
    for (const label of ["approved", "suspended", "otherapproved"]) {
      acct[label] = (await db.query(`INSERT INTO hpay_universal_accounts(hpay_account_id,owner_type,owner_reference,currency,status) VALUES($1,'TEACHER',$2,'INR','ACTIVE') RETURNING id`,
        [`HPA-${label}-${crypto.randomBytes(3).toString("hex")}`, String(prof[label])])).rows[0].id;
    }
    const occurred = new Date(`${month}-10T10:00:00.000Z`).toISOString();
    const mkSettlement = async (accountId, net, num) => (await db.query(
      `INSERT INTO hpay_universal_settlements(settlement_number,hpay_account_id,program_id,net_payable_amount,status,payout_reference,created_at,approved_at,paid_at) VALUES($1,$2,$3,$4,'PAID',$5,$6,$6,$6) RETURNING id`,
      [num, accountId, program.id, net, "PAYREF-" + num, occurred])).rows[0].id;
    const sOwn = await mkSettlement(acct.suspended, 500, "SET-S-" + crypto.randomBytes(3).toString("hex"));
    const sOther = await mkSettlement(acct["otherapproved"], 900, "SET-B-" + crypto.randomBytes(3).toString("hex"));
    await db.query(`INSERT INTO hpay_universal_earnings(earning_number,hpay_account_id,program_id,source_type,source_id,gross_amount,howdi_fee_amount,incentive_amount,other_deduction_amount,net_payable_amount,status,occurred_at,eligible_at,settlement_id) VALUES
      ($1,$2,$3,'TEACHER_DIRECT_DELIVERY','src-s',500,0,0,0,500,'SETTLED',$4,$4,$5),
      ($6,$7,$3,'TEACHER_DIRECT_DELIVERY','src-b',900,0,0,0,900,'SETTLED',$4,$4,$8)`,
      ["EARN-S-" + crypto.randomBytes(3).toString("hex"), acct.suspended, program.id, occurred, sOwn, "EARN-B-" + crypto.randomBytes(3).toString("hex"), acct["otherapproved"], sOther]);
    const batch = (await db.query(`INSERT INTO hpay_universal_payout_batches(batch_number,program_id,status,payment_reference,paid_at) VALUES($1,$2,'PAID','BATCH-REF-SHARED',$3) RETURNING id`,
      ["BATCH-" + crypto.randomBytes(3).toString("hex"), program.id, occurred])).rows[0].id;
    await db.query(`INSERT INTO hpay_universal_payout_batch_items(batch_id,settlement_id) VALUES($1,$2),($1,$3)`, [batch, sOwn, sOther]);

    const sStmt = await api("GET", `/api/teacher/earnings/statement?month=${month}`, { token: S.token });
    ok(sStmt.status === 200, `suspended teacher reads own historical statement (got ${sStmt.status})`);
    assertNoTeacherIdentity(sStmt, "suspended Teacher statement", prof.suspended);
    ok(/^HOWDI-TEACH-HOWDI-TCH-[A-F0-9]{8}-\d{6}$/.test(sStmt.json?.statement_number || ""), "statement reference uses public teacher code, not an internal HOWDI identity value");
    const setts = (sStmt.json && sStmt.json.settlements) || [];
    ok(setts.length === 1 && String(setts[0].id) === String(sOwn), `suspended statement holds only its own settlement (got ${setts.length})`);
    ok(!sStmt.text.includes("SET-B-") && !sStmt.text.includes("900"), "suspended statement carries no other teacher's settlement or amount");
    ok(!sStmt.text.includes("BATCH-REF-SHARED") && !(setts[0] && "batch_number" in setts[0]) && !(setts[0] && "payment_reference" in setts[0]), "suspended statement strips shared batch references");
    ok(!!(setts[0] && setts[0].payout_reference), "suspended statement keeps its own payout reference");

    const sWrite = await api("POST", "/api/teacher/earnings/statement-cases", { token: S.token, body: { reason: "test" } });
    ok(sWrite.status === 403 && sWrite.json && sWrite.json.code === "TEACHER_NOT_APPROVED", `suspended teacher cannot write statement cases (got ${sWrite.status})`);
    const sSummary = await api("GET", "/api/teacher/earnings", { token: S.token });
    ok(sSummary.status === 403, `suspended teacher cannot read the earnings summary (got ${sSummary.status})`);
    const sTrust = await api("GET", "/api/teacher/earnings/trust-summary", { token: S.token });
    ok(sTrust.status === 403, `suspended teacher cannot read trust summary (got ${sTrust.status})`);

    const aStmt = await api("GET", `/api/teacher/earnings/statement?month=${month}`, { token: A.token });
    assertNoTeacherIdentity(aStmt, "approved Teacher statement", prof.approved);
    ok(aStmt.status === 200 && (aStmt.json.settlements || []).length === 0, "approved teacher with no settlements of their own sees none of another teacher's");
    const bStmt = await api("GET", `/api/teacher/earnings/statement?month=${month}`, { token: B.token });
    assertNoTeacherIdentity(bStmt, "second approved Teacher statement", prof.otherapproved);
    const bSetts = (bStmt.json && bStmt.json.settlements) || [];
    ok(bSetts.length === 1 && String(bSetts[0].id) === String(sOther) && !bStmt.text.includes("SET-S-"), "cross-teacher: approved teacher B sees only B's settlement, never S's");

    console.log(`teacher-runtime-http: ${pass} passed, ${fail} failed`);
  } catch (e) {
    fail++;
    console.log("  ERROR", e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : e);
  } finally {
    if (srv) srv.kill();
    await db.end().catch(() => {});
    await admin.query(`DROP DATABASE IF EXISTS ${DB_NAME}`).catch(() => {});
    await admin.end().catch(() => {});
    process.exit(fail ? 1 : 0);
  }
})();
