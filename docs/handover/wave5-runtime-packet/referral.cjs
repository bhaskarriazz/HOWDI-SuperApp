"use strict";

// Pure byte-pinned proposal planner. This module has no filesystem, Git, SQL,
// network or execution API. The operator must obtain individual approval before
// persisting either the planned result or its exact reversal.
const crypto = require("node:crypto");
const SOURCE_SHA = "d7062b2ac2f7e954dfea5b9845cf86241ffdd23d";
const TARGET = "backend/preview-referrals.cjs";
const BEFORE_BLOB = "5e7625f74237bcd72385a5410804cfc3e2649ab7";
const AFTER_BLOB = "71846565511aa7065ebf8a675e3fb1c7702cd03b";
const PATCH_SHA256 = "610ddd2c0f1868e43d16c4d6309846778591cf3d753722e858709fd57f6d8ae8";

function refuse(code) { throw Object.assign(new Error(code), { code }); }
function bytes(value) {
  if (typeof value === "string") return Buffer.from(value, "utf8");
  if (Buffer.isBuffer(value)) return Buffer.from(value);
  refuse("REFERRAL_BYTES_REQUIRED");
}
function blob(value) {
  const content = bytes(value);
  return crypto.createHash("sha1").update(Buffer.from("blob " + content.length + "\0"))
    .update(content).digest("hex");
}
function sourceText(value) {
  const input = bytes(value);
  const text = input.toString("utf8");
  if (!Buffer.from(text, "utf8").equals(input)) refuse("REFERRAL_SOURCE_ENCODING_INVALID");
  const withoutCrlf = text.replaceAll("\r\n", "");
  if (withoutCrlf.includes("\r") || (text.includes("\r\n") && withoutCrlf.includes("\n"))) {
    refuse("REFERRAL_SOURCE_MIXED_LINE_ENDINGS");
  }
  return { input, normalized: text.replaceAll("\r\n", "\n"), newline: text.includes("\r\n") ? "\r\n" : "\n" };
}
function parsePatch(value) {
  const patch = bytes(value);
  const hash = crypto.createHash("sha256").update(patch).digest("hex");
  if (hash !== PATCH_SHA256) refuse("REFERRAL_PATCH_HASH_MISMATCH");
  const text = patch.toString("utf8");
  if (!Buffer.from(text, "utf8").equals(patch)) refuse("REFERRAL_PATCH_ENCODING_INVALID");
  const lines = text.split("\n");
  if (lines.pop() !== "") refuse("REFERRAL_PATCH_FINAL_NEWLINE_REQUIRED");
  const headers = [
    "diff --git a/" + TARGET + " b/" + TARGET,
    "index " + BEFORE_BLOB + ".." + AFTER_BLOB + " 100644",
    "--- a/" + TARGET,
    "+++ b/" + TARGET,
  ];
  if (headers.some((expected, index) => lines[index] !== expected)) refuse("REFERRAL_PATCH_TARGET_MISMATCH");
  const header = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@ function createPreviewReferralGate\(env = process\.env\) \{$/.exec(lines[4]);
  if (!header || lines.slice(5).some(line => !/^[ +\-]/.test(line))) refuse("REFERRAL_PATCH_HUNK_INVALID");
  const body = lines.slice(5);
  const oldCount = body.filter(line => line[0] !== "+").length;
  const newCount = body.filter(line => line[0] !== "-").length;
  if (oldCount !== Number(header[2]) || newCount !== Number(header[4]) ||
      Number(header[1]) !== 19 || Number(header[3]) !== 19 || oldCount !== 9 || newCount !== 14) {
    refuse("REFERRAL_PATCH_HUNK_COUNTS_INVALID");
  }
  return { body, oldStart: Number(header[1]) - 1, newStart: Number(header[3]) - 1, hash };
}
function transform(input, patch, reverse) {
  const source = sourceText(input);
  const before = source.input;
  const wanted = reverse ? AFTER_BLOB : BEFORE_BLOB;
  if (blob(source.normalized) !== wanted) refuse(reverse ? "REFERRAL_ROLLBACK_SOURCE_DRIFT" : "REFERRAL_SOURCE_DRIFT");
  const content = source.normalized;
  const parsed = parsePatch(patch);
  const lines = content.split("\n");
  const start = reverse ? parsed.newStart : parsed.oldStart;
  const output = lines.slice(0, start);
  let cursor = start;
  for (const line of parsed.body) {
    const kind = line[0], value = line.slice(1);
    const consume = reverse ? kind !== "-" : kind !== "+";
    const emit = reverse ? kind !== "+" : kind !== "-";
    if (consume && lines[cursor++] !== value) refuse("REFERRAL_PATCH_CONTEXT_MISMATCH");
    if (emit) output.push(value);
  }
  output.push(...lines.slice(cursor));
  const normalizedAfter = output.join("\n");
  if (blob(normalizedAfter) !== (reverse ? BEFORE_BLOB : AFTER_BLOB)) refuse("REFERRAL_RESULT_BLOB_MISMATCH");
  const after = Buffer.from(normalizedAfter.replaceAll("\n", source.newline), "utf8");
  return { before, after, beforeBlob: blob(source.normalized), afterBlob: blob(normalizedAfter), patchSha: parsed.hash,
    sourceSha: SOURCE_SHA, target: TARGET, direction: reverse ? "rollback" : "apply", persisted: false };
}
function planReferral(source, patch) { return transform(source, patch, false); }
function reverseReferral(current, patch) { return transform(current, patch, true); }

module.exports = { planReferral, reverseReferral, blob, SOURCE_SHA, TARGET, BEFORE_BLOB, AFTER_BLOB, PATCH_SHA256 };
