#!/usr/bin/env node
// Operator CLI for the one-time first-Founder bootstrap. Local use only; see first-founder-bootstrap.cjs.
//
//   HOWDI_BOOTSTRAP_ENABLED=1 DATABASE_URL=postgres://...@127.0.0.1:.../db \
//     node scripts/first-founder-bootstrap.cjs issue --email <e> --name "<name>" --operator <label> \
//       --confirm "AUTHORISE FIRST FOUNDER <e>"
//
//   HOWDI_BOOTSTRAP_ENABLED=1 DATABASE_URL=... node scripts/first-founder-bootstrap.cjs redeem --operator <label>
//     (the ticket is read from stdin, never from an argument, so it stays out of shell history)
//
// Secrets (ticket, activation token) are printed to stdout once and never logged or stored in plain text.

const path = require("path");
const { Pool } = require("pg");
const { issueTicket, redeemTicket, CONFIRM_PHRASE } = require(path.join(__dirname, "..", "first-founder-bootstrap.cjs"));

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function readStdin() {
  if (process.stdin.isTTY) return "";
  let s = "";
  for await (const chunk of process.stdin) s += chunk;
  return s.trim().split(/\s+/)[0] || "";
}

(async () => {
  const cmd = process.argv[2];
  const databaseUrl = process.env.DATABASE_URL || "";
  if (!["issue", "redeem"].includes(cmd)) {
    console.error("usage: first-founder-bootstrap.cjs issue|redeem (see header)");
    process.exit(64);
  }
  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  try {
    if (cmd === "issue") {
      const email = arg("email"), name = arg("name"), operator = arg("operator"), confirm = arg("confirm");
      const out = await issueTicket(pool, { env: process.env, databaseUrl, email, displayName: name, operator, confirm });
      console.log("FIRST-FOUNDER TICKET (shown once; valid until " + new Date(out.expires_at).toISOString() + "):");
      console.log(out.ticket);
      console.log("Next: run 'redeem' with this ticket on stdin within the validity window.");
    } else {
      const ticket = await readStdin();
      const out = await redeemTicket(pool, { env: process.env, databaseUrl, ticket, operator: arg("operator") });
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
