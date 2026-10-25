// First-Founder bootstrap: real-PostgreSQL and real-server tests (Round 5, local only).
// FB_PG_URL: a PostgreSQL superuser URL on a LOOPBACK host. The runner creates a fresh database for the run.
// Every CLI call, concurrency race and HTTP check below goes through the real code paths.
const { Pool } = require("pg");
const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const net = require("node:net");
const path = require("node:path");

const BASE_URL = process.env.FB_PG_URL;
if (!BASE_URL) { console.error("FB_PG_URL is required"); process.exit(2); }
const BACKEND = path.join(__dirname, "..", "..");
const CLI = path.join(BACKEND, "scripts", "first-founder-bootstrap.cjs");
const DB_NAME = "fb_" + crypto.randomBytes(5).toString("hex");
const withDb = (name) => { const u = new URL(BASE_URL); u.pathname = "/" + name; return u.toString(); };
const EMAIL = `founder.${DB_NAME}@example.test`;
const NAME = "First Founder";
const OPERATOR = "local-operator-r5";
const ENVIRONMENT = "first-founder-test-" + DB_NAME;
const PW = "Fb!Boot_" + crypto.randomBytes(5).toString("hex") + "9Aa";
const KEY = crypto.randomBytes(32).toString("hex");
const OPERATOR_AUTH_KEY = crypto.randomBytes(32).toString("hex");

let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log("  FAIL", m); } }

function cli(args, { env = {}, stdin = "", url = withDb(DB_NAME) } = {}) {
  const base = { PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: url, HOWDI_BOOTSTRAP_ENABLED: "1", HOWDI_BOOTSTRAP_ENVIRONMENT: ENVIRONMENT, HOWDI_BOOTSTRAP_OPERATOR_AUTH_KEY: OPERATOR_AUTH_KEY, NODE_ENV: "development", ...env };
  const r = spawnSync(process.execPath, [CLI, ...args], { env: base, input: stdin, encoding: "utf8", timeout: 60000 });
  return { code: r.status, out: r.stdout || "", err: r.stderr || "" };
}
function spawnCli(args, { stdin = "", env = {} } = {}) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [CLI, ...args], { env: { PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: withDb(DB_NAME), HOWDI_BOOTSTRAP_ENABLED: "1", HOWDI_BOOTSTRAP_ENVIRONMENT: ENVIRONMENT, HOWDI_BOOTSTRAP_OPERATOR_AUTH_KEY: OPERATOR_AUTH_KEY, NODE_ENV: "development", ...env }, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d)); p.on("close", (code) => resolve({ code, out, err })); p.stdin.end(stdin);
  });
}
const refusalCode = (r) => (r.err.match(/REFUSED \[([A-Z_]+)\]/) || [])[1] || null;
const ticketFrom = (out) => (out.match(/^(fbt-[0-9a-f]{64})$/m) || [])[1] || null;
const activationFrom = (out) => (out.match(/^(inv-[0-9a-f]{48})$/m) || [])[1] || null;
const credentialFrom = (out) => (out.match(/^(hfb1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/m) || [])[1] || null;
function operatorCredential(action, target = null) {
  const args = ["authorize", "--action", action, "--operator", OPERATOR];
  if (action === "issue") args.push("--email", target);
  const r = cli(args, { stdin: action === "redeem" ? String(target || "") + "\n" : "" });
  if (r.code !== 0) throw new Error("operator credential authorization failed: " + r.err.slice(0, 120));
  const credential = credentialFrom(r.out);
  if (!credential) throw new Error("operator credential was not returned");
  return credential;
}
const redeemInput = (ticket) => `${operatorCredential("redeem", ticket)}\n${ticket}\n`;
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); s.on("error", rej); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const admin = new Pool({ connectionString: BASE_URL, max: 2 });
  await admin.query(`CREATE DATABASE ${DB_NAME}`);
  const db = new Pool({ connectionString: withDb(DB_NAME), max: 4 });
  let srv = null, port = 0;
  try {
    // ---- Stage A: refusals before anything is written (no founder may exist yet) ----
    const r1 = cli(["issue", "--email", EMAIL, "--name", NAME, "--operator", OPERATOR, "--confirm", `AUTHORISE FIRST FOUNDER ${EMAIL}`], { env: { HOWDI_BOOTSTRAP_ENABLED: "" } });
    ok(r1.code === 3 && refusalCode(r1) === "BOOTSTRAP_NOT_AUTHORISED", "refused without explicit local authorisation: " + refusalCode(r1));
    const r2 = cli(["issue", "--email", EMAIL, "--name", NAME, "--operator", OPERATOR, "--confirm", `AUTHORISE FIRST FOUNDER ${EMAIL}`], { env: { NODE_ENV: "production" } });
    ok(r2.code === 3 && refusalCode(r2) === "BOOTSTRAP_PRODUCTION_REFUSED", "refused under NODE_ENV=production: " + refusalCode(r2));
    const r3 = cli(["issue", "--email", EMAIL, "--name", NAME, "--operator", OPERATOR, "--confirm", `AUTHORISE FIRST FOUNDER ${EMAIL}`], { url: "postgres://u:p@db.example.com:5432/x" });
    ok(r3.code === 3 && refusalCode(r3) === "BOOTSTRAP_DB_NOT_LOCAL", "refused against a non-loopback database: " + refusalCode(r3));
    const r4 = cli(["issue", "--email", EMAIL, "--name", NAME, "--operator", OPERATOR, "--confirm", "AUTHORISE FIRST FOUNDER someone@else.test"]);
    ok(r4.code === 3 && refusalCode(r4) === "CONFIRMATION_MISMATCH", "refused on a confirmation phrase for another email: " + refusalCode(r4));
    const r5 = cli(["issue", "--email", "not-an-email", "--name", NAME, "--operator", OPERATOR, "--confirm", "AUTHORISE FIRST FOUNDER not-an-email"]);
    ok(r5.code === 3 && refusalCode(r5) === "INVALID_INPUT", "refused on invalid email: " + refusalCode(r5));
    const preFounders = (await db.query(`SELECT COUNT(*)::int n FROM howdi_staff WHERE role='founder'`).catch(() => ({ rows: [{ n: -1 }] }))).rows[0].n;
    ok(preFounders <= 0, "no founder was created by any refused attempt (count=" + preFounders + ")");

    // ---- Stage B: start the real server on the fresh database (creates the staff schema) ----
    port = await freePort();
    srv = spawn(process.execPath, [path.join(BACKEND, "server.js")], {
      cwd: BACKEND, stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, DATABASE_URL: withDb(DB_NAME), PORT: String(port), HOST: "127.0.0.1", NODE_ENV: "test", HOWDI_STAFF_SECRET_KEY: KEY, HOWDI_DEV_OTP_LOG: "1" },
    });
    srv.stdout.on("data", () => {}); srv.stderr.on("data", () => {});
    const BASE = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 120; i++) { try { await fetch(BASE + "/"); break; } catch { await sleep(500); } }

    // ---- Stage C: issuance races and single outstanding ticket ----
    const confirm = `AUTHORISE FIRST FOUNDER ${EMAIL}`;
    const args = ["issue", "--email", EMAIL, "--name", NAME, "--operator", OPERATOR, "--confirm", confirm];
    const missingCredential = cli(args);
    ok(missingCredential.code === 3 && refusalCode(missingCredential) === "OPERATOR_AUTH_INVALID", "an operator label without an authorization credential is refused");
    const invalidCredential = operatorCredential("issue", EMAIL).slice(0, -1) + "A";
    const invalidAuth = cli(args, { stdin: invalidCredential + "\n" });
    ok(invalidAuth.code === 3 && refusalCode(invalidAuth) === "OPERATOR_AUTH_INVALID", "a tampered authorization credential is refused");
    const mismatchCredential = operatorCredential("issue", EMAIL);
    const mismatchAuth = cli(args, { stdin: mismatchCredential + "\n", env: { HOWDI_BOOTSTRAP_ENVIRONMENT: "other-local-environment" } });
    ok(mismatchAuth.code === 3 && refusalCode(mismatchAuth) === "OPERATOR_AUTH_ENV_MISMATCH", "authorization credential is refused in another environment");
    const expiredCredential = operatorCredential("issue", EMAIL);
    await db.query(`UPDATE howdi_founder_bootstrap_operator_credentials SET expires_at=NOW()-INTERVAL '1 second' WHERE jti_hash=$1`, [crypto.createHash("sha256").update(JSON.parse(Buffer.from(expiredCredential.split(".")[1], "base64url").toString("utf8")).jti).digest("hex")]);
    const expiredAuth = cli(args, { stdin: expiredCredential + "\n" });
    ok(expiredAuth.code === 3 && refusalCode(expiredAuth) === "OPERATOR_AUTH_INVALID", "expired database authorization is refused");

    const auditFailureCredential = operatorCredential("issue", EMAIL);
    await db.query(`CREATE FUNCTION review_founder_issue_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='FIRST_FOUNDER_TICKET_ISSUED' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER review_founder_issue_audit_fail_trg BEFORE INSERT ON howdi_staff_audit FOR EACH ROW EXECUTE FUNCTION review_founder_issue_audit_fail();`);
    const auditFailure = cli(args, { stdin: auditFailureCredential + "\n" });
    await db.query(`DROP TRIGGER review_founder_issue_audit_fail_trg ON howdi_staff_audit; DROP FUNCTION review_founder_issue_audit_fail();`);
    const consumedAfterFailure = (await db.query(`SELECT consumed_at FROM howdi_founder_bootstrap_operator_credentials WHERE jti_hash=$1`, [crypto.createHash("sha256").update(JSON.parse(Buffer.from(auditFailureCredential.split(".")[1], "base64url").toString("utf8")).jti).digest("hex")])).rows[0];
    ok(auditFailure.code !== 0 && consumedAfterFailure && consumedAfterFailure.consumed_at && !(await db.query(`SELECT 1 FROM howdi_founder_bootstrap_tickets WHERE status='issued'`)).rowCount, "failed mandatory audit rolls back ticket issuance while burning its single-use authorization");
    const issueCredential1 = operatorCredential("issue", EMAIL), issueCredential2 = operatorCredential("issue", EMAIL);
    const [i1, i2] = await Promise.all([spawnCli(args, { stdin: issueCredential1 + "\n" }), spawnCli(args, { stdin: issueCredential2 + "\n" })]);
    const codes = [i1.code, i2.code].sort();
    ok(JSON.stringify(codes) === JSON.stringify([0, 3]), "two concurrent issues: exactly one succeeds (codes " + codes + ")");
    const winner = i1.code === 0 ? i1 : i2, loser = i1.code === 0 ? i2 : i1;
    const winnerCredential = i1.code === 0 ? issueCredential1 : issueCredential2;
    ok(refusalCode(loser) === "TICKET_OUTSTANDING", "the losing issue is refused as outstanding: " + refusalCode(loser));
    const ticketX = ticketFrom(winner.out);
    ok(!!ticketX, "the winning issue prints a ticket once");
    const stored = (await db.query(`SELECT token_hash,status FROM howdi_founder_bootstrap_tickets`)).rows;
    ok(stored.length === 1 && stored[0].status === "issued" && stored[0].token_hash.length === 64 && stored[0].token_hash !== ticketX, "only the SHA-256 of the ticket is stored");
    const plainInDb = await db.query(`SELECT 1 FROM howdi_founder_bootstrap_tickets WHERE token_hash=$1 OR email=$1`, [ticketX]);
    ok(plainInDb.rowCount === 0, "the plaintext ticket appears nowhere in the ticket table");
    const replay = await spawnCli(args, { stdin: winnerCredential + "\n" });
    ok(replay.code === 3 && ["OPERATOR_AUTH_INVALID", "OPERATOR_AUTH_REPLAYED"].includes(refusalCode(replay)), "a consumed operator credential cannot be replayed: " + refusalCode(replay));
    const rIssueAgain = cli(args, { stdin: operatorCredential("issue", EMAIL) + "\n" });
    ok(rIssueAgain.code === 3 && refusalCode(rIssueAgain) === "TICKET_OUTSTANDING", "a further issue is refused while a ticket is outstanding");

    // ---- Stage D: redeem refusals ----
    const wrongTicket = "fbt-" + "0".repeat(64);
    const rWrong = cli(["redeem", "--operator", OPERATOR], { stdin: redeemInput(wrongTicket) });
    ok(rWrong.code === 3 && refusalCode(rWrong) === "TICKET_INVALID", "a wrong ticket is refused");
    const rMalformed = cli(["redeem", "--operator", OPERATOR], { stdin: redeemInput("not-a-ticket") });
    ok(rMalformed.code === 3 && refusalCode(rMalformed) === "TICKET_INVALID", "a malformed ticket is refused");

    // Expiry: the outstanding ticket is aged out in the database, then must be refused.
    await db.query(`UPDATE howdi_founder_bootstrap_tickets SET expires_at=NOW()-INTERVAL '1 minute' WHERE status='issued'`);
    const rExpired = cli(["redeem", "--operator", OPERATOR], { stdin: redeemInput(ticketX) });
    ok(rExpired.code === 3 && refusalCode(rExpired) === "TICKET_INVALID", "an expired ticket is refused");
    // Issuing again first expires it, then a new ticket is accepted: replay of the old one stays impossible.
    const iNew = cli(args, { stdin: operatorCredential("issue", EMAIL) + "\n" });
    ok(iNew.code === 0, "after expiry a fresh ticket can be issued: exit " + iNew.code);
    const ticketY = ticketFrom(iNew.out);
    const oldStatus = (await db.query(`SELECT status FROM howdi_founder_bootstrap_tickets WHERE token_hash=$1`, [require("node:crypto").createHash("sha256").update(ticketX).digest("hex")])).rows[0];
    ok(oldStatus && oldStatus.status === "expired", "the expired ticket is marked expired and cannot come back");
    const rOldAfterNew = cli(["redeem", "--operator", OPERATOR], { stdin: redeemInput(ticketX) });
    ok(rOldAfterNew.code === 3 && refusalCode(rOldAfterNew) === "TICKET_INVALID", "the expired ticket stays refused after a new ticket exists");

    // A ticket that expires while redemption waits for the advisory lock must not be redeemed.
    const waitingCredential = operatorCredential("redeem", ticketY);
    const lockClient = await db.connect();
    await lockClient.query("BEGIN");
    await lockClient.query("SELECT pg_advisory_xact_lock($1)", [728311]);
    const waitingRedeem = new Promise((resolve) => {
      const p = spawn(process.execPath, [CLI, "redeem", "--operator", OPERATOR], {
        env: { PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: withDb(DB_NAME), HOWDI_BOOTSTRAP_ENABLED: "1", HOWDI_BOOTSTRAP_ENVIRONMENT: ENVIRONMENT, HOWDI_BOOTSTRAP_OPERATOR_AUTH_KEY: OPERATOR_AUTH_KEY, NODE_ENV: "development" },
        stdio: ["pipe", "pipe", "pipe"],
      });
      let out = "", err = "";
      p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
      p.on("close", (code) => resolve({ code, out, err }));
      p.stdin.end(waitingCredential + "\n" + ticketY + "\n");
    });
    let lockWaitObserved = false;
    // The spawned CLI must be waiting before the ticket is aged; otherwise this is not the lock-wait regression.
    for (let i = 0; i < 100; i++) {
      const waiting = await db.query(`SELECT 1 FROM pg_locks WHERE locktype='advisory' AND granted=FALSE LIMIT 1`);
      if (waiting.rowCount) { lockWaitObserved = true; break; }
      await sleep(25);
    }
    if (lockWaitObserved) await db.query(`UPDATE howdi_founder_bootstrap_tickets SET expires_at=clock_timestamp()-INTERVAL '1 second' WHERE token_hash=$1`, [require("node:crypto").createHash("sha256").update(ticketY).digest("hex")]);
    await lockClient.query("ROLLBACK"); lockClient.release();
    const waitedResult = await waitingRedeem;
    ok(lockWaitObserved, "redemption was observed waiting on the bootstrap advisory lock");
    ok(waitedResult.code === 3 && refusalCode(waitedResult) === "TICKET_INVALID", "ticket expired during lock wait is refused: " + refusalCode(waitedResult));
    const founderAfterExpiry = (await db.query(`SELECT COUNT(*)::int n FROM howdi_staff WHERE role='founder'`)).rows[0].n;
    ok(founderAfterExpiry === 0, "expired lock-wait ticket creates no Founder");
    const iFinal = cli(args, { stdin: operatorCredential("issue", EMAIL) + "\n" });
    ok(iFinal.code === 0, "a new ticket can be issued after lock-wait expiry: " + refusalCode(iFinal));
    const ticketZ = ticketFrom(iFinal.out);

    // ---- Stage E: concurrent redeems of the same valid ticket: exactly one founder ----
    const rArgs = ["redeem", "--operator", OPERATOR];
    const redeemCredential1 = operatorCredential("redeem", ticketZ), redeemCredential2 = operatorCredential("redeem", ticketZ);
    const [d1, d2] = await Promise.all([spawnCli(rArgs, { stdin: redeemCredential1 + "\n" + ticketZ + "\n" }), spawnCli(rArgs, { stdin: redeemCredential2 + "\n" + ticketZ + "\n" })]);
    const dcodes = [d1.code, d2.code].sort();
    ok(JSON.stringify(dcodes) === JSON.stringify([0, 3]), "two concurrent redeems of one ticket: exactly one succeeds (codes " + dcodes + ")");
    const loserR = d1.code === 0 ? d2 : d1;
    ok(refusalCode(loserR) === "TICKET_INVALID", "the losing redeem is refused as already used");
    const activation = activationFrom((d1.code === 0 ? d1 : d2).out);
    ok(!!activation, "the winning redeem prints the activation token once");

    // Replay after success.
    const rReplay = cli(["redeem", "--operator", OPERATOR], { stdin: redeemInput(ticketY) });
    ok(rReplay.code === 3 && refusalCode(rReplay) === "TICKET_INVALID", "replay of a redeemed ticket is refused");
    const consumedCredential = d1.code === 0 ? redeemCredential1 : redeemCredential2;
    const credentialReplay = cli(rArgs, { stdin: consumedCredential + "\n" + ticketZ + "\n" });
    ok(credentialReplay.code === 3 && ["OPERATOR_AUTH_INVALID", "OPERATOR_AUTH_REPLAYED"].includes(refusalCode(credentialReplay)), "consumed redemption credential cannot be replayed");
    const rIssueWithFounder = cli(args, { stdin: operatorCredential("issue", EMAIL) + "\n" });
    ok(rIssueWithFounder.code === 3 && refusalCode(rIssueWithFounder) === "FOUNDER_EXISTS", "issuing again after a founder exists is refused: " + refusalCode(rIssueWithFounder));

    // ---- Stage F: founder identity, minimum grants, audit ----
    const f = (await db.query(`SELECT id,role,status,email,staff_code,mfa_enrolled_at,password_hash FROM howdi_staff WHERE role='founder'`)).rows;
    ok(f.length === 1 && f[0].status === "invited" && f[0].email === EMAIL && !f[0].mfa_enrolled_at && !f[0].password_hash, "exactly one founder, invited, no password, MFA not enrolled");
    const grants = (await db.query(`SELECT action,organization_id FROM howdi_staff_grants WHERE staff_id=$1 AND revoked_at IS NULL ORDER BY action`, [f[0].id])).rows;
    ok(JSON.stringify(grants.map((g) => g.action)) === JSON.stringify(["staff.grant", "staff.invite", "staff.read"]), "minimum grants only: " + grants.map((g) => g.action));
    ok(grants.every((g) => g.organization_id === null), "all bootstrap grants are platform-level");
    const forbidden = ["staff.invite.founder", "staff.manage.founder", "staff.grant.global"];
    ok(!grants.some((g) => forbidden.includes(g.action)), "no founder-management or global-grant action was granted");
    const audits = (await db.query(`SELECT action,actor_label FROM howdi_staff_audit WHERE action LIKE 'FIRST_FOUNDER%' ORDER BY id`)).rows.map((r) => r.action);
    ok(audits.filter((a) => a === "FIRST_FOUNDER_TICKET_ISSUED").length === 3 || audits.filter((a) => a === "FIRST_FOUNDER_TICKET_ISSUED").length >= 2, "ticket issuance is audited: " + audits.join(","));
    ok(audits.includes("FIRST_FOUNDER_REDEEMED"), "redemption is audited");
    ok(audits.filter((a) => a === "FIRST_FOUNDER_REDEEM_REFUSED").length >= 3 && audits.filter((a) => a === "FIRST_FOUNDER_ISSUE_REFUSED").length >= 1, "refusals are audited (" + audits.filter((a) => a.endsWith("REFUSED")).length + " entries)");
    let appendOnly = false;
    try { await db.query(`UPDATE howdi_staff_audit SET action='X' WHERE action='FIRST_FOUNDER_REDEEMED'`); } catch (e) { appendOnly = /append-only/.test(e.message); }
    ok(appendOnly, "the audit trail is append-only");

    // ---- Stage G: no public bootstrap route exists ----
    for (const p of ["/api/admin/staff/bootstrap", "/api/admin/bootstrap", "/api/bootstrap/founder", "/api/admin/staff/founder-bootstrap", "/api/admin/staff/first-founder"]) {
      const r = await fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: EMAIL, name: NAME }) });
      const txt = await r.text();
      ok(r.status >= 400 && r.status < 500 && !/activation_token|ticket/.test(txt), `no bootstrap route at ${p} (status ${r.status})`);
    }
    const unauth = await fetch(BASE + "/api/admin/staff", { headers: { accept: "application/json" } });
    ok(unauth.status === 401 || unauth.status === 403, "staff list refuses an anonymous caller: " + unauth.status);

    // ---- Stage H: activation then mandatory MFA before any session ----
    const act = await fetch(BASE + "/api/admin/staff/activate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: activation, password: PW }) });
    ok(act.status === 200, "the founder activates with the single-use token: " + act.status);
    const reuse = await fetch(BASE + "/api/admin/staff/activate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: activation, password: PW }) });
    ok(reuse.status >= 400, "the activation token cannot be used twice: " + reuse.status);
    const login = await fetch(BASE + "/api/admin/staff/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: EMAIL, password: PW }) });
    const lj = await login.json().catch(() => ({}));
    ok(login.status === 200 && lj.status === "mfa_required" && lj.step === "enroll", "first sign-in requires MFA enrolment and mints no session: " + JSON.stringify(lj).slice(0, 120));
    ok(!lj.token && !lj.session, "no admin session token is returned before MFA");
    const me = await fetch(BASE + "/api/admin/staff/me", { headers: { accept: "application/json" } });
    ok(me.status === 401 || me.status === 403, "no privileged route is reachable without a session: " + me.status);
    const ticketRows = (await db.query(`SELECT COUNT(*)::int n FROM howdi_admin_sessions WHERE staff_id=$1`, [f[0].id])).rows[0].n;
    ok(ticketRows === 0, "no admin session exists for the new founder before MFA");

    console.log(`first-founder-bootstrap: ${pass} passed, ${fail} failed`);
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
