"use strict";

// A pure planner for one pinned HBA policy. No filesystem, process, SQL or network operations.
// The two rules intentionally add two authenticated paths to NEW disposable databases.
// They do not change decisions for other database/user/address combinations.
const crypto = require("node:crypto");
const net = require("node:net");

const BEFORE_SHA256 = "366b25f6b0db5253144c5aa06c98ce3bce594d193a0cdd253426d9c7173bda4a";
const AFTER_SHA256 = "028a5c3e00dbfd592810d258403b7fdcdbc463fc5d3455e7c6341e2bd03e35bb";
const CUSTOMER_DATABASE = "cw2_q004_wave5_20261115_preview";
const ORG_DATABASE = "cw2_q004_wave5_org_20261115_preview";
const ADDED_RULES = Object.freeze([
  `host ${CUSTOMER_DATABASE} howdi_b0_runtime 127.0.0.1/32 scram-sha-256`,
  `host ${ORG_DATABASE} howdi_app 127.0.0.1/32 scram-sha-256`,
]);
const REJECT = "host all all 127.0.0.1/32 reject\n";
const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
function refuse(code) { throw Object.assign(new Error(code), { code }); }
function bytes(value) { if (!Buffer.isBuffer(value)) refuse("HBA_BUFFER_REQUIRED"); return value; }

// Parsing is deliberately limited to the exact simple syntax present in the pinned policy.
// Hostnames, groups, regexes, options, include files, alternate CIDRs and auth methods are refused.
function parse(bytesValue) {
  return bytesValue.toString("utf8").split("\n").filter((s) => s && !s.startsWith("#")).map((line) => {
    const columns = line.split(" ");
    if (columns.length !== 5 || columns.some((s) => !s)) refuse("HBA_UNSUPPORTED_SYNTAX");
    const [type, database, role, cidr, method] = columns;
    if (type !== "host" || !["127.0.0.1/32", "::1/128"].includes(cidr) ||
        !["scram-sha-256", "reject"].includes(method) ||
        !["all", "replication", "howdi_b0_preview", CUSTOMER_DATABASE, ORG_DATABASE].includes(database) ||
        !["all", "howdi_q004_restore_operator", "howdi_b0_runtime", "howdi_app"].includes(role))
      refuse("HBA_UNSUPPORTED_POLICY");
    return Object.freeze({ type, database, role, cidr, method, line });
  });
}

function planHba(originalBefore) {
  bytes(originalBefore);
  const beforeHash = hash(originalBefore);
  if (beforeHash !== BEFORE_SHA256) refuse("HBA_BEFORE_STATE_DRIFT");
  const source = originalBefore.toString("utf8");
  if (source.split(REJECT).length !== 2 || ADDED_RULES.some((rule) => source.includes(rule)))
    refuse("HBA_INSERTION_BOUNDARY_MISMATCH");
  const oldRules = parse(originalBefore);
  if (oldRules.length !== 6) refuse("HBA_BASELINE_RULE_COUNT_MISMATCH");
  const after = Buffer.from(source.replace(REJECT, ADDED_RULES.join("\n") + "\n" + REJECT), "utf8");
  const afterHash = hash(after);
  if (afterHash !== AFTER_SHA256) refuse("HBA_AFTER_STATE_MISMATCH");
  const newRules = parse(after);
  if (newRules.length !== oldRules.length + 2 ||
      newRules.filter((rule) => !ADDED_RULES.includes(rule.line)).map((rule) => rule.line).join("\n") !==
        oldRules.map((rule) => rule.line).join("\n")) refuse("HBA_EXISTING_POLICY_CHANGED");
  return {
    beforeHash, afterHash, before: Buffer.from(originalBefore), after,
    addedRules: [...ADDED_RULES],
    intentionalAccessDelta: "Two exact new disposable database/user pairs at IPv4 loopback, still requiring SCRAM authentication",
  };
}

function rollbackHba(currentAfter, originalBefore) {
  bytes(currentAfter); bytes(originalBefore);
  const planned = planHba(originalBefore);
  if (hash(currentAfter) !== planned.afterHash || !currentAfter.equals(planned.after))
    refuse("HBA_ROLLBACK_AFTER_STATE_DRIFT");
  return Buffer.from(planned.before);
}

// Representative first-match evidence, not a replacement for PostgreSQL's own parser or
// authorized post-apply connection probes. The hashes restrict evaluation to the reviewed pair.
function evaluatePolicy(policy, request) {
  bytes(policy);
  if (![BEFORE_SHA256, AFTER_SHA256].includes(hash(policy))) refuse("HBA_UNREVIEWED_POLICY");
  if (!request || typeof request.database !== "string" || typeof request.role !== "string" ||
      !["string"].includes(typeof request.address) || !net.isIP(request.address) ||
      (request.replication !== undefined && typeof request.replication !== "boolean"))
    refuse("HBA_INVALID_PROBE");
  for (const rule of parse(policy)) {
    const databaseMatch = request.replication === true
      ? rule.database === "replication"
      : rule.database === "all" || (rule.database !== "replication" && rule.database === request.database);
    const roleMatch = rule.role === "all" || rule.role === request.role;
    const addressMatch = rule.cidr === "127.0.0.1/32"
      ? request.address === "127.0.0.1"
      : request.address === "::1" || request.address === "0:0:0:0:0:0:0:1";
    if (databaseMatch && roleMatch && addressMatch) return { method: rule.method, rule: rule.line };
  }
  return { method: "reject", rule: null };
}

module.exports = { planHba, rollbackHba, evaluatePolicy, BEFORE_SHA256, AFTER_SHA256, ADDED_RULES,
  CUSTOMER_DATABASE, ORG_DATABASE };
