// C06 upload helpers (vibeUpload.js). Pure: no network, no DOM.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { ACCEPT, ALLOWED_TYPES, LIMITS, classifyUploadError, dataUrlBytes, fileFingerprint, nextStep, progressAnnouncement, retryLabel, reusableMedia, stoppedText, validateMedia } from "../src/v8/connect/vibeUpload.js";

const MB = 1024 * 1024;
const photo = { name: "a.jpg", type: "image/jpeg", size: 2 * MB, dataUrl: "data:image/jpeg;base64,AAAA" };

test("limits and types mirror the backend (8 MB media, 4 MB cover, six mime types)", () => {
  assert.equal(LIMITS.media, 8 * MB); assert.equal(LIMITS.cover, 4 * MB);
  assert.deepEqual([...ALLOWED_TYPES], ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"]);
  assert.equal(ACCEPT, "image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime", "same string the file input uses today");
  const server = fs.readFileSync(new URL("../../../backend/server.js", import.meta.url), "utf8");
  assert.match(server, /const allowed=\["image\/jpeg","image\/png","image\/webp","video\/mp4","video\/webm","video\/quicktime"\]/);
  assert.match(server, /kind==="cover"\?4\*1024\*1024:8\*1024\*1024/);
});

test("validateMedia: type, size, empty, offline, and exactly-at-limit", () => {
  assert.deepEqual(validateMedia(photo), { ok: true });
  assert.equal(validateMedia(null).code, "NO_FILE");
  assert.equal(validateMedia({ ...photo, type: "application/pdf" }).code, "BAD_TYPE");
  assert.equal(validateMedia({ ...photo, type: "IMAGE/PNG" }).ok, true, "type check is case-insensitive");
  assert.equal(validateMedia({ ...photo, size: 8 * MB }).ok, true, "8 MB exactly is allowed");
  const big = validateMedia({ ...photo, size: 8 * MB + 1 });
  assert.equal(big.code, "TOO_LARGE"); assert.match(big.message, /over 8 MB/);
  assert.equal(validateMedia({ ...photo, size: 4 * MB + 1 }, { kind: "cover" }).code, "TOO_LARGE");
  assert.equal(validateMedia({ ...photo, size: 0, dataUrl: "" }).code, "EMPTY");
  assert.equal(validateMedia(photo, { online: false }).code, "OFFLINE");
  assert.equal(validateMedia({ ...photo, size: 9 * MB }, { online: false }).code, "TOO_LARGE", "a file problem is reported before connectivity");
  assert.equal(validateMedia(photo, { online: true }).ok, true);
});

test("dataUrlBytes decodes the base64 length when a file has no size", () => {
  assert.equal(dataUrlBytes("data:image/png;base64,AAAA"), 3);
  assert.equal(dataUrlBytes("data:image/png;base64,AAA="), 2);
  assert.equal(dataUrlBytes("data:image/png;base64,AA=="), 1);
  assert.equal(dataUrlBytes("nope"), 0);
  assert.equal(validateMedia({ type: "image/png", dataUrl: `data:image/png;base64,${"A".repeat(4 * MB * 3)}` }).code, "TOO_LARGE");
});

test("classifyUploadError matches the component's rules and gives friendly words", () => {
  const e = (props) => Object.assign(new Error(props.message || "x"), props);
  assert.deepEqual(classifyUploadError(e({ status: 401 })), { code: "AUTH", message: "Please sign in again to post your Vibe.", retryable: false, keepDraft: false, needsLogin: true });
  for (const err of [e({ network: true, message: "network" }), e({ status: 0 }), e({ status: 500 }), e({ status: 503 })]) {
    const c = classifyUploadError(err); assert.equal(c.keepDraft, true); assert.equal(c.retryable, true, JSON.stringify(err.message)); assert.equal(c.needsLogin, false);
  }
  assert.equal(classifyUploadError(e({ network: true, timeout: true })).code, "TIMEOUT");
  assert.equal(classifyUploadError(e({ network: true })).code, "NETWORK");
  const big = classifyUploadError(e({ status: 400, message: "Vibe media must be 8 MB or smaller in this build" }));
  assert.equal(big.code, "TOO_LARGE"); assert.equal(big.keepDraft, false); assert.equal(big.retryable, false);
  assert.equal(classifyUploadError(e({ status: 413 })).code, "TOO_LARGE");
  assert.equal(classifyUploadError(e({ status: 400, message: "Vibe media must be JPG, PNG, WEBP, MP4, WEBM or MOV" })).code, "BAD_TYPE");
  assert.equal(classifyUploadError(e({ status: 400, message: "Invalid Vibe media file" })).code, "BAD_TYPE");
  assert.equal(classifyUploadError(e({ status: 400, message: "Choose a photo or video first" })).code, "NO_FILE");
  assert.equal(classifyUploadError(e({ status: 429 })).code, "BUSY");
  const other = classifyUploadError(e({ status: 400, message: "Caption is too long" }));
  assert.equal(other.code, "REJECTED"); assert.equal(other.message, "Caption is too long"); assert.equal(other.retryable, false);
  assert.equal(classifyUploadError(e({ status: 500 }), { online: false }).code, "OFFLINE");
  assert.equal(classifyUploadError(undefined).code, "SERVER", "an unknown throw never crashes the screen");
  for (const c of ["AUTH", "OFFLINE"]) assert.ok(classifyUploadError(e({ status: c === "AUTH" ? 401 : 500 }), { online: c === "AUTH" ? undefined : false }).message.length > 10);
});

test("uploaded media is reused only for the same file, and decides the next step", () => {
  const up = { url: "https://x/media/vibes/u/1.jpg", type: "image", mimeType: "image/jpeg", fileSizeBytes: 2 * MB };
  const fp = fileFingerprint(photo);
  assert.equal(reusableMedia(up, fp, photo), up);
  assert.equal(reusableMedia(up, fp, { ...photo, dataUrl: "data:image/jpeg;base64,BBBBBB" }), null, "a different file is uploaded again");
  assert.equal(reusableMedia(up, fp, { ...photo, name: "b.jpg" }), null);
  assert.equal(reusableMedia(null, fp, photo), null);
  assert.equal(reusableMedia({ url: "" }, fp, photo), null);
  assert.equal(reusableMedia(up, "", photo), null);
  assert.equal(reusableMedia(up, fp, null), null);
  assert.equal(nextStep({}), "upload");
  assert.equal(nextStep({ uploaded: up }), "create");
  assert.equal(nextStep({ uploaded: up, vibe: {} }), "create");
  assert.equal(nextStep({ uploaded: up, vibe: { id: "v1" } }), "publish");
  assert.equal(nextStep(), "upload");
});

test("an interrupted screen tells the truth about where it stopped", () => {
  assert.equal(stoppedText(42, "upload", true), "Stopped at 42% · draft kept on this device");
  assert.equal(stoppedText(100, "upload", false), "Stopped at 99% · keep this page open to retry", "an upload that did not finish is never shown as 100%");
  assert.match(stoppedText(100, "create", true), /^Your file is uploaded\. Stopped while saving your Vibe/);
  assert.match(stoppedText(100, "publish", false), /posting your Vibe · keep this page open to retry$/);
});

test("Retry versus Resume: restart-only unless the server proves durable sessions", () => {
  assert.equal(retryLabel(), "Retry upload");
  assert.equal(retryLabel({ capabilities: {} }), "Retry upload");
  assert.equal(retryLabel({ capabilities: { durableUploads: "yes" } }), "Retry upload", "only strict true counts");
  assert.equal(retryLabel({ capabilities: { durableUploads: true } }), "Resume upload");
  assert.equal(retryLabel({ busy: true, pct: 41.6 }), "Uploading 42%");
  const src = fs.readFileSync(new URL("../src/v8/connect/vibeUpload.js", import.meta.url), "utf8").split("\n").filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join("\n");
  assert.equal((src.match(/Resume/g) || []).length, 1, "the word appears once in code, behind the capability check");
  for (const m of [classifyUploadError(Object.assign(new Error("n"), { network: true })).message, stoppedText(10, "upload", true)]) assert.doesNotMatch(m, /resum/i);
});

test("progress announcements are sparse: quarter points, outcomes, never every percent", () => {
  let prev = 0; const said = [];
  for (let p = 0; p <= 99; p += 1) { const t = progressAnnouncement(prev, p, "uploading"); if (t) said.push([p, t]); prev = p; }
  assert.deepEqual(said.map((x) => x[0]), [0, 25, 50, 75]);
  assert.equal(said[1][1], "Uploading, 25 percent.");
  assert.equal(progressAnnouncement(98, 99.4, "uploading"), "");
  assert.equal(progressAnnouncement(0, 100, "done"), "Upload finished. Posting your Vibe.");
  assert.equal(progressAnnouncement(40, 40, "stopped"), "Upload stopped. Nothing was posted.");
  assert.equal(progressAnnouncement(40, 40, "cancelled"), "Upload cancelled. Your draft is kept.");
  assert.equal(progressAnnouncement(0, 0, "posted"), "Your Vibe is live.");
});

test("the helper holds no state and does not import React or touch the network", () => {
  const src = fs.readFileSync(new URL("../src/v8/connect/vibeUpload.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /from "react"|useState|useRef|XMLHttpRequest|fetch\(|setTimeout|setInterval|indexedDB|localStorage/);
});
