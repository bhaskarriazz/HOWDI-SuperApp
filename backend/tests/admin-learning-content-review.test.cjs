"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { listPendingLearningContentReviews } = require("../admin-learning-content-review.cjs");
const { classify } = require("../admin-route-policy.cjs");

test("pending review projection returns only the current instructional version and safe display context", async () => {
  let sql = "";
  const pool = { async query(value) {
    sql = String(value);
    return { rows: [{
      asset_ref: "asset-internal-uuid", asset_type: "QUIZ_DRAFT", title: "Math review", language: "Telugu", status: "IN_REVIEW",
      current_version: "2", created_at: "2026-11-22T00:00:00Z", updated_at: "2026-11-22T01:00:00Z", course_title: "Foundations",
      teacher_display_name: "Teacher Example", content_text: "Question 1", generation_mode: "MANUAL_DRAFT", version_created_at: "2026-11-22T00:30:00Z",
      teacher_profile_id: "profile-uuid", howdi_id: "HOWDI-PRIVATE", email: "private@example.test", prompt_snapshot: "private prompt",
    }] };
  } };
  const items = await listPendingLearningContentReviews(pool);
  assert.match(sql, /^\s*SELECT\b/i);
  assert.match(sql, /WHERE a\.status='IN_REVIEW'/);
  assert.match(sql, /LIMIT 100/);
  assert.doesNotMatch(sql, /teacher_profile_id\s*,|u\.email|howdi_id|prompt_snapshot/i);
  assert.deepEqual(items[0], {
    asset_ref: "asset-internal-uuid", asset_type: "QUIZ_DRAFT", title: "Math review", language: "Telugu", status: "IN_REVIEW",
    current_version: 2, created_at: "2026-11-22T00:00:00Z", updated_at: "2026-11-22T01:00:00Z", course_title: "Foundations",
    teacher_display_name: "Teacher Example", content_text: "Question 1", generation_mode: "MANUAL_DRAFT", version_created_at: "2026-11-22T00:30:00Z",
  });
  const wire = JSON.stringify(items);
  for (const forbidden of ["HOWDI-PRIVATE", "private@example.test", "profile-uuid", "private prompt", "teacher_profile_id", "howdi_id"]) assert.ok(!wire.includes(forbidden));
});

test("AI Studio routes are staff and platform scoped, with read/write permission split", () => {
  const read = classify("GET", "/api/admin/learn-earn/ai-studio/review-queue");
  assert.deepEqual({ action: read.action, staffOnly: read.staffOnly, platformOnly: read.platformOnly }, { action: "learn.read", staffOnly: true, platformOnly: true });
  const write = classify("POST", "/api/admin/learn-earn/ai-studio/assets/00000000-0000-0000-0000-000000000001/review");
  assert.deepEqual({ action: write.action, staffOnly: write.staffOnly, platformOnly: write.platformOnly }, { action: "learn.manage", staffOnly: true, platformOnly: true });
});

test("review queue audits before reading and decision actor is server-derived", () => {
  const source = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const queueAt = source.indexOf('pathname==="/api/admin/learn-earn/ai-studio/review-queue"');
  const queueEnd = source.indexOf("\n            }", queueAt);
  assert.ok(queueAt >= 0 && queueEnd > queueAt);
  const queue = source.slice(queueAt, queueEnd);
  assert.ok(queue.indexOf("auditAdminSecurity") < queue.indexOf("listPendingLearningContentReviews"));
  assert.match(queue, /required:true/);
  assert.match(queue, /sendJSON\(res,503/);

  const reviewAt = source.indexOf("const aiAdminReviewMatch=");
  const reviewEnd = source.indexOf("// ============================================================", reviewAt);
  assert.ok(reviewAt >= 0 && reviewEnd > reviewAt);
  const review = source.slice(reviewAt, reviewEnd);
  assert.match(review, /reviewer=admServerActor\(req\.adminSession\)/);
  assert.doesNotMatch(review, /body\.reviewer/);
  assert.match(review, /ADMIN_LEARNING_CONTENT_REVIEW_DECISION/);
  assert.match(review, /required:true/);
  assert.match(review, /asset:\{id:updated\.id,status:updated\.status,current_version:updated\.current_version\}/);
});

test("Admin exposes the review screen as a distinct Learn route", () => {
  const app = fs.readFileSync(path.join(__dirname, "../../apps/admin/src/App.jsx"), "utf8");
  const screen = fs.readFileSync(path.join(__dirname, "../../apps/admin/src/screens/LearningContentReview.jsx"), "utf8");
  assert.match(app, /"x\/learn-review": \{ label: "Learning content review", need: "learn\.read", C: LearningContentReview/);
  assert.match(app, /nav\("x\/learn-review", "Learning content review"\)/);
  assert.match(screen, /\/api\/admin\/learn-earn\/ai-studio\/review-queue/);
  assert.match(screen, /holds\(grants, "learn\.manage"\)/);
  assert.match(screen, /Approval does not activate learner visibility/);
});
