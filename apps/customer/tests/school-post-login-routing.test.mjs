import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { schoolPostLoginScreen } from "../src/v8/zen/learn/schoolPostLogin.mjs";

test("active school correspondent, principal and admin memberships open the existing School console", () => {
  for (const role of ["owner", "principal", "school_admin"]) {
    assert.equal(schoolPostLoginScreen([{ code: "ORG-KHM-1", kind: "school", role }]), "CA04");
  }
});

test("an active student membership opens the existing student day screen", () => {
  assert.equal(schoolPostLoginScreen([{ code: "ORG-KHM-1", kind: "school", role: "student" }]), "CA08");
});

test("non-school and unsupported school roles stay on canonical Home", () => {
  assert.equal(schoolPostLoginScreen([{ code: "ORG-KHM-1", kind: "store", role: "owner" }]), null);
  assert.equal(schoolPostLoginScreen([{ code: "ORG-KHM-1", kind: "school", role: "teacher" }]), null);
  assert.equal(schoolPostLoginScreen([{ code: "ORG-KHM-1", kind: "school", role: "guardian" }]), null);
});

test("multiple school memberships are not selected by response order", () => {
  assert.equal(schoolPostLoginScreen([
    { code: "ORG-KHM-1", kind: "school", role: "principal" },
    { code: "ORG-KHM-2", kind: "school", role: "student" },
  ]), null);
});

test("multiple role rows for one school remain on Home until the user chooses a context", () => {
  assert.equal(schoolPostLoginScreen([
    { code: "ORG-KHM-1", kind: "school", role: "principal" },
    { code: "ORG-KHM-1", kind: "school", role: "teacher" },
  ]), null);
});

test("incomplete or malformed membership DTOs never select a School route", () => {
  for (const dto of [undefined, null, {}, [], [null], [{ kind: "school", role: "principal" }], [{ code: "ORG-KHM-1", kind: "school", role_label: "Principal" }]]) {
    assert.equal(schoolPostLoginScreen(dto), null);
  }
});

test("App routes only after a signed-in session reads the server membership DTO", async () => {
  const appPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/App.jsx");
  const source = await readFile(appPath, "utf8");
  assert.match(source, /\/api\/v8\/org\/spaces/);
  assert.match(source, /connectAuth\.phase !== "signed_in"/);
  assert.match(source, /schoolPostLoginScreen\(payload\?\.spaces\)/);
  assert.match(source, /schoolPostLoginSkipBoundaryRef\.current === boundary/);
  assert.match(source, /if \(screen\) openZen\("learn", screen\)/);
});

test("CA08 and CA01 pass the navigation callback used by homework actions", async () => {
  const screensPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/v8/zen/learn/SchoolScreens.jsx");
  const source = await readFile(screensPath, "utf8");
  assert.match(source, /function StudentDay\(\{ api, back, depth, go \}\)/);
  assert.equal((source.match(/<StudentDay api=\{api\} back=\{back\} depth=\{depth\} go=\{go\} \/>/g) || []).length, 2);
  assert.match(source, /Ticking homework is a temporary reminder on this screen\. It is not saved to your school account\./);
});
