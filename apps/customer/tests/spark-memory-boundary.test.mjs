// B09 Phase 2F trusted-data boundary (Rev 2 contract). Pure Node; nothing is stored, fetched or sent.
// Sections: 1 entry points reject untrusted objects without running a trap or getter; 2 brand mechanics; 3 B6 (invalid facts fail closed);
// 4 parser grammar and schemas; 5 caps (limit-1 / limit / limit+1); 6 JSONTestSuite corpus and JSON.parse differential; 7 seeded fuzzing;
// 8 source guards and B5; 9 guard-removal (mutation) tests for every boundary rule.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as M from "../src/sparkMemoryPolicy.js";

const SRC = new URL("../src/sparkMemoryPolicy.js", import.meta.url);
const TENANT = "ORG-AAAAAA";
const S = M.SCHEMAS;
const GR = (layer, scope, version = "v3") => ({ status: "granted", version, scope, layer });
const factsObj = (o = {}) => ({
  schema: S.facts, authenticated: true, ownerRef: "USR-OWNER", accountActive: true, memoryEnabled: true, persona: "customer", tenantRef: TENANT,
  age: { status: "adult" }, consent: { personal: GR("personal", "customer"), learning: GR("learning", "customer"), organisation: GR("organisation", TENANT) },
  consentVersion: { personal: "v3", learning: "v3", organisation: "v3" }, sharingGrants: [], orgPolicy: { enabled: true },
  membership: { tenantRef: TENANT, active: true, permissions: ["spark.memory.use", "spark.memory.manage"] }, ...o,
});
const requestObj = (o = {}) => ({ schema: S.request, action: "use", layer: "personal", memory: { layer: "personal", ownerRef: "USR-OWNER", persona: "customer", id: "MEM-1" }, ...o });
const eventObj = (o = {}) => ({ schema: S.event, type: "USER_PROPOSED", id: "M1", eventId: "e1", layer: "personal", scope: { persona: "customer" }, explicit: true, source: "user_typed", ...o });
const refsObj = (o = {}) => ({ schema: S.refs, items: [{ id: "MEM-1", layer: "personal", ownerRef: "USR-OWNER", persona: "customer" }], ...o });
const resolvedObj = (o = {}) => ({ schema: S.resolved, items: [{ memoryRef: "MEM-1", text: "likes short answers" }], ...o });
const PARSE = { facts: M.parseFacts, request: M.parseRequest, event: M.parseEvent, refs: M.parseMemoryRefs, resolved: M.parseResolved };
const BASE = { facts: factsObj, request: requestObj, event: eventObj, refs: refsObj, resolved: resolvedObj };
const KINDS = Object.keys(PARSE);
const txt = (o) => JSON.stringify(o);
const ok = (kind, o) => { const r = PARSE[kind](txt(o)); assert.equal(r.ok, true, `${kind}: ${r.code}`); return r.value; };
const codeOf = (kind, text) => PARSE[kind](text).code;
const F = () => ok("facts", factsObj());
const REQ = () => ok("request", requestObj());
const EV = () => ok("event", eventObj());
const REFS = () => ok("refs", refsObj());
const RES = () => ok("resolved", resolvedObj());
const flip = (text) => text.replace("RENDER_CONTRACT_READY = false", "RENDER_CONTRACT_READY = true");
async function load(text, tag) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spmb-")); const file = path.join(dir, `${tag}.mjs`); fs.writeFileSync(file, text); try { return await import(pathToFileURL(file).href); } finally { fs.rmSync(dir, { recursive: true, force: true }); } }
const READY = await load(flip(fs.readFileSync(SRC, "utf8")), "ready");
const rf = (kind, o) => { const r = READY[{ facts: "parseFacts", request: "parseRequest", event: "parseEvent", refs: "parseMemoryRefs", resolved: "parseResolved" }[kind]](txt(o)); assert.equal(r.ok, true, r.code); return r.value; };

// ---- instrumentation ---------------------------------------------------------------------------------------------------------------------
const TRAPS = ["defineProperty", "deleteProperty", "get", "getOwnPropertyDescriptor", "getPrototypeOf", "has", "isExtensible", "ownKeys", "preventExtensions", "set", "setPrototypeOf"];
function spy(target, log, forged) { // every trap logs; with `forged` the descriptor/ownKeys/get traps fabricate data over an EMPTY target (CW2's non-throwing finding)
  const h = {};
  for (const t of TRAPS) h[t] = (...a) => { log.push(t); return Reflect[t](...a); };
  if (forged) {
    h.ownKeys = () => { log.push("ownKeys"); return Object.keys(forged); };
    h.getOwnPropertyDescriptor = (t, k) => { log.push("getOwnPropertyDescriptor"); return k in forged ? { value: forged[k], writable: true, enumerable: true, configurable: true } : undefined; };
    h.get = (t, k) => { log.push("get"); return forged[k]; };
    h.has = (t, k) => { log.push("has"); return k in forged; };
  }
  return new Proxy(target, h);
}
function hostileValues(log, counters, validShape) {
  const getter = (name) => { const o = { ...validShape }; Object.defineProperty(o, "authenticated", { get() { counters[name] = (counters[name] || 0) + 1; return true; }, enumerable: true }); return o; };
  const prim = { toString() { counters.toString = (counters.toString || 0) + 1; return "{}"; }, valueOf() { counters.valueOf = (counters.valueOf || 0) + 1; return 1; }, [Symbol.toPrimitive]() { counters.toPrimitive = (counters.toPrimitive || 0) + 1; return "{}"; }, toJSON() { counters.toJSON = (counters.toJSON || 0) + 1; return {}; } };
  const fn = function () { counters.call = (counters.call || 0) + 1; };
  return {
    "plain object with a valid shape": { ...validShape },
    "frozen plain object with a valid shape": Object.freeze({ ...validShape }),
    "null-prototype object with a valid shape": Object.assign(Object.create(null), validShape),
    "object with a getter": getter("getter"),
    "object inheriting a trusted-looking prototype": Object.create(validShape),
    "forged descriptor-trap Proxy over an empty target (non-throwing)": spy({}, log, validShape),
    "logging Proxy over a valid object": spy({ ...validShape }, log),
    "logging Proxy over an array": spy([], log),
    "logging Proxy over a function": spy(function () {}, log),
    "toString/valueOf/toPrimitive/toJSON object": prim,
    "boxed String": new String("{}"), "function": fn, "array": [], "string of JSON": txt(validShape), "null": null, "undefined": undefined, "number": 7, "symbol": Symbol("s"),
  };
}
const NO_CALLS = (log, counters, label) => { assert.deepEqual(log, [], `${label}: a Proxy trap ran`); assert.deepEqual(counters, {}, `${label}: user code ran`); };

// ================================================ 1. the seven entry points reject untrusted objects =========================================
const ENTRY = [
  { name: "evaluate", args: () => [F(), REQ()], call: (a) => M.evaluate(...a), expect: (r) => { assert.equal(r.allowed, false); assert.equal(r.code, "UNTRUSTED_INPUT"); }, shapes: [factsObj(), requestObj()] },
  { name: "authorizeForPrompt", args: () => [rf("facts", factsObj()), rf("refs", refsObj())], call: (a) => READY.authorizeForPrompt(...a), expect: (r, a) => { const out = READY.renderMemoryBlock(rf("facts", factsObj()), r, rf("resolved", resolvedObj())); assert.equal(out.used, 0); }, shapes: [factsObj(), refsObj()], mod: READY },
  { name: "renderMemoryBlock", args: () => { const f = rf("facts", factsObj()); return [f, READY.authorizeForPrompt(f, rf("refs", refsObj())), rf("resolved", resolvedObj())]; }, call: (a) => READY.renderMemoryBlock(...a), expect: (r) => { assert.equal(r.used, 0); assert.equal(r.text, ""); assert.ok(["UNTRUSTED_INPUT", "NOT_AUTHORIZED"].includes(r.code), r.code); }, shapes: [factsObj(), null, resolvedObj()], mod: READY },
  { name: "step", args: () => [M.createModel(), EV(), F()], call: (a) => M.step(...a), expect: (r, a) => { assert.equal(r.ok, false); assert.equal(r.error, "UNTRUSTED_INPUT"); assert.equal(r.model, a[0], "the model argument is returned untouched"); }, shapes: [{ proposals: {}, deletions: {} }, eventObj(), factsObj()] },
  { name: "reconcile", args: () => [M.createModel(), F()], call: (a) => M.reconcile(...a), expect: (r, a) => { assert.equal(r.error, "UNTRUSTED_INPUT"); assert.deepEqual([...r.cancelled], []); assert.equal(r.model, a[0]); }, shapes: [{ proposals: {}, deletions: {} }, factsObj()] },
  { name: "isSaved", args: () => [M.createModel(), "M1"], call: (a) => M.isSaved(...a), expect: (r) => assert.equal(r, false), shapes: [{ proposals: { M1: { phase: "saved" } }, deletions: {} }] },
  { name: "isDeleted", args: () => [M.createModel(), "M1"], call: (a) => M.isDeleted(...a), expect: (r) => assert.equal(r, false), shapes: [{ proposals: {}, deletions: { M1: { phase: "deleted" } } }] },
];
for (const E of ENTRY) {
  test(`entry point ${E.name}: every untrusted argument is refused without running any trap, getter or user code`, () => {
    const base = E.args(); assert.ok(base.length >= 2);
    for (let pos = 0; pos < E.shapes.length; pos += 1) {
      if (E.shapes[pos] === null) continue; // the authorisation token position is checked below
      const log = []; const counters = {}; const hostile = hostileValues(log, counters, E.shapes[pos]);
      for (const [label, value] of Object.entries(hostile)) {
        const args = E.args(); args[pos] = value; log.length = 0; for (const k of Object.keys(counters)) delete counters[k];
        let r; assert.doesNotThrow(() => { r = E.call(args); }, `${E.name} arg ${pos} ${label}`);
        NO_CALLS(log, counters, `${E.name} arg ${pos} ${label}`);
        E.expect(r, args);
      }
    }
    // the trusted baseline still works
    assert.doesNotThrow(() => E.call(E.args()));
  });
}
test("isSaved / isDeleted: a hostile id argument is never coerced (no toString / valueOf / Symbol.toPrimitive / Proxy trap runs)", () => {
  const log = []; const counters = {}; const m = M.createModel();
  const ids = [spy({}, log), spy([], log), { toString() { counters.t = 1; return "M1"; }, valueOf() { counters.v = 1; return "M1"; }, [Symbol.toPrimitive]() { counters.p = 1; return "M1"; } }, new String("M1"), ["M1"], 7, null, undefined, Symbol("x")];
  for (const id of ids) { assert.equal(M.isSaved(m, id), false); assert.equal(M.isDeleted(m, id), false); }
  NO_CALLS(log, counters, "id argument");
});
test("record ids such as __proto__ / constructor are ordinary keys: no prototype pollution through the state machine", () => {
  const f = F(); let model = M.createModel();
  for (const id of ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty"]) {
    const a = M.step(model, ok("event", eventObj({ id })), f); assert.equal(a.ok, true, id); model = a.model;
    const b = M.step(model, ok("event", { schema: S.event, type: "USER_CONFIRMED", id, eventId: "e2", affirmative: true }), f); assert.equal(b.ok, true, id); model = b.model;
    const c = M.step(model, ok("event", { schema: S.event, type: "BACKEND_SAVED", id }), f); assert.equal(c.ok, true, id); model = c.model;
    assert.equal(M.isSaved(model, id), true, id);
  }
  assert.equal(Object.prototype.phase, undefined); assert.equal({}.phase, undefined); assert.equal(M.isSaved(model, "never-proposed"), false);
  assert.equal(M.isSaved(M.createModel(), "__proto__"), false, "an inherited name is not a record");
});
test("renderMemoryBlock: an untrusted authorisation token is refused without a trap", () => {
  const f = rf("facts", factsObj()); const log = []; const counters = {};
  for (const tok of [spy({}, log), spy(READY.authorizeForPrompt(f, rf("refs", refsObj())), log), { kind: "prompt_authorization" }, Object.create(READY.authorizeForPrompt(f, rf("refs", refsObj()))), null, "x"]) {
    const r = READY.renderMemoryBlock(f, tok, rf("resolved", resolvedObj())); assert.equal(r.used, 0); assert.equal(r.text, ""); assert.equal(r.code, "NOT_AUTHORIZED");
  }
  NO_CALLS(log, counters, "authorisation token");
});
test("CW2 finding 1 reproduced and closed: a non-throwing descriptor-trap Proxy cannot fabricate identity (12 traps, all unreachable)", () => {
  const log = []; const forged = { authenticated: true, ownerRef: "USR-ATTACKER", accountActive: true, persona: "customer" };
  const proxy = spy({}, log, forged);
  const d = M.evaluate(proxy, REQ()); assert.equal(d.allowed, false); assert.equal(d.code, "UNTRUSTED_INPUT"); assert.deepEqual(log, []);
  const m = M.step(M.createModel(), EV(), proxy); assert.equal(m.ok, false); assert.deepEqual(log, []);
  assert.equal(M.reconcile(M.createModel(), proxy).error, "UNTRUSTED_INPUT"); assert.deepEqual(log, []);
  // the same payload, offered as JSON text, is just data: it must pass the schema like any other text
  assert.equal(M.parseFacts(txt({ schema: S.facts, ...forged })).ok, true, "a forged fact is a valid JSON fact (origin is the server's job, contract section 2)");
  assert.equal(M.parseFacts(proxy).code, "JSON_TYPE"); assert.deepEqual(log, []);
});
test("CW2 finding 2 reproduced and closed: a scope Proxy cannot run side effects inside the policy", () => {
  const log = []; const scopeProxy = spy({ persona: "customer" }, log);
  const d = M.evaluate(F(), spy({ schema: S.request, action: "list", layer: "personal", scope: scopeProxy }, log)); assert.equal(d.code, "UNTRUSTED_INPUT");
  assert.equal(M.parseRequest(scopeProxy).code, "JSON_TYPE");
  assert.equal(M.parseRequest({ schema: S.request, action: "list", layer: "personal", scope: scopeProxy }).code, "JSON_TYPE");
  assert.deepEqual(log, [], "zero trap invocations (was 12 at c98e318)");
  // a scope delivered the only supported way (inside the JSON text) is plain data
  assert.equal(M.evaluate(F(), ok("request", { schema: S.request, action: "list", layer: "personal", scope: { persona: "customer" } })).allowed, true);
});
test("every parse function takes exactly one argument and refuses every non-string without touching it", () => {
  const log = []; const counters = {};
  for (const [kind, fn] of Object.entries(PARSE)) {
    assert.equal(fn.length, 1, kind);
    for (const [label, v] of Object.entries(hostileValues(log, counters, BASE[kind]()))) {
      if (typeof v === "string") continue;
      const r = fn(v); assert.equal(r.ok, false, `${kind} ${label}`); assert.equal(r.code, "JSON_TYPE", `${kind} ${label}`); assert.ok(Object.isFrozen(r));
    }
    NO_CALLS(log, counters, `${kind} parse input`);
    assert.equal(fn().code, "JSON_TYPE"); assert.equal(fn(txt(BASE[kind]()), { extra: 1 }).ok, true, "extra arguments are ignored, never read as options");
  }
});

// ================================================ 2. brand mechanics =========================================================================
test("trusted values: frozen, null-prototype, accessor-free; copies, clones and wrappers of them are NOT trusted", () => {
  const log = [];
  const walk = (v) => { if (v !== null && typeof v === "object") { assert.ok(Object.isFrozen(v)); const proto = Object.getPrototypeOf(v); assert.ok(proto === null || proto === Array.prototype); for (const k of Reflect.ownKeys(v)) { const d = Object.getOwnPropertyDescriptor(v, k); assert.ok("value" in d && !d.get && !d.set, String(k)); walk(d.value); } } };
  for (const kind of KINDS) walk(ok(kind, BASE[kind]()));
  const f = F(); const r = REQ();
  const impostors = { "spread copy": { ...f }, "Object.assign copy": Object.assign({}, f), "Object.create(trusted)": Object.create(f), "JSON round trip": JSON.parse(JSON.stringify(f)), "structuredClone": structuredClone(f), "Proxy wrapper": spy(f, log), "frozen copy": Object.freeze({ ...f }) };
  for (const [label, v] of Object.entries(impostors)) { assert.equal(M.evaluate(v, r).code, "UNTRUSTED_INPUT", label); assert.equal(M.step(M.createModel(), EV(), v).error, "UNTRUSTED_INPUT", label); }
  assert.deepEqual(log, [], "WeakMap lookup runs no Proxy trap");
});
test("a trusted value of the WRONG kind is refused everywhere", () => {
  const f = F(); const r = REQ(); const e = EV(); const refs = REFS(); const res = RES(); const m = M.createModel();
  assert.equal(M.evaluate(r, f).code, "UNTRUSTED_INPUT"); assert.equal(M.evaluate(f, f).code, "UNTRUSTED_INPUT"); assert.equal(M.evaluate(f, e).code, "UNTRUSTED_INPUT");
  assert.equal(M.step(m, f, f).error, "UNTRUSTED_INPUT"); assert.equal(M.step(e, e, f).error, "UNTRUSTED_INPUT"); assert.equal(M.step(m, e, r).error, "UNTRUSTED_INPUT");
  assert.equal(M.reconcile(f, f).error, "UNTRUSTED_INPUT"); assert.equal(M.reconcile(m, m).error, "UNTRUSTED_INPUT");
  assert.equal(M.isSaved(f, "M1"), false); assert.equal(M.isDeleted(refs, "M1"), false);
  const rf2 = rf("facts", factsObj()); const auth = READY.authorizeForPrompt(rf2, rf("refs", refsObj()));
  assert.equal(READY.renderMemoryBlock(rf2, auth, rf("refs", refsObj())).code, "UNTRUSTED_INPUT");
  assert.equal(READY.renderMemoryBlock(rf2, auth, rf("resolved", resolvedObj())).used, 1, "baseline: kinds in the right place render");
  assert.equal(READY.renderMemoryBlock(rf("request", requestObj()), auth, res).code, "UNTRUSTED_INPUT");
  assert.equal(READY.authorizeForPrompt(rf2, rf("resolved", resolvedObj())) !== undefined, true);
  assert.equal(READY.renderMemoryBlock(rf2, READY.authorizeForPrompt(rf2, rf("resolved", resolvedObj())), rf("resolved", resolvedObj())).used, 0, "refs of the wrong kind authorise nothing");
});
test("models are created only by the module; a forged, copied or persisted model cannot be stepped, reconciled or read", () => {
  const m0 = M.createModel(); const f = F();
  const a = M.step(m0, EV(), f); assert.equal(a.ok, true);
  const b = M.step(a.model, ok("event", { schema: S.event, type: "USER_CONFIRMED", id: "M1", eventId: "e2", affirmative: true }), f); assert.equal(b.ok, true);
  const c = M.step(b.model, ok("event", { schema: S.event, type: "BACKEND_SAVED", id: "M1" }), f); assert.equal(c.ok, true); assert.equal(M.isSaved(c.model, "M1"), true);
  for (const forged of [{ proposals: { M1: { phase: "saved" } }, deletions: {} }, JSON.parse(JSON.stringify(c.model)), { ...c.model }, structuredClone(c.model), Object.create(c.model)]) {
    assert.equal(M.isSaved(forged, "M1"), false); assert.equal(M.step(forged, ok("event", { schema: S.event, type: "USER_DISMISSED", id: "M1" }), f).error, "UNTRUSTED_INPUT"); assert.equal(M.reconcile(forged, f).error, "UNTRUSTED_INPUT");
  }
  assert.equal(M.reconcile(c.model, f).error, undefined);
  const cancelled = M.reconcile(b.model, ok("facts", factsObj({ memoryEnabled: false })));
  assert.deepEqual([...cancelled.cancelled], ["M1"]); assert.equal(M.step(cancelled.model, ok("event", { schema: S.event, type: "USER_DISMISSED", id: "M1" }), f).ok, false, "reconcile returns a trusted model");
  assert.equal(M.parseFacts.length, 1);
  for (const name of ["parseModel", "serializeModel"]) assert.equal(name in M, false, `${name} must not exist (D3: no model persistence)`);
});

// ================================================ 3. B6: invalid, missing, untrusted or unverifiable facts => nothing is available ===========
test("B6 fail-closed: with missing / invalid / untrusted / unverifiable facts, list, delete and clear (and everything else) are unavailable", () => {
  const owner = { layer: "personal", ownerRef: "USR-OWNER", persona: "customer" };
  const reqs = {
    list: requestObj({ action: "list", layer: "personal", memory: undefined, scope: { persona: "customer" } }),
    delete: requestObj({ action: "delete", layer: "personal", memory: owner }),
    clear: requestObj({ action: "clear", layer: "personal", memory: undefined, scope: { persona: "customer" } }),
    use: requestObj({ action: "use", layer: "personal", memory: owner }), propose: requestObj({ action: "propose", layer: "personal", memory: undefined, scope: { persona: "customer" }, intent: { explicit: true, source: "user_typed" } }),
  };
  for (const [a, r] of Object.entries(reqs)) assert.equal(M.evaluate(F(), ok("request", r)).allowed, true, `${a} baseline works with valid trusted facts`);
  const badFacts = {
    "unparsable text": "{", "empty text": "", "wrong schema": txt(factsObj({ schema: "howdi.b09.facts.v2" })), "missing schema": txt((({ schema, ...r }) => r)(factsObj())),
    "missing identity": txt((({ authenticated, ...r }) => r)(factsObj())), "authenticated as a string": txt(factsObj({ authenticated: "true" })), "unknown key": txt(factsObj({ guardian: true })),
    "null identity": txt(factsObj({ ownerRef: null })), "number": txt(factsObj({ age: { status: 18 } })), "bare consent": txt(factsObj({ consent: { personal: "granted" } })), "oversize": txt(factsObj({ persona: "x".repeat(300) })),
  };
  for (const [label, text] of Object.entries(badFacts)) {
    const parsed = M.parseFacts(text); assert.equal(parsed.ok, false, label);
    for (const [a, r] of Object.entries(reqs)) {
      const d = M.evaluate(parsed.value, ok("request", r)); assert.equal(d.allowed, false, `${label}/${a}`); assert.equal(d.code, "UNTRUSTED_INPUT");
    }
    // delete / clear / conversation delete through the state machine
    for (const ev of [{ schema: S.event, type: "DELETE_REQUESTED", id: "D1", target: "memory", userInitiated: true, layer: "personal", memory: owner },
      { schema: S.event, type: "DELETE_REQUESTED", id: "D2", target: "all_memory", userInitiated: true, layer: "personal", scope: { persona: "customer" } },
      { schema: S.event, type: "DELETE_REQUESTED", id: "D3", target: "conversation", userInitiated: true }]) {
      const r = M.step(M.createModel(), ok("event", ev), parsed.value); assert.equal(r.ok, false, `${label}/${ev.target}`); assert.equal(r.error, "UNTRUSTED_INPUT");
    }
  }
  // valid-but-not-usable facts are different: they are server-verified and the person may still remove what is theirs (unchanged behaviour)
  for (const o of [{ memoryEnabled: false }, { consent: { personal: { status: "withdrawn", version: "v3", scope: "customer" } } }, { age: { status: "minor" } }]) {
    const f = ok("facts", factsObj(o));
    assert.equal(M.evaluate(f, ok("request", reqs.list)).allowed, true); assert.equal(M.evaluate(f, ok("request", reqs.delete)).allowed, true); assert.equal(M.evaluate(f, ok("request", reqs.clear)).allowed, true);
  }
  for (const o of [{ authenticated: false }, { accountActive: false }]) { const f = ok("facts", factsObj(o)); for (const r of Object.values(reqs)) assert.equal(M.evaluate(f, ok("request", r)).allowed, false); }
  // no timestamps exist in schema v1 (D9): "expired" facts cannot be detected here; freshness/revocation stay blocking gates G1/G2 (see the evidence report)
  assert.equal(M.parseFacts(txt(factsObj({ expiresAt: "2026-01-01T00:00:00Z" }))).code, "SCHEMA_UNKNOWN_KEY");
});

// ================================================ 4. parser grammar, restrictions, schemas ===================================================
const base = (extra) => ({ schema: S.facts, authenticated: true, ownerRef: "USR-1", accountActive: true, ...extra });
const P = (text) => M.parseFacts(text);
test("accepted: the RFC 8259 subset (whitespace, escapes, surrogate pairs, nesting) and the result is frozen with no echo of the input", () => {
  const good = ['{"schema":"howdi.b09.facts.v1","authenticated":true,"ownerRef":"USR-1","accountActive":true}', ' \t\r\n{"schema":"howdi.b09.facts.v1" , "authenticated" : true,"ownerRef":"U\\u0053R-1","accountActive":true}\n\t ', txt(base({ persona: "pé😀" })), txt(base({ persona: "a\\/b" })).replace("a\\\\/b", "a\\/b")];
  for (const t of good) { const r = P(t); assert.equal(r.ok, true, `${t} -> ${r.code}`); assert.ok(Object.isFrozen(r) && Object.isFrozen(r.value)); assert.deepEqual(Object.keys(r).sort(), ["ok", "value"]); }
  assert.equal(P('{"schema":"howdi.b09.facts.v1","authenticated":true,"ownerRef":"U\\u0053R-1","accountActive":true}').value.ownerRef, "USR-1");
  const bad = P("{secret-looking-token"); assert.deepEqual(Object.keys(bad).sort(), ["code", "ok"]); assert.doesNotMatch(JSON.stringify(bad), /secret/);
});
const REJECT = [
  // syntax (JSON_SYNTAX)
  ["", "JSON_SYNTAX"], [" \n\t ", "JSON_SYNTAX"], ["{", "JSON_SYNTAX"], ["}", "JSON_SYNTAX"], ["{}}", "JSON_SYNTAX"], ["{} {}", "JSON_SYNTAX"], ["{}x", "JSON_SYNTAX"], ["﻿{}", "JSON_SYNTAX"], [" {}", "JSON_SYNTAX"], ["\u000b{}", "JSON_SYNTAX"], ["\f{}", "JSON_SYNTAX"],
  ['{"a":1,}', "JSON_SYNTAX"], ['{,"a":true}', "JSON_SYNTAX"], ['{"a":true,,"b":true}', "JSON_SYNTAX"], ['{"a" true}', "JSON_SYNTAX"], ['{"a":}', "JSON_SYNTAX"], ["{'a':true}", "JSON_SYNTAX"], ["{a:true}", "JSON_SYNTAX"], ['{"a":true}//c', "JSON_SYNTAX"], ['/*c*/{"a":true}', "JSON_SYNTAX"],
  ['{"a":NaN}', "JSON_SYNTAX"], ['{"a":Infinity}', "JSON_SYNTAX"], ['{"a":undefined}', "JSON_SYNTAX"], ['{"a":tru}', "JSON_SYNTAX"], ['{"a":truee}', "JSON_SYNTAX"], ['{"a":True}', "JSON_SYNTAX"], ['{"a":nul}', "JSON_SYNTAX"],
  ['{"a":"x', "JSON_SYNTAX"], ['{"a":"x\ny"}', "JSON_SYNTAX"], ['{"a":"x\ty"}', "JSON_SYNTAX"], ['{"a":"x\u0000y"}', "JSON_SYNTAX"], ['{"a":"\\x"}', "JSON_SYNTAX"], ['{"a":"\\u12"}', "JSON_SYNTAX"], ['{"a":"\\u12G4"}', "JSON_SYNTAX"], ['{"a":"\\', "JSON_SYNTAX"], ['{"a":"\\U0041"}', "JSON_SYNTAX"], ['{"a":"\\\'"}', "JSON_SYNTAX"],
  ['{"a":01}', "JSON_SYNTAX"], ['{"a":-}', "JSON_SYNTAX"], ['{"a":1.}', "JSON_SYNTAX"], ['{"a":.5}', "JSON_SYNTAX"], ['{"a":+1}', "JSON_SYNTAX"], ['{"a":1e}', "JSON_SYNTAX"], ['{"a":1e+}', "JSON_SYNTAX"], ['{"a":0x10}', "JSON_SYNTAX"], ['{"a":1a}', "JSON_SYNTAX"], ['{"a":--1}', "JSON_SYNTAX"],
  ['{"a":[1,]}', "JSON_SYNTAX"], ['{"a":[,1]}', "JSON_SYNTAX"], ['{"a":[true true]}', "JSON_SYNTAX"], ['{"a":[true', "JSON_SYNTAX"], ['[}', "JSON_SYNTAX"], ['{]', "JSON_SYNTAX"], ['{"a":[}', "JSON_SYNTAX"],
  // restrictions that JSON.parse accepts
  ['{"a":1}', "NUMBER_NOT_ALLOWED"], ['{"a":-0}', "NUMBER_NOT_ALLOWED"], ['{"a":1.5e+3}', "NUMBER_NOT_ALLOWED"], ['{"a":[0]}', "NUMBER_NOT_ALLOWED"],
  ['{"a":true,"a":false}', "JSON_DUPLICATE_KEY"], ['{"a":true,"\\u0061":false}', "JSON_DUPLICATE_KEY"], ['{"authenticated":false,"authenticated":true}', "JSON_DUPLICATE_KEY"],
  ['{"__proto__":true}', "JSON_FORBIDDEN_KEY"], ['{"constructor":true}', "JSON_FORBIDDEN_KEY"], ['{"prototype":true}', "JSON_FORBIDDEN_KEY"], ['{"\\u005f\\u005fproto\\u005f\\u005f":true}', "JSON_FORBIDDEN_KEY"], ['{"c\\u006fnstructor":true}', "JSON_FORBIDDEN_KEY"],
  ['{"é":true}', "KEY_CHARACTER"], ['{"":true}', "KEY_CHARACTER"], ['{"a b":true}', "KEY_CHARACTER"], ['{"a-b":true}', "KEY_CHARACTER"], ['{"a.b":true}', "KEY_CHARACTER"], ['{"\\u0041\\u00e9":true}', "KEY_CHARACTER"], [`{"${"k".repeat(65)}":true}`, "KEY_CHARACTER"],
  ['{"a":"\\u0000"}', "STRING_CHARACTER"], ['{"a":"\\u001f"}', "STRING_CHARACTER"], ['{"a":"\\n"}', "STRING_CHARACTER"], ['{"a":"\\t"}', "STRING_CHARACTER"], ['{"a":"\\u007f"}', "STRING_CHARACTER"], ['{"a":"\u007f"}', "STRING_CHARACTER"], ['{"a":" "}', "STRING_CHARACTER"], ['{"a":" "}', "STRING_CHARACTER"], ['{"a":"\\u2028"}', "STRING_CHARACTER"],
  ['{"a":"‮"}', "STRING_CHARACTER"], ['{"a":"\\u202a"}', "STRING_CHARACTER"], ['{"a":"⁦"}', "STRING_CHARACTER"], ['{"a":"\\u2069"}', "STRING_CHARACTER"], ['{"\\u0000":true}', "STRING_CHARACTER"],
  ['{"a":"\\ud800"}', "STRING_SURROGATE"], ['{"a":"\\udc00"}', "STRING_SURROGATE"], ['{"a":"\\udc00\\ud800"}', "STRING_SURROGATE"], ['{"a":"\\ud800x"}', "STRING_SURROGATE"], ['{"a":"\\ud800\\ud800"}', "STRING_SURROGATE"], ['{"a":"\ud800"}', "STRING_SURROGATE"], ['{"a":"\udc00"}', "STRING_SURROGATE"], ['{"a":"x\\ud83d"}', "STRING_SURROGATE"], ['{"\\ud800":true}', "STRING_SURROGATE"],
];
test("rejected: every documented rule has its documented code (and JSON_SYNTAX wins over a restriction found earlier in the same text)", () => {
  for (const [text, code] of REJECT) { const r = P(text); assert.equal(r.ok, false, JSON.stringify(text)); assert.equal(r.code, code, JSON.stringify(text)); }
  assert.equal(P('{"a":1,').code, "JSON_SYNTAX"); assert.equal(P('{"a":1,"a":2,').code, "JSON_SYNTAX"); assert.equal(P('{"__proto__":1,"é":[1,').code, "JSON_SYNTAX");
});
test("root and envelope: the root must be an object, with the exact schema constant for the kind (SCHEMA_VERSION otherwise)", () => {
  for (const kind of KINDS) {
    for (const t of ["[]", "true", "null", '"x"', "[{}]"]) assert.ok(["SCHEMA_INVALID", "NUMBER_NOT_ALLOWED"].includes(codeOf(kind, t)), `${kind} ${t}`);
    assert.equal(codeOf(kind, "{}"), "SCHEMA_VERSION");
    for (const sch of [undefined, null, 1, "", "howdi.b09.facts.v1 ", "HOWDI.B09.FACTS.V1", "howdi.b09.facts.v2", ...Object.values(S).filter((v) => v !== S[kind])]) { const o = { ...BASE[kind]() }; if (sch === undefined) delete o.schema; else o.schema = sch; const c = codeOf(kind, txt(o)); assert.equal(c, sch === 1 ? "NUMBER_NOT_ALLOWED" : "SCHEMA_VERSION", `${kind} ${String(sch)}`); }
    assert.equal(PARSE[kind](txt(BASE[kind]())).ok, true, `${kind} baseline`);
  }
  assert.equal(M.parseRequest(txt(factsObj())).code, "SCHEMA_VERSION", "a facts document is not a request");
});
test("schemas are strict: unknown keys (any level), missing required keys, wrong types, bad enums and nulls are refused with their codes", () => {
  const cases = [
    ["facts", factsObj({ extra: true }), "SCHEMA_UNKNOWN_KEY"], ["facts", factsObj({ age: { status: "adult", extra: 1 } }), "NUMBER_NOT_ALLOWED"], ["facts", factsObj({ age: { status: "adult", extra: true } }), "SCHEMA_UNKNOWN_KEY"],
    ["facts", factsObj({ consent: { personal: { ...GR("personal", "customer"), extra: true } } }), "SCHEMA_UNKNOWN_KEY"], ["facts", factsObj({ consent: { other: GR("personal", "customer") } }), "SCHEMA_UNKNOWN_KEY"],
    ["facts", (({ ownerRef, ...r }) => r)(factsObj()), "SCHEMA_MISSING"], ["facts", (({ accountActive, ...r }) => r)(factsObj()), "SCHEMA_MISSING"], ["facts", factsObj({ consent: { personal: { status: "granted", version: "v3" } } }), "SCHEMA_MISSING"],
    ["facts", factsObj({ membership: { tenantRef: TENANT, active: true } }), "SCHEMA_MISSING"], ["facts", factsObj({ sharingGrants: [{ active: true }] }), "SCHEMA_MISSING"],
    ["facts", factsObj({ authenticated: "true" }), "SCHEMA_INVALID"], ["facts", factsObj({ memoryEnabled: "yes" }), "SCHEMA_INVALID"], ["facts", factsObj({ age: { status: "child" } }), "SCHEMA_INVALID"], ["facts", factsObj({ age: [] }), "SCHEMA_INVALID"], ["facts", factsObj({ consent: [] }), "SCHEMA_INVALID"],
    ["facts", factsObj({ consent: { personal: "granted" } }), "SCHEMA_INVALID"], ["facts", factsObj({ consent: { personal: GR("learning", "customer") } }), "SCHEMA_INVALID"], ["facts", factsObj({ consent: { personal: { ...GR("personal", "customer"), status: "pending" } } }), "SCHEMA_INVALID"],
    ["facts", factsObj({ ownerRef: "" }), "SCHEMA_INVALID"], ["facts", factsObj({ ownerRef: "   " }), "SCHEMA_INVALID"], ["facts", factsObj({ ownerRef: "x".repeat(201) }), "JSON_TOO_LARGE"], ["facts", factsObj({ ownerRef: ["a"] }), "SCHEMA_INVALID"], ["facts", factsObj({ ownerRef: {} }), "SCHEMA_INVALID"],
    ["facts", factsObj({ sharingGrants: {} }), "SCHEMA_INVALID"], ["facts", factsObj({ membership: { tenantRef: TENANT, active: true, permissions: "x" } }), "SCHEMA_INVALID"], ["facts", factsObj({ membership: { tenantRef: TENANT, active: true, permissions: [true] } }), "SCHEMA_INVALID"],
    ["facts", factsObj({ memoryEnabled: null }), "NULL_NOT_ALLOWED"], ["facts", factsObj({ ownerRef: null }), "NULL_NOT_ALLOWED"], ["facts", factsObj({ age: null }), "NULL_NOT_ALLOWED"], ["facts", factsObj({ consent: null }), "NULL_NOT_ALLOWED"], ["facts", factsObj({ sharingGrants: null }), "NULL_NOT_ALLOWED"], ["facts", factsObj({ persona: null }), "NULL_NOT_ALLOWED"], ["facts", factsObj({ sharingGrants: [null] }), "NULL_NOT_ALLOWED"], ["facts", factsObj({ membership: { tenantRef: TENANT, active: true, permissions: [null] } }), "NULL_NOT_ALLOWED"],
    ["request", requestObj({ extra: true }), "SCHEMA_UNKNOWN_KEY"], ["request", requestObj({ intent: { guardian: true } }), "SCHEMA_UNKNOWN_KEY"], ["request", requestObj({ memory: { layer: "personal", ownerRef: "U", wipe: true } }), "SCHEMA_UNKNOWN_KEY"], ["request", requestObj({ scope: { persona: "p", role: "admin" } }), "SCHEMA_UNKNOWN_KEY"],
    ["request", (({ action, ...r }) => r)(requestObj()), "SCHEMA_MISSING"], ["request", (({ layer, ...r }) => r)(requestObj()), "SCHEMA_MISSING"], ["request", requestObj({ memory: { layer: "personal" } }), "SCHEMA_MISSING"],
    ["request", requestObj({ action: "wipe" }), "SCHEMA_INVALID"], ["request", requestObj({ action: "USE" }), "SCHEMA_INVALID"], ["request", requestObj({ layer: "mystery" }), "SCHEMA_INVALID"], ["request", requestObj({ memory: { layer: "provider", ownerRef: "U" } }), "SCHEMA_INVALID"], ["request", requestObj({ intent: { explicit: true, source: "model_suggested" } }), "SCHEMA_INVALID"], ["request", requestObj({ intent: { explicit: "true" } }), "SCHEMA_INVALID"], ["request", requestObj({ provider: "true" }), "SCHEMA_INVALID"], ["request", requestObj({ scope: [] }), "SCHEMA_INVALID"],
    ["request", requestObj({ scope: null }), "NULL_NOT_ALLOWED"], ["request", requestObj({ memory: null }), "NULL_NOT_ALLOWED"], ["request", requestObj({ intent: null }), "NULL_NOT_ALLOWED"],
    ["event", eventObj({ type: "USER_WIPED" }), "SCHEMA_INVALID"], ["event", eventObj({ type: undefined }), "SCHEMA_INVALID"], ["event", eventObj({ type: ["USER_PROPOSED"] }), "SCHEMA_INVALID"], ["event", eventObj({ extra: true }), "SCHEMA_UNKNOWN_KEY"], ["event", eventObj({ affirmative: true }), "SCHEMA_UNKNOWN_KEY"],
    ["event", eventObj({ type: "BACKEND_SAVED", eventId: "e2" }), "SCHEMA_UNKNOWN_KEY"], ["event", eventObj({ type: "DELETE_REQUESTED", target: "everything" }), "SCHEMA_UNKNOWN_KEY"], ["event", (({ id, ...r }) => r)(eventObj()), "SCHEMA_MISSING"], ["event", eventObj({ source: "auto" }), "SCHEMA_INVALID"], ["event", eventObj({ explicit: 1 }), "NUMBER_NOT_ALLOWED"],
    ["refs", refsObj({ extra: true }), "SCHEMA_UNKNOWN_KEY"], ["refs", { schema: S.refs }, "SCHEMA_MISSING"], ["refs", refsObj({ items: {} }), "SCHEMA_INVALID"], ["refs", refsObj({ items: [{ id: "A", layer: "personal" }] }), "SCHEMA_MISSING"], ["refs", refsObj({ items: [{ id: "A", layer: "mystery", ownerRef: "U" }] }), "SCHEMA_INVALID"], ["refs", refsObj({ items: [{ id: "A", layer: "provider", ownerRef: "U" }] }), "SCHEMA_INVALID"], ["refs", refsObj({ items: [{ id: "A", layer: "personal", ownerRef: "U", sharedWithPersonas: "x" }] }), "SCHEMA_UNKNOWN_KEY"], ["refs", refsObj({ items: null }), "NULL_NOT_ALLOWED"],
    ["resolved", resolvedObj({ extra: true }), "SCHEMA_UNKNOWN_KEY"], ["resolved", resolvedObj({ items: [{ memoryRef: "", text: "x" }] }), "SCHEMA_INVALID"], ["resolved", resolvedObj({ items: [{ memoryRef: "A" }] }), "SCHEMA_MISSING"], ["resolved", resolvedObj({ items: [{ memoryRef: "A", text: 5 }] }), "NUMBER_NOT_ALLOWED"], ["resolved", resolvedObj({ items: [{ memoryRef: "A", text: "x", memory: {} }] }), "JSON_DEPTH"], ["resolved", resolvedObj({ items: [{ memoryRef: "A", text: "x", extra: true }] }), "SCHEMA_UNKNOWN_KEY"], ["resolved", resolvedObj({ items: [{ memoryRef: "A", text: null }] }), "NULL_NOT_ALLOWED"],
  ];
  for (const [kind, o, code] of cases) { const r = PARSE[kind](txt(o)); assert.equal(r.ok, false, `${kind} ${txt(o).slice(0, 120)}`); assert.equal(r.code, code, `${kind} ${txt(o).slice(0, 200)}`); }
});
test("null (D6): exactly facts.tenantRef, facts.membership and facts.orgPolicy accept null, and null means absent", () => {
  const v = ok("facts", factsObj({ tenantRef: null, membership: null, orgPolicy: null }));
  for (const k of ["tenantRef", "membership", "orgPolicy"]) assert.equal(Object.hasOwn(v, k), false, k);
  const nullable = []; for (const k of Object.keys(factsObj())) { if (k === "schema") continue; const r = M.parseFacts(txt({ ...factsObj(), [k]: null })); if (r.ok) nullable.push(k); }
  assert.deepEqual(nullable.sort(), ["membership", "orgPolicy", "tenantRef"]);
  for (const kind of ["request", "event", "refs", "resolved"]) for (const k of Object.keys(BASE[kind]())) { if (k === "schema") continue; assert.equal(PARSE[kind](txt({ ...BASE[kind](), [k]: null })).ok, false, `${kind}.${k}`); }
  // with those three fields absent the policy is exactly as before: organisation memory is unavailable
  assert.equal(M.evaluate(v, ok("request", requestObj({ action: "list", layer: "organisation", memory: undefined, scope: { tenantRef: TENANT } }))).allowed, false);
});
test("event schema accepts exactly the per-type fields step reads", () => {
  const good = [eventObj(), { schema: S.event, type: "USER_CONFIRMED", id: "M1", eventId: "e2", affirmative: true }, { schema: S.event, type: "USER_DISMISSED", id: "M1" }, { schema: S.event, type: "BACKEND_SAVED", id: "M1" }, { schema: S.event, type: "BACKEND_SAVE_FAILED", id: "M1" },
    { schema: S.event, type: "DELETE_REQUESTED", id: "D1", target: "memory", userInitiated: true, layer: "personal", memory: { layer: "personal", ownerRef: "USR-OWNER", persona: "customer", sharedWithPersonas: ["vendor"] } }, { schema: S.event, type: "DELETE_REQUESTED", id: "D2", target: "conversation", userInitiated: true },
    { schema: S.event, type: "BACKEND_DELETE_CONFIRMED", id: "D1", target: "memory" }, { schema: S.event, type: "BACKEND_DELETE_FAILED", id: "D1" }];
  for (const o of good) assert.equal(M.parseEvent(txt(o)).ok, true, o.type);
});
test("identifier rule (B5 baseline): non-blank, at most 200 characters, no control characters; no invented character-class pattern", () => {
  for (const id of ["a", "USR-OWNER", "usr_1.2:3", "x".repeat(200), "naïve", "名前", "a b", " a", "a ", "ORG-AAAAAA", "https://x/y?z=1", "MEM#1"]) assert.equal(M.parseFacts(txt(factsObj({ ownerRef: id }))).ok, true, JSON.stringify(id));
  for (const id of ["", " ", "\t", "x".repeat(201)]) assert.equal(M.parseFacts(txt(factsObj({ ownerRef: id }))).ok, false, JSON.stringify(id));
  assert.equal(M.parseFacts(txt(factsObj()).replace("USR-OWNER", "a\\u0001b")).code, "STRING_CHARACTER", "a decoded control character is refused by the scanner");
  assert.equal(M.parseResolved(txt(resolvedObj({ items: [{ memoryRef: "A\nB", text: "x" }] }))).code, "SCHEMA_INVALID", "\\t \\n \\r are legal in resolved text only, never inside an identifier");
  // ids are only ever compared for equality, so a look-alike id can never match another account's id
  const look = ok("facts", factsObj({ ownerRef: "USR-OWNЕR" })); assert.equal(M.evaluate(look, ok("request", requestObj())).allowed, false);
});

// ================================================ 5. caps: limit-1, limit, limit+1 ===========================================================
const padTo = (text, n) => text + " ".repeat(n - text.length);
const CAPTXT = { facts: 8192, request: 2048, event: 4096, refs: 32768, resolved: 262144 };
const CAPDEPTH = { facts: 5, request: 4, event: 4, refs: 3, resolved: 3 };
const CAPKEYS = { facts: 32, request: 16, event: 16, refs: 16, resolved: 8 };
const CAPITEMS = { facts: 200, request: 64, event: 64, refs: 200, resolved: 200 };
const CAPSTR = { facts: 200, request: 200, event: 200, refs: 200, resolved: 4000 };
for (const kind of KINDS) {
  test(`caps (${kind}): text size ${CAPTXT[kind]} -1 / 0 / +1`, () => {
    const t = txt(BASE[kind]());
    for (const [d, want] of [[-1, true], [0, true], [1, false]]) { const r = PARSE[kind](padTo(t, CAPTXT[kind] + d)); assert.equal(r.ok, want, `${d}: ${r.code}`); if (!want) assert.equal(r.code, "JSON_TOO_LARGE"); }
    assert.equal(PARSE[kind](" ".repeat(CAPTXT[kind] + 1)).code, "JSON_TOO_LARGE");
  });
  test(`caps (${kind}): nesting depth ${CAPDEPTH[kind]} -1 / 0 / +1`, () => {
    const nest = (d) => `{"schema":"${S[kind]}","x":${"[".repeat(d - 1)}${"]".repeat(d - 1)}}`; // the root is depth 1, the arrays add d-1
    for (const [d, depthErr] of [[CAPDEPTH[kind] - 1, false], [CAPDEPTH[kind], false], [CAPDEPTH[kind] + 1, true]]) { const c = codeOf(kind, nest(d)); assert.equal(c === "JSON_DEPTH", depthErr, `depth ${d}: ${c}`); }
    assert.equal(codeOf(kind, `{"schema":"${S[kind]}","x":${"[".repeat(CAPDEPTH[kind] + 10)}${"]".repeat(CAPDEPTH[kind] + 10)}}`), "JSON_DEPTH");
  });
  test(`caps (${kind}): keys per object ${CAPKEYS[kind]} -1 / 0 / +1`, () => {
    const obj = (n) => `{"schema":"${S[kind]}"${Array.from({ length: n - 1 }, (_, i) => `,"k${i}":true`).join("")}}`; // n keys including schema
    for (const [n, tooLarge] of [[CAPKEYS[kind] - 1, false], [CAPKEYS[kind], false], [CAPKEYS[kind] + 1, true]]) { const c = codeOf(kind, obj(n)); assert.equal(c === "JSON_TOO_LARGE", tooLarge, `keys ${n}: ${c}`); }
  });
  test(`caps (${kind}): array items ${CAPITEMS[kind]} -1 / 0 / +1`, () => {
    const arrOf = (n) => `{"schema":"${S[kind]}","x":[${Array.from({ length: n }, () => "true").join(",")}]}`;
    for (const [n, tooLarge] of [[CAPITEMS[kind] - 1, false], [CAPITEMS[kind], false], [CAPITEMS[kind] + 1, true]]) { const c = codeOf(kind, arrOf(n)); assert.equal(c === "JSON_TOO_LARGE", tooLarge, `items ${n}: ${c}`); }
  });
  test(`caps (${kind}): string length ${CAPSTR[kind]} -1 / 0 / +1`, () => {
    const str = (n) => `{"schema":"${S[kind]}","x":"${"a".repeat(n)}"}`;
    for (const [n, tooLarge] of [[CAPSTR[kind] - 1, false], [CAPSTR[kind], false], [CAPSTR[kind] + 1, true]]) { const c = codeOf(kind, str(n)); assert.equal(c === "JSON_TOO_LARGE", tooLarge, `string ${n}: ${c}`); }
  });
}
test("caps: field-specific limits (permissions 64, sharedWithPersonas 64, resolved text 4000, id 200, scanned length counts code units)", () => {
  const perms = (n) => factsObj({ membership: { tenantRef: TENANT, active: true, permissions: Array.from({ length: n }, (_, i) => `p${i}`) } });
  for (const [n, want] of [[63, true], [64, true], [65, false]]) { const r = M.parseFacts(txt(perms(n))); assert.equal(r.ok, want, `permissions ${n}: ${r.code}`); if (!want) assert.equal(r.code, "JSON_TOO_LARGE"); }
  const sw = (n) => requestObj({ memory: { layer: "personal", ownerRef: "U", sharedWithPersonas: Array.from({ length: n }, (_, i) => `p${i}`) } });
  for (const [n, want] of [[63, true], [64, true], [65, false]]) assert.equal(M.parseRequest(txt(sw(n))).ok, want, `sharedWithPersonas ${n}`);
  const text = (n) => resolvedObj({ items: [{ memoryRef: "A", text: "t".repeat(n) }] });
  for (const [n, want] of [[3999, true], [4000, true], [4001, false]]) { const r = M.parseResolved(txt(text(n))); assert.equal(r.ok, want, `text ${n}: ${r.code}`); }
  assert.equal(M.parseResolved(txt(resolvedObj({ items: [{ memoryRef: "A", text: "t".repeat(201) }] }))).ok, true, "only the text field may exceed 200");
  assert.equal(M.parseResolved(txt(resolvedObj({ items: [{ memoryRef: "m".repeat(201), text: "x" }] }))).code, "SCHEMA_INVALID");
  assert.equal(M.parseResolved(txt(resolvedObj({ items: [{ memoryRef: "A", text: "a\\nb\\tc\\r" }].map((x) => ({ ...x, text: "a\nb\tc\r" })) }))).ok, true, "decoded tab / newline / carriage return are allowed in resolved text only");
  assert.equal(M.parseResolved(txt(resolvedObj({ items: [{ memoryRef: "A", text: "a\u0000b" }] }))).code, "STRING_CHARACTER");
  assert.equal(M.parseResolved(txt(resolvedObj({ items: [{ memoryRef: "A", text: "a b" }] }))).code, "STRING_CHARACTER");
  assert.equal(M.parseFacts(txt(factsObj({ persona: "😀".repeat(100) }))).ok, true, "200 code units = 100 astral characters");
  assert.equal(M.parseFacts(txt(factsObj({ persona: "😀".repeat(101) }))).ok, false);
  // sharingGrants: the 200-item cap sits above what the 8192-unit text cap can carry, so the text cap is the effective limit
  const grant = (i) => ({ serverAuthorized: true, active: true, memoryRef: `M${i}`, persona: "p", ownerRef: "o" });
  let n = 0; while (txt(factsObj({ sharingGrants: Array.from({ length: n + 1 }, (_, i) => grant(i)) })).length <= CAPTXT.facts) n += 1;
  assert.equal(M.parseFacts(txt(factsObj({ sharingGrants: Array.from({ length: n }, (_, i) => grant(i)) }))).ok, true); assert.equal(M.parseFacts(txt(factsObj({ sharingGrants: Array.from({ length: n + 1 }, (_, i) => grant(i)) }))).code, "JSON_TOO_LARGE");
  assert.ok(n < 200, `effective sharingGrants capacity is ${n}`);
});
test("scanner is linear and non-recursive: huge nesting, whitespace, string and key floods finish quickly and never throw", () => {
  const cases = [["[".repeat(100000), 4096], ["{\"a\":".repeat(5000) + "1" + "}".repeat(5000), 65536], [" ".repeat(8192), 8192], ["[" + "true,".repeat(1500) + "true]", 8192], [`{"k":"${"\\u0041".repeat(1300)}"}`, 8192], [`{${Array.from({ length: 700 }, (_, i) => `"k${i}":true`).join(",")}}`, 8192]];
  for (const [text] of cases) for (const kind of KINDS) { const t0 = process.hrtime.bigint(); const r = PARSE[kind](text); const ms = Number(process.hrtime.bigint() - t0) / 1e6; assert.equal(r.ok, false); assert.ok(ms < 250, `${kind}: ${ms.toFixed(1)} ms for ${text.length} units`); }
  const deep = `{"schema":"${S.refs}","items":${"[".repeat(60000)}${"]".repeat(60000)}}`; assert.equal(M.parseMemoryRefs(deep).code, "JSON_TOO_LARGE");
  const deepSmall = "[".repeat(32000); assert.equal(codeOf("refs", deepSmall), "JSON_SYNTAX", "truncated deep nesting is a syntax error, never a stack overflow");
  assert.equal(codeOf("refs", "[".repeat(2000) + "]".repeat(2000)), "JSON_DEPTH");
});

// ================================================ 6. JSONTestSuite corpus and the JSON.parse differential =====================================
const SUITE = JSON.parse(fs.readFileSync(new URL("./fixtures/json-test-suite-parsing.json", import.meta.url), "utf8"));
const RESTRICTION = new Set(["JSON_TOO_LARGE", "JSON_DEPTH", "JSON_DUPLICATE_KEY", "JSON_FORBIDDEN_KEY", "KEY_CHARACTER", "STRING_CHARACTER", "STRING_SURROGATE", "NUMBER_NOT_ALLOWED", "SCHEMA_VERSION", "SCHEMA_INVALID", "SCHEMA_UNKNOWN_KEY", "SCHEMA_MISSING", "NULL_NOT_ALLOWED"]);
const ERR = Symbol("rejects");
const oracle = (t) => { try { return JSON.parse(t); } catch { return ERR; } };
const strip = (v) => (Array.isArray(v) ? v.map(strip) : v !== null && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, strip(v[k])])) : v);
function checkOne(kind, text) { // the differential properties; returns the result
  let r; try { r = PARSE[kind](text); } catch (e) { assert.fail(`${kind} threw ${e}`); }
  assert.ok(Object.isFrozen(r)); assert.ok(r.ok === true ? Object.keys(r).sort().join() === "ok,value" : Object.keys(r).sort().join() === "code,ok");
  if (text.length > CAPTXT[kind]) { assert.equal(r.code, "JSON_TOO_LARGE"); return r; }
  const o = oracle(text);
  if (o === ERR) { assert.equal(r.ok, false); assert.equal(r.code, "JSON_SYNTAX", `JSON.parse rejects, module must say JSON_SYNTAX: ${JSON.stringify(text).slice(0, 100)}`); }
  else if (r.ok) {
    const want = strip(o); for (const k of ["tenantRef", "membership", "orgPolicy"]) if (want && want[k] === null) delete want[k];
    assert.deepEqual(strip(JSON.parse(JSON.stringify(r.value))), want, `accepted tree must equal the oracle: ${JSON.stringify(text).slice(0, 100)}`);
  } else assert.ok(RESTRICTION.has(r.code), `JSON.parse accepts, module must return a documented restriction code, got ${r.code}: ${JSON.stringify(text).slice(0, 100)}`);
  return r;
}
test(`JSONTestSuite corpus (${SUITE.length} cases, vendored): every case, every kind: never throws, y_ accepted syntactically, n_ rejected, i_ coded, oracle agreement`, () => {
  let y = 0, n = 0, i = 0;
  for (const c of SUITE) for (const kind of KINDS) {
    const r = checkOne(kind, c.input);
    if (c.name.startsWith("n_")) { assert.equal(r.ok, false, `${c.name}`); n += kind === "facts" ? 1 : 0; }
    else if (c.name.startsWith("y_")) { y += kind === "facts" ? 1 : 0; if (c.input.length <= CAPTXT[kind]) assert.notEqual(r.code, "JSON_SYNTAX", `y_ case must not be a syntax error: ${c.name}`); }
    else i += kind === "facts" ? 1 : 0;
  }
  assert.deepEqual([y, n, i], [95, 188, 35]);
});
test("JSONTestSuite: y_ objects that need no restriction are not syntax errors and accepted ones equal JSON.parse", () => {
  const objectsOnly = SUITE.filter((c) => c.name.startsWith("y_") && c.input.trimStart().startsWith("{"));
  assert.ok(objectsOnly.length > 5);
  for (const c of objectsOnly) { const r = M.parseFacts(c.input); assert.notEqual(r.code, "JSON_SYNTAX", c.name); }
});

// ================================================ 7. seeded fuzzing ==========================================================================
const SEED = Number(process.env.FUZZ_SEED || 20261026);
const CASES = Number(process.env.FUZZ_CASES || 120000);
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ALPHA = ['"', "\\", "{", "}", "[", "]", ",", ":", "\u0000", "\u001f", "\u007f", " ", " ", "‮", "⁦", "﻿", "\ud800", "\udc00", "é", "0", "-", "1", "e", ".", "t", "n", "u", "/", " ", "\n", "\\u0041", "\\ud800", "\\udc00", "\\u0000", "\\n", "__proto__", "true", "null", "\\\"", "😀"];
test(`seeded fuzz: ${CASES} cases (seed ${SEED}); never throws, always terminates fast, accepted => oracle-equal, rejected => coded, frozen, no echo, no forbidden key / accessor`, () => {
  const rand = rng(SEED); const pick = (a) => a[Math.floor(rand() * a.length)]; const int = (n) => Math.floor(rand() * n);
  const docs = KINDS.map((k) => txt(BASE[k]())); const t0 = Date.now(); let accepted = 0; const byCode = {};
  const genValue = (d) => { const c = int(d > 4 ? 5 : 8); if (c === 0) return "true"; if (c === 1) return "null"; if (c === 2) return pick(["1", "-0", "01", "1.5e3", "-", "1e"]); if (c === 3 || c === 4) return `"${Array.from({ length: int(6) }, () => pick(ALPHA)).join("")}"`; if (c === 5) return `[${Array.from({ length: int(4) }, () => genValue(d + 1)).join(",")}]`; return `{${Array.from({ length: int(4) }, () => `"${pick(["a", "schema", "authenticated", "__proto__", "k\\u0041", "é", "id"])}":${genValue(d + 1)}`).join(",")}}`; };
  for (let n = 0; n < CASES; n += 1) {
    const kind = KINDS[n % KINDS.length]; let text;
    const mode = int(6);
    if (mode === 0) text = genValue(0);
    else {
      text = docs[KINDS.indexOf(kind)];
      for (let k = 0, m = 1 + int(3); k < m; k += 1) {
        const at = int(text.length + 1); const op = int(6);
        if (op === 0) text = text.slice(0, at) + pick(ALPHA) + text.slice(at + 1); else if (op === 1) text = text.slice(0, at) + text.slice(at + 1); else if (op === 2) text = text.slice(0, at) + pick(ALPHA) + text.slice(at);
        else if (op === 3) text = text.slice(0, at); else if (op === 4) text = text.slice(0, at) + ' ,"dup":true' + text.slice(at); else text = text.replace(/"(\w+)":/, (m0, k0) => (rand() < 0.5 ? `"${k0}":true,"${k0}":` : m0));
      }
    }
    const s0 = Date.now(); const r = checkOne(kind, text); if (Date.now() - s0 > 100) assert.fail(`slow case ${n}`);
    byCode[r.ok ? "OK" : r.code] = (byCode[r.ok ? "OK" : r.code] || 0) + 1;
    if (r.ok) { accepted += 1; const walk = (v) => { if (v !== null && typeof v === "object") { for (const k of Reflect.ownKeys(v)) { assert.ok(!["__proto__", "constructor", "prototype"].includes(k)); const d = Object.getOwnPropertyDescriptor(v, k); assert.ok("value" in d); walk(d.value); } assert.ok(Object.isFrozen(v)); } }; walk(r.value); }
  }
  console.log(`# fuzz seed=${SEED} cases=${CASES} accepted=${accepted} ms=${Date.now() - t0} codes=${JSON.stringify(byCode)}`);
  assert.ok(accepted > 100, `the fuzzer must exercise the accepting path (accepted ${accepted})`);
  assert.ok(Object.keys(byCode).length >= 10, "the fuzzer must reach many distinct outcomes");
});
test("exhaustive neighbourhood: truncation at every offset and every single-character hostile replacement of each valid document", () => {
  let count = 0;
  for (const kind of KINDS) {
    const t = txt(BASE[kind]());
    for (let cut = 0; cut < t.length; cut += 1) { const r = checkOne(kind, t.slice(0, cut)); assert.equal(r.ok, false); assert.equal(r.code, "JSON_SYNTAX"); count += 1; }
    const step = Math.max(1, Math.floor(t.length / 160));
    for (let at = 0; at < t.length; at += step) for (const ch of ALPHA) { checkOne(kind, t.slice(0, at) + ch + t.slice(at + 1)); count += 1; }
  }
  console.log(`# neighbourhood cases=${count}`);
});

// ================================================ 8. source guards ============================================================================
test("source guards: no JSON.parse / eval / Function / network / storage / clock / randomness / timers in the module; flags stay off; import-pure", () => {
  const src = fs.readFileSync(SRC, "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\/ .*$/gm, "");
  assert.doesNotMatch(src, /JSON\.parse|\beval\b|new Function|\bFunction\(|\bfetch\b|XMLHttpRequest|localStorage|sessionStorage|indexedDB|Date\.now|new Date|Math\.random|setTimeout|setInterval|performance\.now|process\.|require\(|import\(|crypto|document\.|window\./);
  assert.equal(M.PROVIDER_MEMORY_ENABLED, false); assert.equal(M.RENDER_CONTRACT_READY, false);
  assert.equal(M.renderMemoryBlock(F(), M.authorizeForPrompt(F(), REFS()), RES()).code, "RENDER_CONTRACT_PENDING");
  assert.equal(M.authorizeForPrompt(F(), REFS()) !== undefined, true);
  assert.deepEqual(Object.keys(M).sort(), ["ACTIONS", "BLOCK_HEADER", "DEL", "LAYERS", "LIMITS", "PERMISSION", "PROVIDER_MEMORY_ENABLED", "RENDER_CONTRACT_READY", "SAVE", "SCHEMAS", "TARGET", "USER_SOURCES", "asUntrusted", "authorizeForPrompt", "createModel", "defaultSettings", "deleteCopy", "evaluate", "isDeleted", "isSaved", "parseEvent", "parseFacts", "parseMemoryRefs", "parseRequest", "parseResolved", "reconcile", "renderMemoryBlock", "screenText", "step"], "exactly the contract's exports: five parsers added, no model parser / serialiser, no test seam");
});

// ================================================ 9. guard-removal (mutation) tests for every boundary rule ===================================
const lines = fs.readFileSync(SRC, "utf8").split("\n");
const mutate = (names, replace = {}) => lines.map((l) => { const n = names.find((x) => l.trimEnd().endsWith(`// G:${x}`)); return n ? (replace[n] ?? `/* removed ${n} */`) : l; }).join("\n");
const parseNames = { facts: "parseFacts", request: "parseRequest", event: "parseEvent", refs: "parseMemoryRefs", resolved: "parseResolved" };
const BP = {
  brand: (m) => { const log = []; const p = spy({}, log, { authenticated: true, ownerRef: "U", accountActive: true, persona: "customer" }); const f = m.parseFacts(txt(factsObj())).value; const r = m.parseRequest(txt(requestObj())).value; return m.evaluate(p, r).code === "UNTRUSTED_INPUT" && m.evaluate({ ...f }, r).code === "UNTRUSTED_INPUT" && m.evaluate(f, { ...r }).code === "UNTRUSTED_INPUT" && m.isSaved({ proposals: { M1: { phase: "saved" } } }, "M1") === false && m.step(m.createModel(), { type: "USER_DISMISSED", id: "M1" }, f).error === "UNTRUSTED_INPUT" && log.length === 0; },
  "scan-surrogate": (m) => m.parseFacts('{"a":"\\ud800x"}').code === "STRING_SURROGATE" && m.parseFacts('{"a":"\\ud800\\ud800"}').code === "STRING_SURROGATE",
  "scan-control": (m) => m.parseFacts('{"a":"\\u0000"}').code === "STRING_CHARACTER" && m.parseFacts('{"a":" "}').code === "STRING_CHARACTER" && m.parseFacts('{"a":"\\u202e"}').code === "STRING_CHARACTER",
  "scan-duplicate": (m) => m.parseFacts(txt(factsObj()).replace('"authenticated":true', '"authenticated":false,"authenticated":true')).code === "JSON_DUPLICATE_KEY" && m.parseFacts('{"a":true,"\\u0061":false}').code === "JSON_DUPLICATE_KEY",
  "scan-depth": (m) => m.parseMemoryRefs(`{"schema":"${S.refs}","x":[[[[]]]]}`).code === "JSON_DEPTH" && m.parseMemoryRefs("[".repeat(500) + "]".repeat(500)).code === "JSON_DEPTH",
  "scan-number": (m) => m.parseFacts('{"a":1}').code === "NUMBER_NOT_ALLOWED" && m.parseFacts(txt(factsObj()).replace('"authenticated":true', '"authenticated":true,"n":-1.5e3')).code === "NUMBER_NOT_ALLOWED",
  "scan-key": (m) => m.parseFacts('{"é":true}').code === "KEY_CHARACTER" && m.parseFacts('{"__proto__":true}').code === "JSON_FORBIDDEN_KEY" && m.parseFacts('{"a b":true}').code === "KEY_CHARACTER",
  "scan-size": (m) => m.parseRequest(padTo(txt(requestObj()), CAPTXT.request + 1)).code === "JSON_TOO_LARGE" && m.parseRequest(padTo(txt(requestObj()), CAPTXT.request)).ok === true,
  "schema-enum": (m) => m.parseRequest(txt(requestObj({ action: "wipe" }))).code === "SCHEMA_INVALID" && m.parseRequest(txt(requestObj({ intent: { source: "model_suggested" } }))).code === "SCHEMA_INVALID",
  "schema-unknown-key": (m) => m.parseFacts(txt(factsObj({ guardian: true }))).code === "SCHEMA_UNKNOWN_KEY" && m.parseEvent(txt(eventObj({ extra: true }))).code === "SCHEMA_UNKNOWN_KEY",
  "schema-missing": (m) => m.parseFacts(txt((({ ownerRef, ...r }) => r)(factsObj()))).code === "SCHEMA_MISSING" && m.parseRequest(txt(requestObj({ memory: { layer: "personal" } }))).code === "SCHEMA_MISSING",
  "schema-null": (m) => m.parseFacts(txt(factsObj({ memoryEnabled: null }))).code === "NULL_NOT_ALLOWED" && m.parseFacts(txt(factsObj({ tenantRef: null }))).ok === true && !Object.hasOwn(m.parseFacts(txt(factsObj({ tenantRef: null }))).value, "tenantRef"),
  "schema-version": (m) => m.parseFacts(txt(factsObj({ schema: "howdi.b09.facts.v2" }))).code === "SCHEMA_VERSION" && m.parseFacts(txt(factsObj({ schema: S.request }))).code === "SCHEMA_VERSION",
  "id-rule": (m) => m.parseFacts(txt(factsObj({ ownerRef: "" }))).ok === false && m.parseFacts(txt(factsObj({ ownerRef: "   " }))).ok === false && m.parseFacts(txt(factsObj({ ownerRef: "x".repeat(201) }))).ok === false && m.parseFacts(txt(factsObj({ ownerRef: "ok" }))).ok === true,
};
const BREPL = {
  brand: "const trusted = () => true; // mutant: every object is trusted",
  "scan-surrogate": '      if (high) high = false; // mutant: no pairing check',
  "scan-control": '      if (false) R("STRING_CHARACTER"); // mutant',
  "scan-duplicate": '      if (restrict === null) { f.v[f.key] = v; } // mutant: last duplicate wins',
  "scan-depth": '        if (false) R("JSON_DEPTH"); // mutant',
  "scan-number": '        i = j; complete(null); state = 1; // mutant: numbers silently accepted',
  "scan-key": '      /* mutant: no key checks */',
  "schema-enum": '    case "enum": return v; // mutant',
  "schema-null": '        if (v[k] === null) continue; // mutant: null accepted everywhere',
  "id-rule": '    case "id": return typeof v === "string" ? v : bad("SCHEMA_INVALID"); // mutant',
};
const failingB = (m) => Object.entries(BP).filter(([, fn]) => { try { return fn(m) !== true; } catch { return true; } }).map(([n]) => n);
test("mutation: every boundary rule is marked exactly once and the unmodified module passes every adversarial probe", () => {
  const text = lines.join("\n");
  for (const n of Object.keys(BP)) assert.equal(text.split("\n").filter((l) => l.trimEnd().endsWith(`// G:${n}`)).length, 1, `guard ${n}`);
  assert.deepEqual(failingB(M), []);
});
for (const name of Object.keys(BP)) {
  test(`mutation: removing boundary guard '${name}' is detected`, async () => {
    const m = await load(mutate([name], BREPL), `m-${name}`);
    const hit = failingB(m); assert.ok(hit.includes(name), `removing ${name} went undetected by its own probe (failing: ${hit})`);
  });
}
test("the permissive (brand-removed) copy used by the legacy suite is permissive, and the real module is not", async () => {
  const perm = await load(mutate(["brand"], { brand: "const trusted = () => true; // permissive" }), "perm");
  assert.equal(perm.evaluate(factsObj(), requestObj()).code === "UNTRUSTED_INPUT", false, "plain objects reach the policy in the test-only copy");
  assert.equal(M.evaluate(factsObj(), requestObj()).code, "UNTRUSTED_INPUT");
});
