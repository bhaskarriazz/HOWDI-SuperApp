import test from "node:test";
import assert from "node:assert/strict";
import { downloadPrivatePdf, fetchPrivatePdf } from "../src/v8/zen/privatePdf.mjs";

const pdf = new TextEncoder().encode("%PDF-1.4\nfixture").buffer;
function context({ current = true } = {}) {
  return {
    apiBase: "https://api.howdi.test",
    headers: () => ({ Authorization: "Bearer synthetic" }),
    user: { public_username: "account-a" }, sessionBoundary: "boundary-a",
    authEpoch: 1,
    isLiveInstance: () => current, isCurrentBoundary: () => current,
  };
}
function response({ status = 200, type = "application/pdf", bytes = pdf, body = null } = {}) {
  return {
    ok: status >= 200 && status < 300, status,
    headers: { get: (name) => name.toLowerCase() === "content-type" ? type : null },
    arrayBuffer: async () => bytes,
    json: async () => body,
  };
}

test("private PDF sends auth headers, disables caches and returns verified PDF bytes", async () => {
  let request;
  const blob = await fetchPrivatePdf(context(), "/api/v8/learn/certificates/CERT-123/pdf", {
    fetchImpl: async (url, options) => { request = { url, options }; return response(); },
    spaceCode: "ORG-A",
  });
  assert.equal(request.url, "https://api.howdi.test/api/v8/learn/certificates/CERT-123/pdf");
  assert.equal(request.options.headers.Authorization, "Bearer synthetic");
  assert.equal(request.options.headers["X-HOWDI-Space"], "ORG-A");
  assert.equal(request.options.cache, "no-store");
  assert.equal(request.options.redirect, "error");
  assert.equal(blob.type, "application/pdf");
});

test("invalid paths and stale sessions fail before a request", async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return response(); };
  await assert.rejects(fetchPrivatePdf(context(), "https://evil.test/private.pdf", { fetchImpl }), { code: "INVALID_DOCUMENT_PATH" });
  await assert.rejects(fetchPrivatePdf(context(), "/api/%2e%2e/outside.pdf", { fetchImpl }), { code: "INVALID_DOCUMENT_PATH" });
  await assert.rejects(fetchPrivatePdf(context({ current: false }), "/api/private.pdf", { fetchImpl }), { code: "SESSION_CHANGED" });
  await assert.rejects(fetchPrivatePdf({ user: null, isLiveGuest: () => true }, "/api/private.pdf", { fetchImpl }), { code: "SESSION_CHANGED" });
  assert.equal(calls, 0);
});

test("an epoch change during the byte read prevents download", async () => {
  const ctx = context();
  let created = false;
  const pending = downloadPrivatePdf(ctx, "/api/private.pdf", "private.pdf", {
    fetchImpl: async () => ({
      ...response(),
      arrayBuffer: async () => { ctx.authEpoch += 1; return pdf; },
    }),
    urlApi: { createObjectURL: () => { created = true; } },
  });
  await assert.rejects(pending, { code: "SESSION_CHANGED" });
  assert.equal(created, false);
});

test("a session switch while the response is in flight discards the PDF", async () => {
  const ctx = context();
  let release;
  const pending = fetchPrivatePdf(ctx, "/api/private.pdf", {
    fetchImpl: () => new Promise((resolve) => { release = resolve; }),
  });
  await new Promise((resolve) => setImmediate(resolve));
  ctx.isLiveInstance = () => false;
  release(response());
  await assert.rejects(pending, { code: "SESSION_CHANGED" });
});

test("non-PDF responses and invalid bytes fail closed", async () => {
  await assert.rejects(fetchPrivatePdf(context(), "/api/private.pdf", {
    fetchImpl: async () => response({ type: "text/html" }),
  }), { code: "INVALID_PDF_CONTENT_TYPE" });
  await assert.rejects(fetchPrivatePdf(context(), "/api/private.pdf", {
    fetchImpl: async () => response({ bytes: new TextEncoder().encode("not a pdf").buffer }),
  }), { code: "INVALID_PDF_BYTES" });
});

test("HTTP authorization errors remain errors and do not trigger a download", async () => {
  await assert.rejects(fetchPrivatePdf(context(), "/api/private.pdf", {
    fetchImpl: async () => response({ status: 404, body: { code: "NOT_FOUND", message: "Document not found" } }),
  }), { status: 404, code: "NOT_FOUND", message: "Document not found" });
});

test("download action uses a sanitized filename and releases its object URL", async () => {
  const ctx = context(); let revoked = null; let clicked = false; let removed = false; let filename;
  const urlApi = { createObjectURL: () => "blob:private", revokeObjectURL: (url) => { revoked = url; } };
  const documentApi = { body: { appendChild() {} }, createElement: () => ({
    click() { clicked = true; filename = this.download; }, remove() { removed = true; },
  }) };
  await downloadPrivatePdf(ctx, "/api/private.pdf", "../my invoice", {
    fetchImpl: async () => response(), urlApi, documentApi,
  });
  assert.equal(clicked, true); assert.equal(removed, true);
  assert.equal(filename, "my-invoice.pdf");
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal(revoked, "blob:private");
});
