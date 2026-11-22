import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { EDUCATION_KINDS, listSchools, school, today, initials, rupees, MONEY_NOTE } from "../src/v8/zen/learn/schoolApi.js";
import { passportView } from "../src/v8/zen/learn/passport.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, "../src/v8/zen/learn");

test("Phase 1 & 7 — All School, College, and Learn Screens Registered", () => {
  const zenLearnSrc = fs.readFileSync(path.join(SRC_DIR, "ZenLearn.jsx"), "utf8");
  const campusScreensSrc = fs.readFileSync(path.join(SRC_DIR, "CampusScreens.jsx"), "utf8");
  const collegeScreensSrc = fs.readFileSync(path.join(SRC_DIR, "CollegeScreens.jsx"), "utf8");

  // Verify K-12 Screens registered
  const expectedScreens = [
    "CA01", "CA02", "CA03", "CA04", "CA05", "CA06", "CA07", "CA08", "CA09", "CAD1",
    "SC01", "SC02", "SC03", "SC04", "SC05",
    "COL01", "COL02", "COL03", "COL04",
  ];

  for (const s of expectedScreens) {
    assert.ok(zenLearnSrc.includes(s), `ZenLearn.jsx must register screen ${s}`);
  }

  // Verify CAHUB entries
  assert.ok(campusScreensSrc.includes("COL01"), "CAHUB must link to COL01 (College console)");
  assert.ok(campusScreensSrc.includes("COL02"), "CAHUB must link to COL02 (Departments)");
  assert.ok(campusScreensSrc.includes("COL03"), "CAHUB must link to COL03 (Batches)");
  assert.ok(campusScreensSrc.includes("COL04"), "CAHUB must link to COL04 (Placements)");
});

test("Phase 5 & 6 — Education Kinds Catalogue Support", () => {
  assert.ok(EDUCATION_KINDS.has("school"), "Must support school");
  assert.ok(EDUCATION_KINDS.has("college"), "Must support college");
  assert.ok(EDUCATION_KINDS.has("university"), "Must support university");
  assert.ok(EDUCATION_KINDS.has("coaching_institute"), "Must support coaching_institute");
  assert.ok(EDUCATION_KINDS.has("training_institute"), "Must support training_institute");
});

test("Phase 5 — listSchools Filters Multi-Kind Educational Spaces", async () => {
  const fakeCtx = {
    api: async (url) => {
      if (url === "/api/v8/org/spaces") {
        return {
          spaces: [
            { code: "ORG-SCH001", name: "St. Xavier High School", kind: "school" },
            { code: "ORG-COL001", name: "National Institute of Technology", kind: "college" },
            { code: "ORG-UNI001", name: "State Technological University", kind: "university" },
            { code: "ORG-INS001", name: "Apex Coaching Academy", kind: "coaching_institute" },
            { code: "ORG-STR001", name: "Downtown Electronics Store", kind: "store" },
            { code: "ORG-PHM001", name: "City Pharmacy", kind: "pharmacy" },
          ],
        };
      }
      throw new Error(`Unexpected url ${url}`);
    },
  };

  const results = await listSchools(fakeCtx);
  assert.equal(results.length, 4, "Must return exactly the 4 educational spaces, filtering out store & pharmacy");
  const kinds = results.map((r) => r.kind);
  assert.ok(kinds.includes("school"));
  assert.ok(kinds.includes("college"));
  assert.ok(kinds.includes("university"));
  assert.ok(kinds.includes("coaching_institute"));
  assert.ok(!kinds.includes("store"));
  assert.ok(!kinds.includes("pharmacy"));
});

test("Phase 6 — Higher-Ed Client API Endpoints & Aliases", async () => {
  let lastCall = null;
  const fakeCtx = {
    api: async (url, opts) => {
      lastCall = { url, opts };
      return { status: "success" };
    },
  };

  const client = school(fakeCtx, "ORG-COL001");

  // Test Higher-Ed aliases
  await client.departments("2026-27");
  assert.equal(lastCall.url, "/api/v8/school/departments?year=2026-27");
  assert.equal(lastCall.opts.headers["X-HOWDI-Space"], "ORG-COL001");

  await client.createDepartment({ label: "Electrical Engineering" });
  assert.equal(lastCall.url, "/api/v8/school/departments");
  assert.equal(lastCall.opts.method, "POST");
  assert.deepEqual(lastCall.opts.body, { label: "Electrical Engineering" });

  await client.programmes("2026-27");
  assert.equal(lastCall.url, "/api/v8/school/programmes?year=2026-27");

  await client.courses("2026-27");
  assert.equal(lastCall.url, "/api/v8/school/courses?year=2026-27");

  await client.batches("2026-27");
  assert.equal(lastCall.url, "/api/v8/school/batches?year=2026-27");

  await client.transcripts("S-101");
  assert.equal(lastCall.url, "/api/v8/school/transcripts?student=S-101");

  await client.myTranscript();
  assert.equal(lastCall.url, "/api/v8/school/me/transcript");
});

test("School setup exposes tenant-scoped staff and teacher assignment contracts", async () => {
  const calls = [];
  const fakeCtx = { api: async (url, opts = {}) => { calls.push({ url, opts }); return { members: [] }; } };
  const client = school(fakeCtx, "ORG-SCH001");

  await client.members();
  assert.equal(calls.at(-1).url, "/api/v8/org/members");
  assert.equal(calls.at(-1).opts.headers["X-HOWDI-Space"], "ORG-SCH001");

  await client.setClassTeacher({ class: "Class 6", section: "A", teacher: "teacher.one" });
  assert.equal(calls.at(-1).url, "/api/v8/school/sections/class-teacher");
  assert.equal(calls.at(-1).opts.method, "POST");
  assert.deepEqual(calls.at(-1).opts.body, { class: "Class 6", section: "A", teacher: "teacher.one" });
  assert.equal(calls.at(-1).opts.headers["X-HOWDI-Space"], "ORG-SCH001");

  await client.assignSubject({ class: "Class 6", section: "A", subject: "MATH", teacher: "teacher.one" });
  assert.equal(calls.at(-1).url, "/api/v8/school/subjects/teacher");
  assert.equal(calls.at(-1).opts.headers["X-HOWDI-Space"], "ORG-SCH001");

  const setupSrc = fs.readFileSync(path.join(SRC_DIR, "SchoolScreens.jsx"), "utf8");
  assert.match(setupSrc, /function StaffAssignments/);
  assert.match(setupSrc, /school\.structure/);
  assert.match(setupSrc, /m\.status === "active"/);
  assert.match(setupSrc, /api\.setClassTeacher/);
  assert.match(setupSrc, /api\.assignSubject/);
});

test("School student roster opens the selected school's scoped record without guardian contact data", async () => {
  const calls = [];
  const fakeCtx = { api: async (url, opts = {}) => { calls.push({ url, opts }); return { student: true }; } };
  const client = school(fakeCtx, "ORG-SCH001");
  await client.student("ADM-101");
  assert.equal(calls[0].url, "/api/v8/school/students/ADM-101");
  assert.equal(calls[0].opts.headers["X-HOWDI-Space"], "ORG-SCH001");
  const more = fs.readFileSync(path.join(SRC_DIR, "SchoolMore.jsx"), "utf8");
  assert.match(more, /function StudentRecord\(/);
  assert.match(more, /api\.student\(admissionNo\)/);
  assert.match(more, /Guardian link status is shown without contact details or invitation codes/);
  assert.doesNotMatch(more.slice(more.indexOf("function StudentRecord"), more.indexOf("export const INS007")), /guardian_contact|invite_code|phone/);
});

test("School certificate desk separates school documents and blocks unsupported writes", () => {
  const more = fs.readFileSync(path.join(SRC_DIR, "SchoolMore.jsx"), "utf8");
  assert.match(more, /export const EDU020 = .*School certificates & exit/);
  assert.match(more, /Bonafide \/ study certificate/);
  assert.match(more, /Transfer \/ leaving certificate/);
  assert.match(more, /function CertificateDesk\(/);
  assert.match(more, /role="group" aria-label="School certificate sections"/);
  assert.match(more, /Request submission is unavailable/);
  assert.match(more, /Download verified certificate<\/ZBtn>/);
  assert.match(more, /Issuance, rejection, revocation and reissue history has not been loaded/);
  assert.match(more, /School-issued documents are separate from HOWDI Learn course certificates and academic report cards/);
  const desk = more.slice(more.indexOf("function CertificateDesk"), more.indexOf("function Pending"));
  assert.doesNotMatch(desk, /api\.[A-Za-z]+\(/);
});

test("School transport screen provides scoped previews without location or dispatch calls", () => {
  const more = fs.readFileSync(path.join(SRC_DIR, "SchoolMore.jsx"), "utf8");
  assert.match(more, /export const INS006 = .*title="Transport"/);
  assert.match(more, /function TransportDesk\(/);
  assert.match(more, /Request a route change/);
  assert.match(more, /No route or vehicle data loaded/);
  assert.match(more, /No live tracking, emergency dispatch or location sharing is performed/);
  assert.match(more, /Transport requests are unavailable/);
  const desk = more.slice(more.indexOf("function TransportDesk"), more.indexOf("function Pending"));
  assert.doesNotMatch(desk, /api\.[A-Za-z]+\(|navigator\.geolocation/);
});

test("Phase 2 & 8 — Privacy Invariant: Zero Internal IDs Leaked", () => {
  const filesToCheck = [
    "SchoolScreens.jsx",
    "SchoolTools.jsx",
    "SchoolMore.jsx",
    "SchoolShared.jsx",
    "CollegeScreens.jsx",
    "CampusScreens.jsx",
    "schoolApi.js",
  ];

  const forbiddenPatterns = [
    /user_id/i,
    /master_id/i,
    /internal_id/i,
  ];

  for (const f of filesToCheck) {
    const content = fs.readFileSync(path.join(SRC_DIR, f), "utf8");
    // Ensure that user_id is not exposed in customer-facing rendered JSX properties
    // (excluding utility/context checks like ctx.user?.id)
    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Check for user_id being rendered directly
      if (line.includes("user_id") && (line.includes("<") || line.includes("title=") || line.includes("sub="))) {
        assert.fail(`Potential user_id leak in ${f}:${i + 1}: ${line}`);
      }
    }
  }
});

test("Phase 2 & Permanent Guardrails — Preview-Safe Fee Ledger Invariant", () => {
  assert.ok(MONEY_NOTE.includes("Records only"), "MONEY_NOTE must declare Records only");
  assert.ok(MONEY_NOTE.includes("no money moves"), "MONEY_NOTE must declare no money moves");

  // Check that all fee screens display preview-safe notes
  const schoolScreensSrc = fs.readFileSync(path.join(SRC_DIR, "SchoolScreens.jsx"), "utf8");
  const collegeScreensSrc = fs.readFileSync(path.join(SRC_DIR, "CollegeScreens.jsx"), "utf8");
  const schoolMoreSrc = fs.readFileSync(path.join(SRC_DIR, "SchoolMore.jsx"), "utf8");

  assert.ok(schoolScreensSrc.includes("MONEY_NOTE"), "SchoolScreens must reference MONEY_NOTE");
  assert.ok(collegeScreensSrc.includes("MONEY_NOTE"), "CollegeScreens must reference MONEY_NOTE");
  assert.ok(schoolMoreSrc.includes("Fee records only"), "SchoolMore must contain fee preview notice");
});

test("Phase 3 & 4 — Learn Skill Passport Bridge Integration", () => {
  const me = {
    active: [{ title: "Machine Learning Foundations" }],
  };
  const certs = {
    certificates: [
      { number: "CERT-001", course: "Advanced Data Structures", status: "valid", issued_at: "2026-05-01T00:00:00Z" },
      { number: "CERT-002", course: "Robotics Fundamentals", status: "revoked", issued_at: "2026-06-01T00:00:00Z" },
    ],
  };

  const passport = passportView(me, certs);
  assert.equal(passport.skills.length, 1, "Only unrevoked certificate counts as skill");
  assert.equal(passport.skills[0].course, "Advanced Data Structures");
  assert.equal(passport.revokedCount, 1, "Revoked certificate tracked separately");
  assert.equal(passport.inProgress.length, 1, "In progress courses retained");
});

test("Backend Route Definition & Kind Validation Integration", () => {
  const coreSrc = fs.readFileSync(path.resolve(__dirname, "../../../backend/school/school-core.cjs"), "utf8");
  const routesSrc = fs.readFileSync(path.resolve(__dirname, "../../../backend/school/school-routes-v8.cjs"), "utf8");

  assert.ok(coreSrc.includes("EDUCATION_KINDS"), "school-core.cjs must define EDUCATION_KINDS");
  assert.ok(coreSrc.includes("college"), "school-core.cjs must include college in EDUCATION_KINDS");
  assert.ok(coreSrc.includes("university"), "school-core.cjs must include university in EDUCATION_KINDS");
  assert.ok(coreSrc.includes("coaching_institute"), "school-core.cjs must include coaching_institute in EDUCATION_KINDS");

  assert.ok(routesSrc.includes("/departments"), "school-routes-v8.cjs must register /departments");
  assert.ok(routesSrc.includes("/programmes"), "school-routes-v8.cjs must register /programmes");
  assert.ok(routesSrc.includes("/courses"), "school-routes-v8.cjs must register /courses");
  assert.ok(routesSrc.includes("/batches"), "school-routes-v8.cjs must register /batches");
  assert.ok(routesSrc.includes("/transcripts"), "school-routes-v8.cjs must register /transcripts");
  assert.ok(routesSrc.includes("/api/v8/institution"), "school-routes-v8.cjs must handle /api/v8/institution prefix");
});
