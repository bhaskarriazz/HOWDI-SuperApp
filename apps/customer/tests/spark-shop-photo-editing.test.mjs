import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPARK_PRODUCT_PHOTO_LIMIT, validateSparkProductPhoto, uploadVendorProductMedia,
} from '../src/v8/zen/spark/sparkShopPhotoEditing.mjs';

test('photo selection validates supported formats and backend upload size', () => {
  assert.equal(validateSparkProductPhoto({ type: 'image/jpeg', size: 12 }), '');
  assert.equal(validateSparkProductPhoto({ type: 'image/png', size: SPARK_PRODUCT_PHOTO_LIMIT }), '');
  assert.match(validateSparkProductPhoto({ type: 'image/gif', size: 12 }), /JPG, PNG or WEBP/);
  assert.match(validateSparkProductPhoto({ type: 'image/webp', size: 0 }), /empty/);
  assert.match(validateSparkProductPhoto({ type: 'image/png', size: SPARK_PRODUCT_PHOTO_LIMIT + 1 }), /smaller than 5 MB/);
});

test('existing Vendor media XHR reports byte progress and accepts one confirmed receipt', async () => {
  const original = globalThis.XMLHttpRequest;
  const request = { sends: 0, headers: {}, method: '', url: '', body: '' };
  globalThis.XMLHttpRequest = class FakeXHR {
    constructor() { this.upload = {}; this.headers = request.headers; this.status = 201; }
    open(method, url) { request.method = method; request.url = url; }
    setRequestHeader(name, value) { this.headers[name] = value; }
    send(body) {
      request.sends += 1; request.body = body;
      this.upload.onprogress({ lengthComputable: true, loaded: 32, total: 128 });
      this.upload.onprogress({ lengthComputable: true, loaded: 128, total: 128 });
      this.responseText = JSON.stringify({ status: 'success', url: 'https://beta.howdi.in/media/vendor-products/test.png' });
      this.onload();
    }
    abort() { this.onabort?.(); }
  };
  try {
    const progress = [];
    const receipt = await uploadVendorProductMedia({
      apiBase: 'https://api.howdi.in/', headers: { Authorization: 'Bearer synthetic' },
      fileName: 'product.png', dataUrl: 'data:image/png;base64,AA==', onProgress: value => progress.push(value),
    });
    assert.equal(request.method, 'POST');
    assert.equal(request.url, 'https://api.howdi.in/api/vendor/product-media');
    assert.equal(request.sends, 1);
    assert.equal(request.headers.Authorization, 'Bearer synthetic');
    assert.deepEqual(JSON.parse(request.body), { file: { name: 'product.png', dataUrl: 'data:image/png;base64,AA==' } });
    assert.deepEqual(progress, [{ loaded: 32, total: 128, percent: 25 }, { loaded: 128, total: 128, percent: 99 }]);
    assert.equal(receipt.status, 'success');
  } finally { globalThis.XMLHttpRequest = original; }
});

test('network failure is surfaced once with no automatic upload retry', async () => {
  const original = globalThis.XMLHttpRequest;
  let sends = 0;
  globalThis.XMLHttpRequest = class FakeXHR {
    constructor() { this.upload = {}; this.status = 0; }
    open() {}
    setRequestHeader() {}
    send() { sends += 1; queueMicrotask(() => this.onerror()); }
    abort() { this.onabort?.(); }
  };
  try {
    await assert.rejects(uploadVendorProductMedia({ fileName: 'product.png', dataUrl: 'data:image/png;base64,AA==' }), error => {
      assert.equal(error.sent, true);
      assert.equal(error.network, true);
      return true;
    });
    assert.equal(sends, 1);
  } finally { globalThis.XMLHttpRequest = original; }
});

test('already-aborted session never sends the media request', async () => {
  const original = globalThis.XMLHttpRequest;
  let sends = 0;
  globalThis.XMLHttpRequest = class FakeXHR {
    constructor() { this.upload = {}; this.status = 0; }
    open() {}
    setRequestHeader() {}
    send() { sends += 1; }
    abort() { this.onabort?.(); }
  };
  const controller = new AbortController(); controller.abort();
  try {
    await assert.rejects(uploadVendorProductMedia({ fileName: 'product.png', dataUrl: 'data:image/png;base64,AA==', signal: controller.signal }), /stopped before HOWDI confirmed/);
    assert.equal(sends, 0);
  } finally { globalThis.XMLHttpRequest = original; }
});
