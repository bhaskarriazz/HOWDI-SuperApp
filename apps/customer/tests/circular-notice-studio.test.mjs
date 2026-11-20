import test from "node:test";
import assert from "node:assert/strict";
import {
  serializeCircularDraft, deserializeCircularDraft, renderCircularDocument,
  exportCircularDocument, exportCircularWebP,
} from "../src/v8/zen/learn/circularNoticeCore.js";

const scope = { sessionBoundary: "session-a", spaceCode: "school-a" };
const org = { spaceCode: "school-a", name: "Example School", affiliation: "Board" };
const draft = {
  title: "Meeting", body: "First line\nSecond line", audience: "guardians",
  issueDate: "2026-11-13", refNumber: "REF-1", signatory: "Principal",
};
const saved = () => serializeCircularDraft(scope, draft);

test("drafts round-trip, remain editable, and discard untrusted institution and badge fields", () => {
  const raw = serializeCircularDraft(scope, { ...draft, isVerified: true, seal: "invented" });
  assert.deepEqual(deserializeCircularDraft(scope, raw), draft);
  const edited = { ...deserializeCircularDraft(scope, raw), body: "Revised" };
  assert.equal(deserializeCircularDraft(scope, serializeCircularDraft(scope, edited)).body, "Revised");
  assert.doesNotMatch(raw, /isVerified|seal|Example School/);
});

test("different school or session and malformed data fail closed", () => {
  assert.throws(() => deserializeCircularDraft({ ...scope, spaceCode: "school-b" }, saved()), /different/);
  assert.throws(() => deserializeCircularDraft({ ...scope, sessionBoundary: "session-b" }, saved()), /different/);
  assert.throws(() => serializeCircularDraft({ ...scope, sessionBoundary: "" }, draft), /active session/);
  assert.throws(() => deserializeCircularDraft(scope, "{"), /Invalid/);
  assert.throws(() => deserializeCircularDraft(scope, JSON.stringify({ version: 2, scope, draft })), /different/);
  assert.throws(() => renderCircularDocument(scope, { ...org, spaceCode: "school-b" }, saved()), /does not match/);
  assert.throws(() => renderCircularDocument({ ...scope, spaceCode: "school-b" }, { ...org, spaceCode: "school-b" }, saved()), /different/);
});

test("validation permits unfinished drafts but blocks invalid or incomplete exports", () => {
  assert.equal(deserializeCircularDraft(scope, serializeCircularDraft(scope, {})).title, "");
  assert.throws(() => serializeCircularDraft(scope, { ...draft, issueDate: "2026-02-30" }), /date/);
  assert.throws(() => serializeCircularDraft(scope, { ...draft, audience: "everyone" }), /audience/);
  assert.throws(() => serializeCircularDraft(scope, { ...draft, body: "x".repeat(4001) }), /body/);
  assert.throws(() => renderCircularDocument(scope, org, serializeCircularDraft(scope, { ...draft, signatory: "" })), /Complete/);
});

test("printable document escapes untrusted content, has no external resources, and exports an HTML blob", async () => {
  const input = serializeCircularDraft(scope, { ...draft, body: "<script>alert('x')</script>\n& text" });
  const html = renderCircularDocument(scope, { ...org, name: "A & B" }, input);
  assert.match(html, /A &amp; B/);
  assert.match(html, /&lt;script&gt;alert\(&#39;x&#39;\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>|school-a|session-a|verified|seal/i);
  assert.match(html, /@page/);
  const blob = exportCircularDocument(scope, { ...org, name: "A & B" }, input);
  assert.match(blob.type, /^text\/html/);
  assert.equal(await blob.text(), html);
});

function fakeCanvas(result = new Blob(["webp"], { type: "image/webp" })) {
  const calls = [];
  const ctx = {
    fillRect: (...args) => calls.push(["fillRect", ...args]),
    fillText: (...args) => calls.push(["fillText", ...args]),
    measureText: (s) => ({ width: [...s].length * 20 }),
  };
  return {
    calls, width: 0, height: 0, getContext: () => ctx,
    toBlob: (callback, type, quality) => { calls.push(["toBlob", type, quality]); callback(result); },
  };
}

test("image rendering includes all fields and exports WebP with bounded dimensions and cleanup", async () => {
  const canvas = fakeCanvas();
  const blob = await exportCircularWebP(scope, org, saved(), () => canvas);
  assert.equal(blob.type, "image/webp");
  assert.deepEqual(canvas.calls[0], ["fillRect", 0, 0, 1080, 1350]);
  assert.deepEqual(canvas.calls.at(-1), ["toBlob", "image/webp", 0.85]);
  const text = canvas.calls.filter((call) => call[0] === "fillText").map((call) => call[1]).join(" ");
  for (const part of ["Example School", "Board", "Meeting", "First line", "Second line", "REF-1", "2026-11-13", "Guardians", "Principal"]) assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /verified|seal/i);
  assert.equal(canvas.width, 0);
  assert.equal(canvas.height, 0);
});

test("image export reports overflow or unsupported encoding rather than clipping or substituting formats", async () => {
  const canvas = fakeCanvas();
  await assert.rejects(exportCircularWebP(scope, org, serializeCircularDraft(scope, { ...draft, body: "x".repeat(4000) }), () => canvas), /too long/);
  assert.equal(canvas.width, 0);
  const unsupported = fakeCanvas(new Blob(["png"], { type: "image/png" }));
  await assert.rejects(exportCircularWebP(scope, org, saved(), () => unsupported), /WebP export failed/);
  assert.equal(unsupported.height, 0);
});
