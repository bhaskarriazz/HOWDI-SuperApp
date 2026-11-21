"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { refusePlatformControlChange } = require("../admin-platform-control-write.cjs");
const { classify } = require("../admin-route-policy.cjs");

test("legacy platform-control mutation refusal is explicit and non-cacheable", () => {
  const headers = {};
  const response = {
    setHeader(name, value) { headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };

  const returned = refusePlatformControlChange(response);

  assert.equal(returned, response);
  assert.equal(response.statusCode, 503);
  assert.equal(headers["Cache-Control"], "no-store");
  assert.equal(response.body.code, "PLATFORM_CONTROL_CHANGE_UNAVAILABLE");
  assert.match(response.body.error, /independent approval/i);
});

test("platform controls remain staff/platform gated and mutation requests do not reach SQL", () => {
  const server = fs.readFileSync(path.join(__dirname, "../server.js"), "utf8");
  const routes = [
    ['app.put("/api/admin/v165c/module-controls/:module"', "/api/admin/v165c/module-controls/CONNECT"],
    ['app.put("/api/admin/v165c/feature-flags/:flagKey"', "/api/admin/v165c/feature-flags/connect.feed"],
  ];

  for (const [signature, pathName] of routes) {
    const start = server.indexOf(signature);
    const end = server.indexOf("\n});", start);
    assert.ok(start >= 0 && end > start, `missing route ${signature}`);
    const handler = server.slice(start, end);
    assert.match(handler, /refusePlatformControlChange\(res\)/);
    assert.doesNotMatch(handler, /pool\.query|INSERT|UPDATE|DELETE/);
    assert.equal(classify("PUT", pathName).action, "platform.config.write");
    assert.equal(classify("PUT", pathName).staffOnly, true);
    assert.equal(classify("PUT", pathName).platformOnly, true);
  }
});
