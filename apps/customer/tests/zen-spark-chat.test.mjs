import test from "node:test";
import assert from "node:assert/strict";
import {
  parseSSE,
  errorText,
  streamMessage,
  cancelStream,
  getAssistants,
  routeMessage,
  classifyPillarIntent,
  parseStructuredActions,
  CANONICAL_PILLARS,
} from "../src/v8/zen/spark/sparkChat.mjs";

test("CANONICAL_PILLARS: exactly the 6 frozen pillars defined", () => {
  const ids = CANONICAL_PILLARS.map((p) => p.id);
  assert.deepEqual(ids, ["connect", "shop", "spark", "move", "work", "learn"]);
});

test("parseSSE handles split chunks and keeps the remainder", () => {
  const a = parseSSE('event: meta\ndata: {"a":1}\n\nevent: delta\ndata: {"text":"hi"}\n\nevent: del');
  assert.deepEqual(a.events.map((e) => e.name), ["meta", "delta"]);
  assert.equal(a.events[1].data.text, "hi");
  assert.equal(a.rest, "event: del");
  const b = parseSSE(a.rest + 'ta\ndata: {"text":"!"}\n\n');
  assert.equal(b.events[0].data.text, "!");
  assert.equal(b.rest, "");
  assert.equal(parseSSE("event: x\ndata: not-json\n\n").events[0].data, null);
});

test("error text is honest, specific and never misleading", () => {
  assert.match(errorText("QUOTA_EXHAUSTED"), /tomorrow/);
  assert.match(errorText("PROVIDER_UNAVAILABLE"), /Nothing was sent or charged/);
  assert.match(errorText(undefined, 401), /Sign in/);
  assert.match(errorText("TEXT_TOO_LONG"), /2,000 characters/);
  assert.match(errorText("???"), /try again/);
});

const sse = (s) => ({
  ok: true,
  headers: { get: () => "text/event-stream" },
  body: {
    getReader() {
      let done = false;
      return {
        read: async () => (done ? { done: true } : ((done = true), { done: false, value: new TextEncoder().encode(s) }))
      };
    }
  }
});

test("streamMessage delivers events in order and sends auth headers + JSON body", async () => {
  let seen;
  const got = [];
  await streamMessage({
    apiBase: "http://x",
    headers: { Authorization: "Bearer t" },
    code: "SPC-1",
    text: "hello",
    onEvent: (e) => got.push(e.name),
    fetchImpl: async (u, o) => {
      seen = { u, o };
      return sse('event: meta\ndata: {}\n\nevent: delta\ndata: {"text":"a"}\n\nevent: done\ndata: {}\n\n');
    }
  });
  assert.deepEqual(got, ["meta", "delta", "done"]);
  assert.equal(seen.u, "http://x/api/v8/spark/conversations/SPC-1/messages");
  assert.equal(seen.o.headers.Authorization, "Bearer t");
  assert.deepEqual(JSON.parse(seen.o.body), { text: "hello", stream: true });
});

test("non-stream error responses reject with the server code", async () => {
  await assert.rejects(
    streamMessage({
      apiBase: "",
      code: "SPC-1",
      text: "x",
      onEvent() {},
      fetchImpl: async () => ({
        ok: false,
        status: 429,
        headers: { get: () => "application/json" },
        json: async () => ({ code: "QUOTA_EXHAUSTED", message: "m" })
      })
    }),
    (e) => e.code === "QUOTA_EXHAUSTED" && e.status === 429
  );
});

test("cancelStream calls cancel endpoint and handles response", async () => {
  let calledUrl, calledOpts;
  const res = await cancelStream({
    apiBase: "http://x",
    headers: { Authorization: "Bearer t" },
    code: "SPC-99",
    fetchImpl: async (u, o) => {
      calledUrl = u;
      calledOpts = o;
      return { ok: true, json: async () => ({ status: "success", cancelled: true }) };
    }
  });
  assert.equal(calledUrl, "http://x/api/v8/spark/conversations/SPC-99/cancel");
  assert.equal(calledOpts.method, "POST");
  assert.equal(res.cancelled, true);
});

test("getAssistants fetches list of available assistants", async () => {
  let calledUrl;
  const res = await getAssistants({
    apiBase: "http://x",
    headers: { Authorization: "Bearer t" },
    fetchImpl: async (u) => {
      calledUrl = u;
      return { ok: true, json: async () => ({ status: "success", assistants: [{ id: "general", title: "Spark" }] }) };
    }
  });
  assert.equal(calledUrl, "http://x/api/v8/spark/assistants");
  assert.equal(res.assistants.length, 1);
  assert.equal(res.assistants[0].id, "general");
});

test("classifyPillarIntent routes queries to each of the 6 canonical pillars", () => {
  // Move
  assert.equal(classifyPillarIntent("I need an auto to the railway station").pillar, "move");
  assert.equal(classifyPillarIntent("Book a cab for tomorrow morning").pillar, "move");

  // Work
  assert.equal(classifyPillarIntent("Need a plumber to fix leaking tap").pillar, "work");
  assert.equal(classifyPillarIntent("Looking for a cleaner or household help").pillar, "work");

  // Shop
  assert.equal(classifyPillarIntent("Where can I buy fresh organic vegetables?").pillar, "shop");
  assert.equal(classifyPillarIntent("Order cotton saree from local weavers").pillar, "shop");

  // Learn
  assert.equal(classifyPillarIntent("I want to learn spoken English course").pillar, "learn");
  assert.equal(classifyPillarIntent("Find a math tutor for high school class").pillar, "learn");

  // Connect
  assert.equal(classifyPillarIntent("How do I share a vibe with my friends?").pillar, "connect");
  assert.equal(classifyPillarIntent("Check new stories in my community feed").pillar, "connect");

  // Spark
  assert.equal(classifyPillarIntent("Explain the theory of relativity").pillar, "spark");
});

test("parseStructuredActions extracts explicit tags and structured intents", () => {
  // Explicit tag
  const textWithTag = "Here is what you can do next: [action:move|Indiranagar Auto|Fast local auto booking]";
  const actions1 = parseStructuredActions(textWithTag);
  assert.equal(actions1.length, 1);
  assert.equal(actions1[0].pillar, "move");
  assert.equal(actions1[0].title, "Indiranagar Auto");

  // Natural language intent extraction
  const textIntent = "You can book an auto to get there quickly and save time.";
  const actions2 = parseStructuredActions(textIntent);
  assert.equal(actions2.length, 1);
  assert.equal(actions2[0].pillar, "move");
  assert.equal(actions2[0].action, "Open Move");
});

test("routeMessage routes query to backend or falls back to canonical pillar", async () => {
  // Backend success
  const res1 = await routeMessage({
    apiBase: "http://x",
    text: "crop prices",
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ assistant: "agriculture" })
    })
  });
  assert.equal(res1.assistant, "agriculture");

  // Fallback on network failure
  const res2 = await routeMessage({
    apiBase: "http://x",
    text: "hire an electrician",
    fetchImpl: async () => { throw new Error("Offline"); }
  });
  assert.equal(res2.assistant, "work");
});
