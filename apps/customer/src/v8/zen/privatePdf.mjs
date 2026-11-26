import { moduleSessionKey, moduleSessionReady } from "./sessionRequest.mjs";

const fail = (message, status = 0, code = "PRIVATE_PDF_UNAVAILABLE") => Object.assign(new Error(message), { status, code });

function validPath(path) {
  return typeof path === "string" && path.startsWith("/api/") && !path.startsWith("//") &&
    !/[\\#\x00-\x20\x7f]/.test(path) && new URL(path, "https://howdi.invalid").pathname.startsWith("/api/");
}

function safeFilename(value) {
  const name = String(value || "HOWDI-document.pdf").replace(/[^A-Za-z0-9._-]/g, "-").replace(/^[.-]+/, "").slice(0, 120);
  return name.toLowerCase().endsWith(".pdf") ? name : `${name || "HOWDI-document"}.pdf`;
}

function sessionChanged() {
  return fail("Your session changed. Sign in again before downloading this document.", 401, "SESSION_CHANGED");
}

function assertCurrent(ctx, session, signal) {
  signal?.throwIfAborted();
  if (!ctx?.user || !moduleSessionReady(ctx) || moduleSessionKey(ctx) !== session) throw sessionChanged();
}

export async function fetchPrivatePdf(ctx, path, { fetchImpl = globalThis.fetch, spaceCode, signal } = {}) {
  if (!validPath(path)) throw fail("This document link is invalid.", 400, "INVALID_DOCUMENT_PATH");
  const session = moduleSessionKey(ctx);
  assertCurrent(ctx, session, signal);
  if (typeof fetchImpl !== "function") throw fail("Document download is unavailable in this browser.", 503);

  const base = String(ctx.apiBase || "").replace(/\/+$/, "");
  const requestHeaders = { ...ctx.headers?.(), Accept: "application/pdf" };
  if (spaceCode) requestHeaders["X-HOWDI-Space"] = spaceCode;
  const response = await fetchImpl(`${base}${path}`, {
    method: "GET", cache: "no-store", credentials: "same-origin", redirect: "error", headers: requestHeaders, signal,
  });
  assertCurrent(ctx, session, signal);
  if (!response.ok) {
    const body = await response.json?.().catch(() => null);
    assertCurrent(ctx, session, signal);
    const message = typeof body?.message === "string" && body.message.trim()
      ? body.message.trim().slice(0, 180)
      : response.status === 401 ? "Sign in again to download this document."
        : response.status === 404 ? "This document is not available to this account."
          : "The document could not be downloaded. Try again.";
    throw fail(message, response.status, body?.code || "PRIVATE_PDF_HTTP_ERROR");
  }

  const type = String(response.headers?.get?.("content-type") || "").split(";", 1)[0].trim().toLowerCase();
  if (type !== "application/pdf") throw fail("The server did not return a PDF document.", 502, "INVALID_PDF_CONTENT_TYPE");
  const bytes = await response.arrayBuffer();
  assertCurrent(ctx, session, signal);
  if (bytes.byteLength < 8 || new TextDecoder().decode(new Uint8Array(bytes, 0, 5)) !== "%PDF-") {
    throw fail("The downloaded file is not a valid PDF.", 502, "INVALID_PDF_BYTES");
  }
  return new Blob([bytes], { type: "application/pdf" });
}

export async function downloadPrivatePdf(ctx, path, filename, options = {}) {
  const session = moduleSessionKey(ctx);
  const blob = await fetchPrivatePdf(ctx, path, options);
  assertCurrent(ctx, session, options.signal);
  const urlApi = options.urlApi || globalThis.URL;
  const documentApi = options.documentApi || globalThis.document;
  if (!urlApi?.createObjectURL || !documentApi?.createElement || !documentApi?.body) {
    throw fail("Document download is unavailable in this browser.", 503);
  }
  const anchor = documentApi.createElement("a");
  const href = urlApi.createObjectURL(blob);
  anchor.href = href;
  anchor.download = safeFilename(filename);
  anchor.hidden = true;
  try {
    documentApi.body.appendChild(anchor);
    anchor.click();
  }
  finally {
    anchor.remove();
    setTimeout(() => urlApi.revokeObjectURL(href), 1000);
  }
  return true;
}
