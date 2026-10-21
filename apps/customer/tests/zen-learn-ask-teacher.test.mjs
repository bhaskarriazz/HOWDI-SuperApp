import test from "node:test"; import assert from "node:assert/strict";
import { materialsOf, teacherHandle, questionBody, sendErrorText, sendQuestion } from "../src/v8/zen/learn/askTeacher.mjs";
test("materials come only from the course", () => {
  assert.deepEqual(materialsOf({ materials: ["Hook", { name: "Yarn" }, "", 5, null] }), ["Hook", "Yarn"]);
  assert.deepEqual(materialsOf({}), []); assert.deepEqual(materialsOf(null), []);
});
test("teacher handle: none for HOWDI courses or bad handles", () => {
  assert.equal(teacherHandle({ by_howdi: true, teacher: { public_username: "asha" } }), null);
  assert.equal(teacherHandle({ teacher: { public_username: "a/../b" } }), null);
  assert.equal(teacherHandle({ teacher: { public_username: "asha_k" } }), "asha_k");
});
test("question body trims, caps and adds lesson context; empty is null", () => {
  assert.equal(questionBody("  ", {}, {}), null);
  assert.equal(questionBody("Why?", { number: 2, title: "Loops" }, { title: "Crochet" }).messageText, "Why?\n\n(Course: Crochet · Lesson 2: Loops)");
  assert.equal(questionBody("x".repeat(900), null, null).messageText.length, 600);
});
test("errors are honest", () => {
  assert.match(sendErrorText({ status: 401 }), /Sign in/); assert.match(sendErrorText({ status: 403 }), /isn't accepting/); assert.match(sendErrorText({}), /didn't send/);
});
test("sendQuestion starts then sends; failure on start sends nothing", async () => {
  const calls = []; const api = async (p, o) => { calls.push(p); return p.endsWith("/start") ? { conversation_id: "c1" } : {}; };
  assert.equal(await sendQuestion(api, "asha", { messageText: "hi" }), "c1");
  assert.deepEqual(calls, ["/api/connect/conversations/username/asha/start", "/api/connect/conversations/c1/messages"]);
  const bad = []; await assert.rejects(sendQuestion(async (p) => { bad.push(p); throw { status: 403 }; }, "asha", { messageText: "x" }));
  assert.equal(bad.length, 1);
});
