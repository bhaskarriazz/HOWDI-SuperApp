import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolveCustomerApiBase } from "../src/customerApiBase.js";

test("Connectivity Recovery: resolveCustomerApiBase respects HTTPS and custom preview origins", () => {
  const originalWindow = globalThis.window;

  try {
    // 1. Production domain
    globalThis.window = {
      location: {
        origin: "https://beta.howdi.in",
        hostname: "beta.howdi.in",
        protocol: "https:",
      },
    };
    assert.equal(resolveCustomerApiBase(), "https://beta.howdi.in");

    // 2. Custom preview domain (e.g. Cloudflare Pages or custom staging)
    globalThis.window = {
      location: {
        origin: "https://preview-howdi.pages.dev",
        hostname: "preview-howdi.pages.dev",
        protocol: "https:",
      },
    };
    assert.equal(resolveCustomerApiBase(), "https://preview-howdi.pages.dev");

    // 3. Any HTTPS origin must not fallback to insecure localhost:5000
    globalThis.window = {
      location: {
        origin: "https://custom-tunnel.trycloudflare.com",
        hostname: "custom-tunnel.trycloudflare.com",
        protocol: "https:",
      },
    };
    assert.equal(resolveCustomerApiBase(), "https://custom-tunnel.trycloudflare.com");

    // 4. Localhost dev server (HTTP)
    globalThis.window = {
      location: {
        origin: "http://localhost:5173",
        hostname: "localhost",
        protocol: "http:",
      },
    };
    assert.equal(resolveCustomerApiBase(), "http://localhost:5000");

    // 5. 127.0.0.1 dev server (HTTP)
    globalThis.window = {
      location: {
        origin: "http://127.0.0.1:5173",
        hostname: "127.0.0.1",
        protocol: "http:",
      },
    };
    assert.equal(resolveCustomerApiBase(), "http://localhost:5000");

    // 6. SSR / non-browser context
    delete globalThis.window;
    assert.equal(resolveCustomerApiBase(), "http://localhost:5000");

  } finally {
    globalThis.window = originalWindow;
  }
});

test("Connect public profile database failures return a sanitized controlled response", () => {
  const serverPath = fileURLToPath(new URL("../../../backend/server.js", import.meta.url));
  const source = readFileSync(serverPath, "utf8");
  const start = source.indexOf("async function loadConnectPublicProfileResponse(res,target,viewer)");
  const end = source.indexOf("async function loadConnectPublicProfileResponseUnsafe", start);
  assert.ok(start >= 0 && end > start, "profile response wrapper exists");
  const wrapper = source.slice(start, end);
  assert.match(wrapper, /catch\s*\(error\)/);
  assert.match(wrapper, /sqlState===\"42501\"\?503:500/);
  assert.match(wrapper, /PROFILE_UNAVAILABLE/);
  assert.doesNotMatch(wrapper, /error\.message/);
});
