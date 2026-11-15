"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { planHba, rollbackHba, evaluatePolicy, BEFORE_SHA256, AFTER_SHA256, ADDED_RULES,
  CUSTOMER_DATABASE, ORG_DATABASE } = require("./hba.cjs");

// Credential-free exact review fixture. These bytes are not read from or written to a running cluster.
const before = () => Buffer.from([
  "# Isolated recovery quarantine. Operator only; all app identities rejected.",
  "host all howdi_q004_restore_operator 127.0.0.1/32 scram-sha-256",
  "host howdi_b0_preview howdi_b0_runtime 127.0.0.1/32 scram-sha-256",
  "host all all 127.0.0.1/32 reject",
  "host replication all 127.0.0.1/32 reject",
  "host all all ::1/128 reject",
  "host replication all ::1/128 reject", "",
].join("\n"), "utf8");
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const changed = (edit) => Buffer.from(edit(before().toString("utf8")), "utf8");

test("the plan preserves all original bytes and adds only two exact SCRAM loopback rules", () => {
  const input = before(); const original = Buffer.from(input); const plan = planHba(input);
  assert.equal(sha(input), BEFORE_SHA256); assert.equal(plan.beforeHash, BEFORE_SHA256);
  assert.equal(plan.afterHash, AFTER_SHA256); assert.deepEqual(input, original);
  assert.deepEqual(plan.addedRules, [...ADDED_RULES]);
  assert.deepEqual(Buffer.from(plan.after.toString("utf8").replace(ADDED_RULES.join("\n") + "\n", "")), original);
  const rules = plan.after.toString("utf8").split("\n");
  assert.ok(rules.indexOf(ADDED_RULES[1]) < rules.indexOf("host all all 127.0.0.1/32 reject"));
  assert.equal(rules.filter((line) => ADDED_RULES.includes(line)).length, 2);
});

test("representative policy partition changes only the two intended new database/user pairs", () => {
  const baseline = before(); const after = planHba(baseline).after;
  const databases = ["howdi_b0_preview", "howdi_org_q004_preview", CUSTOMER_DATABASE, ORG_DATABASE, "other_db", "replication"];
  const roles = ["howdi_b0_runtime", "howdi_app", "howdi_q004_restore_operator", "other_user"];
  const addresses = ["127.0.0.1", "127.0.0.2", "192.0.2.1", "::1", "0:0:0:0:0:0:0:1", "2001:db8::1"];
  const deltas = []; let probes = 0;
  for (const database of databases) for (const role of roles) for (const address of addresses) {
    const request = { database, role, address, replication: database === "replication" };
    const old = evaluatePolicy(baseline, request).method;
    const next = evaluatePolicy(after, request).method;
    probes++;
    if (old !== next) deltas.push({ database, role, address, old, next });
  }
  assert.equal(probes, 144);
  assert.deepEqual(deltas, [
    { database: CUSTOMER_DATABASE, role: "howdi_b0_runtime", address: "127.0.0.1", old: "reject", next: "scram-sha-256" },
    { database: ORG_DATABASE, role: "howdi_app", address: "127.0.0.1", old: "reject", next: "scram-sha-256" },
  ]);
});

test("crossed runtime roles, other databases, remote addresses and replication stay denied", () => {
  const after = planHba(before()).after;
  for (const request of [
    { database: CUSTOMER_DATABASE, role: "howdi_app", address: "127.0.0.1" },
    { database: ORG_DATABASE, role: "howdi_b0_runtime", address: "127.0.0.1" },
    { database: "other_db", role: "howdi_app", address: "127.0.0.1" },
    { database: ORG_DATABASE, role: "howdi_app", address: "127.0.0.2" },
    { database: CUSTOMER_DATABASE, role: "howdi_b0_runtime", address: "192.0.2.1" },
    { database: ORG_DATABASE, role: "howdi_app", address: "::1" },
    { database: CUSTOMER_DATABASE, role: "howdi_b0_runtime", address: "2001:db8::1" },
    { database: "replication", role: "howdi_q004_restore_operator", address: "127.0.0.1", replication: true },
  ]) assert.equal(evaluatePolicy(after, request).method, "reject");
});

test("rollback returns the exact before bytes and never changes caller buffers", () => {
  const original = before(); const after = planHba(original).after; const saved = Buffer.from(after);
  const recovered = rollbackHba(after, original);
  assert.deepEqual(recovered, original); assert.equal(sha(recovered), BEFORE_SHA256);
  assert.deepEqual(after, saved);
  recovered[0] = 0; assert.notEqual(original[0], 0);
});

test("baseline changes, CRLF conversion, duplicate rules and unknown includes fail closed", () => {
  for (const value of [
    changed((s) => s.replace("Operator only", "Changed policy")),
    changed((s) => s.replaceAll("\n", "\r\n")),
    changed((s) => ADDED_RULES[0] + "\n" + s),
    changed((s) => s + "include extra.conf\n"),
    Buffer.from("host all all 0.0.0.0/0 trust\n"),
  ]) assert.throws(() => planHba(value), (e) => e.code === "HBA_BEFORE_STATE_DRIFT");
  assert.throws(() => planHba(planHba(before()).after), (e) => e.code === "HBA_BEFORE_STATE_DRIFT");
});

test("CIDR widening, authentication weakening and group/wildcard changes are refused", () => {
  for (const edit of [
    (s) => s.replace("127.0.0.1/32", "127.0.0.0/8"),
    (s) => s.replace("scram-sha-256", "trust"),
    (s) => s.replace("howdi_b0_runtime", "+howdi_b0_runtime"),
    (s) => s.replace("howdi_b0_preview", "all"),
    (s) => s.replace("host all all 127.0.0.1/32 reject", "host all all 127.0.0.1/32 scram-sha-256"),
  ]) assert.throws(() => planHba(changed(edit)), (e) => e.code === "HBA_BEFORE_STATE_DRIFT");
});

test("rollback refuses unexpected additional changes or an unpinned backup", () => {
  const original = before(); const after = planHba(original).after;
  assert.throws(() => rollbackHba(Buffer.concat([after, Buffer.from("# new change\n")]), original),
    (e) => e.code === "HBA_ROLLBACK_AFTER_STATE_DRIFT");
  assert.throws(() => rollbackHba(Buffer.from(after.toString().replace("scram-sha-256", "trust")), original),
    (e) => e.code === "HBA_ROLLBACK_AFTER_STATE_DRIFT");
  assert.throws(() => rollbackHba(after, changed((s) => s + "\n")), (e) => e.code === "HBA_BEFORE_STATE_DRIFT");
  assert.throws(() => rollbackHba(original, original), (e) => e.code === "HBA_ROLLBACK_AFTER_STATE_DRIFT");
});

test("evaluation refuses unknown policy bytes, malformed requests and non-IP addresses", () => {
  assert.throws(() => evaluatePolicy(Buffer.from("host all all 127.0.0.1/32 trust\n"), {}),
    (e) => e.code === "HBA_UNREVIEWED_POLICY");
  for (const request of [null, {}, { database: CUSTOMER_DATABASE, role: "howdi_b0_runtime", address: "localhost" },
    { database: CUSTOMER_DATABASE, role: "howdi_b0_runtime", address: "127.0.0.1", replication: "yes" }])
    assert.throws(() => evaluatePolicy(before(), request), (e) => e.code === "HBA_INVALID_PROBE");
  assert.throws(() => planHba("not bytes"), (e) => e.code === "HBA_BUFFER_REQUIRED");
});
