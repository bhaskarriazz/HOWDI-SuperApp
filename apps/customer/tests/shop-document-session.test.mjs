import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { downloadPrivatePdf } from "../src/v8/zen/privatePdf.mjs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const first = app.indexOf("  function shopDocumentScope(){");
const last = app.indexOf("  useEffect(()=>{if(selectedOrder?.id", first);

function fixture(overrides = {}) {
  assert.ok(first >= 0 && last > first);
  const effects = { downloads: 0, notices: [], previews: [], taxRecords: [] };
  const origin = "A";
  let current = origin;
  const urlApi = { createObjectURL: () => "blob:fixture", revokeObjectURL() {} };
  const documentApi = { body: { appendChild() {} }, createElement: () => ({
    click() { effects.downloads += 1; }, remove() {},
  }) };
  const sandbox = {
    AbortController, API_BASE: "http://127.0.0.1:1", currentUser: { public_username: "synthetic-a" },
    connectAuth: { epoch: 1 }, connectSessionBoundary: origin,
    shopDocumentDownload: { current: null }, shopDocumentLogout: { current: null },
    useEffect() {}, setDocumentDownloadBusy() {}, setInvoiceBusy() {},
    setOrdersNotice(value) { effects.notices.push(value); },
    setPrintPreview(value) { effects.previews.push(value); },
    setShopTaxRecords(value) { effects.taxRecords.push(typeof value === "function" ? value(null) : value); },
    cw2CustomerScope: () => ({ boundary: origin, isCurrent: () => current === origin }),
    customerSessionHeaders: () => ({ Authorization: "Bearer fixture-only" }),
    downloadPrivatePdf: (ctx, path, filename, options) => downloadPrivatePdf(ctx, path, filename, {
      ...options, fetchImpl: overrides.pdfFetch, documentApi, urlApi,
    }),
    fetch: overrides.taxFetch,
  };
  const actions = runInNewContext(app.slice(first, last) +
    ";({ downloadCustomerPdf, loadOrderTaxDocuments, openPrintableInvoice, resetShopDocuments })", sandbox);
  return {
    ...actions, effects, switchAccount() { current = "B"; },
    startLogout() { sandbox.shopDocumentLogout.current = origin; actions.resetShopDocuments(); },
  };
}

const pdfResponse = (arrayBuffer) => ({ ok: true, headers: { get: () => "application/pdf" }, arrayBuffer });
const pdf = new TextEncoder().encode("%PDF-1.4\nfixture").buffer;
const route = "/api/orders/synthetic/order-summary.pdf";

test("Shop discards an in-flight PDF after the active account switches", async () => {
  let release, readBytes;
  const reading = new Promise(resolve => { readBytes = resolve; });
  const f = fixture({ pdfFetch: async () => pdfResponse(() => new Promise(resolve => {
    release = resolve;
    readBytes();
  })) });
  const result = f.downloadCustomerPdf(route, "summary.pdf");
  await reading;
  f.switchAccount();
  release(pdf);
  await result;
  assert.equal(f.effects.downloads, 0);
  assert.deepEqual(f.effects.notices, []);
});

test("Shop blocks a late tax response and retained print action when logout starts", async () => {
  let complete;
  const f = fixture({ taxFetch: () => new Promise(resolve => { complete = resolve; }) });
  f.openPrintableInvoice({ document_number: "A-invoice" });
  assert.equal(f.effects.previews.at(-1).boundary, "A");
  const result = f.loadOrderTaxDocuments({ id: "fixture-order" });
  f.startLogout();
  complete({ ok: true, json: async () => ({ documents: [{ document_number: "A-invoice" }] }) });
  await result;
  f.openPrintableInvoice({ document_number: "A-invoice" });
  await f.downloadCustomerPdf(route, "summary.pdf");
  assert.deepEqual(f.effects.taxRecords, [null]);
  assert.equal(f.effects.previews.length, 2);
  assert.equal(f.effects.previews.at(-1), null);
  assert.equal(f.effects.downloads, 0);
});

test("Shop still downloads a valid PDF while the originating session is active", async () => {
  const f = fixture({ pdfFetch: async () => pdfResponse(async () => pdf) });
  await f.downloadCustomerPdf(route, "summary.pdf");
  assert.equal(f.effects.downloads, 1);
  assert.deepEqual(f.effects.notices, ["PDF download started"]);
});
