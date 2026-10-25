#!/usr/bin/env node
// Operator CLI for the one-time first-Founder bootstrap. Local use only; see first-founder-bootstrap.cjs.
//
//   Set HOWDI_BOOTSTRAP_ENABLED=1, HOWDI_BOOTSTRAP_ENVIRONMENT=<unique local environment label>,
//   HOWDI_BOOTSTRAP_OPERATOR_AUTH_KEY=<32-byte hex/base64 secret>, and a loopback DATABASE_URL.
//   With HOWDI_BOOTSTRAP_OPERATOR_AUTH_KEY and HOWDI_BOOTSTRAP_ENVIRONMENT configured, generate a
//   5-minute, single-use credential (for issue, bound to the email):
//     node scripts/first-founder-bootstrap.cjs authorize --action issue --email <e> --operator <label>
//   Then provide that credential on stdin (not in argv/history):
//     node scripts/first-founder-bootstrap.cjs issue --email <e> --name "<name>" --operator <label> \
//       --confirm "AUTHORISE FIRST FOUNDER <e>" < credential.txt
//
//   authorize --action redeem --operator <label> < ticket.txt  (credential is bound to this ticket)
//   redeem --operator <label> < redeem-input.txt (credential on first line, ticket on second)
//
// Credentials and tokens are accepted only on stdin and shown once on stdout. They are never written to logs or audits.

const path = require("path");
const { Pool } = require("pg");
const { issueTicket, redeemTicket, issueOperatorCredential, CONFIRM_PHRASE } = require(path.join(__dirname, "..", "first-founder-bootstrap.cjs"));

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function readStdinLines() {
  if (process.stdin.isTTY) return "";
  let s = "";
  for await (const chunk of process.stdin) s += chunk;
  return s.trim().split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
}

(async () => {
  const cmd = process.argv[2];
  const databaseUrl = process.env.DATABASE_URL || "";
  if (!["authorize", "issue", "redeem"].includes(cmd)) {
    console.error("usage: first-founder-bootstrap.cjs authorize|issue|redeem (see header)");
    process.exit(64);
  }
  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  try {
    if (cmd === "authorize") {
      const action = arg("action"), operator = arg("operator");
      const target = action === "issue" ? arg("email") : action === "redeem" ? (await readStdinLines())[0] : null;
      if (action === "redeem" && !target) throw Object.assign(new Error("Ticket required on stdin."), { refusal: true, code: "TICKET_INVALID" });
      if (action === "issue" && !target) throw Object.assign(new Error("Issue authorization must name the recipient email."), { refusal: true, code: "INVALID_INPUT" });
      const out = await issueOperatorCredential(pool, { env: process.env, databaseUrl, operator, action, target });
      console.log("ONE-TIME OPERATOR AUTHORIZATION (shown once; expires at " + out.expires_at + "):");
      console.log(out.credential);
    } else if (cmd === "issue") {
      const email = arg("email"), name = arg("name"), operator = arg("operator"), confirm = arg("confirm");
      const [credential] = await readStdinLines();
      const out = await issueTicket(pool, { env: process.env, databaseUrl, email, displayName: name, operator, confirm, credential });
      console.log("FIRST-FOUNDER TICKET (shown once; valid until " + new Date(out.expires_at).toISOString() + "):");
      console.log(out.ticket);
      console.log("Next: run 'redeem' with this ticket on stdin within the validity window.");
    } else {
      const [credential, ticket] = await readStdinLines();
      const out = await redeemTicket(pool, { env: process.env, databaseUrl, ticket, operator: arg("operator"), credential });
      console.log("FOUNDER IDENTITY CREATED (invited): staff_code=" + out.staff_code + " staff_id=" + out.staff_id);
      console.log("ACTIVATION TOKEN (shown once; expires in " + out.expires_in_hours + "h):");
      console.log(out.activation_token);
      console.log("Minimum grants: " + out.grants.join(", "));
      console.log("The founder sets a password via the activation route, then enrols MFA at first sign-in.");
    }
    process.exitCode = 0;
  } catch (e) {
    console.error(e.refusal ? `REFUSED [${e.code}]: ${e.message}` : `ERROR: ${e.message}`);
    process.exitCode = e.refusal ? 3 : 1;
  } finally {
    await pool.end().catch(() => {});
  }
})();

module.exports = { CONFIRM_PHRASE };
