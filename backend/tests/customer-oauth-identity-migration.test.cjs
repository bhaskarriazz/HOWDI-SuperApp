"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const migrations = path.join(__dirname, "..", "migrations");
const up = fs.readFileSync(path.join(migrations, "0045_customer_auth_identities.up.sql"), "utf8");
const down = fs.readFileSync(path.join(migrations, "0045_customer_auth_identities.down.sql"), "utf8");

test("0045 is the next unused migration after 0044 and does not replace 0036", () => {
  const names = fs.readdirSync(migrations);
  assert.ok(names.includes("0044_connect_repost_feed_rows.up.sql"));
  assert.deepEqual(names.filter((n) => n.startsWith("0045_")).sort(), [
    "0045_customer_auth_identities.down.sql",
    "0045_customer_auth_identities.up.sql",
  ]);
  assert.match(up, /customer_auth_identities/);
  assert.match(up, /0036 remains on HOLD/);
  assert.ok(names.includes("0036_referral_schema_bootstrap.up.sql"));
});

test("provider table stores only verified provider identity and references existing HOWDI user", () => {
  assert.match(up, /user_id BIGINT NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(up, /provider = 'google'/);
  assert.match(up, /issuer = 'https:\/\/accounts\.google\.com'/);
  assert.match(up, /UNIQUE \(provider, issuer, subject\)/);
  assert.match(up, /UNIQUE \(user_id, provider, issuer\)/);
  assert.doesNotMatch(up, /email|token|password/i);
});

test("migration revokes public access and grants only verified runtime operations", () => {
  assert.match(up, /REVOKE ALL ON TABLE customer_auth_identities FROM PUBLIC/);
  assert.match(up, /REVOKE ALL ON SEQUENCE customer_auth_identities_id_seq FROM PUBLIC/);
  assert.match(up, /GRANT SELECT, INSERT ON TABLE customer_auth_identities TO howdi_b0_runtime/);
  assert.match(up, /GRANT USAGE ON SEQUENCE customer_auth_identities_id_seq TO howdi_b0_runtime/);
  assert.match(up, /GRANT INSERT ON TABLE user_security_events TO howdi_b0_runtime/);
  assert.match(up, /GRANT USAGE ON SEQUENCE user_security_events_id_seq TO howdi_b0_runtime/);
  assert.doesNotMatch(up, /GRANT (?:UPDATE|DELETE|ALL)/i);
});

test("rollback refuses to destroy existing provider links", () => {
  assert.match(down, /IF EXISTS \(SELECT 1 FROM customer_auth_identities LIMIT 1\)/);
  assert.match(down, /Refusing to drop customer_auth_identities/);
  assert.match(down, /DROP TABLE customer_auth_identities/);
});
