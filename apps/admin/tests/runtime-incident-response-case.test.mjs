import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { incidentCasePrefill } from "../src/screens/incident-case-prefill.mjs";

test("runtime event reference can prefill only a bounded platform response case", () => {
  assert.deepEqual(incidentCasePrefill({ incident_ref: `RI-${"a".repeat(32)}`, event_type: "DB_AUTH_FAILURE" }), {
    module: "PLATFORM", subject: "Runtime event DB_AUTH_FAILURE", referenceType: "RUNTIME_INCIDENT",
    referenceId: `RI-${"a".repeat(32)}`,
  });
  assert.equal(incidentCasePrefill({ incident_ref: "RI-internal-uuid", event_type: "DB_AUTH_FAILURE" }), null);
  assert.equal(incidentCasePrefill({ incident_ref: `RI-${"a".repeat(32)}`, event_type: "email@private.test" }), null);
  assert.equal(incidentCasePrefill({ incident_ref: `RI-${"a".repeat(32)}`, event_type: "A".repeat(61) }), null);
});

test("runtime feed offers response-case flow only to staff who can update support cases", async () => {
  const runtime = await readFile(new URL("../src/screens/RuntimeIncidents.jsx", import.meta.url), "utf8");
  const moreAdmin = await readFile(new URL("../src/screens/MoreAdmin.jsx", import.meta.url), "utf8");
  const cases = await readFile(new URL("../src/screens/Cases.jsx", import.meta.url), "utf8");
  const prefill = await readFile(new URL("../src/screens/incident-case-prefill.mjs", import.meta.url), "utf8");
  assert.match(runtime, /holds\(grants,\s*"support\.case\.read"\)\s*&&\s*holds\(grants,\s*"support\.case\.update"\)/);
  assert.match(runtime, /href\("x\/support-cases",\s*\{\s*incident_ref:/);
  assert.match(moreAdmin, /<RuntimeIncidents grants=\{grants\}/);
  assert.match(cases, /incidentCasePrefill\(params\)/);
  assert.match(prefill, /referenceType:\s*"RUNTIME_INCIDENT"/);
  assert.match(cases, /call\("\/api\/admin\/support-cases"/);
});
