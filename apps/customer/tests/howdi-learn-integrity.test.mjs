// Learn Frontend Component & Security Integrity Suite
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEARN_DIR = path.resolve(__dirname, "../src/v8/learn");

const EXPECTED_FILES = [
  "V8Learn.jsx",
  "LearnDiscovery.jsx",
  "CourseDetail.jsx",
  "LessonPlayer.jsx",
  "StudentDashboard.jsx",
  "TeacherWorkspace.jsx",
  "SchoolPortal.jsx",
  "RoleApply.jsx",
  "eduAssign.js",
  "learnApi.js",
  "learn.css",
];

test("learn integrity: all required Learn-owned files exist and are populated", () => {
  for (const file of EXPECTED_FILES) {
    const fullPath = path.join(LEARN_DIR, file);
    assert.ok(fs.existsSync(fullPath), `Missing file: ${file}`);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 200, `File ${file} is unexpectedly small (${stat.size} bytes)`);
  }
});

test("privacy authority rule: frontend files never expose numeric user_id, master_id, or internal keys", () => {
  for (const file of EXPECTED_FILES) {
    if (file.endsWith(".css")) continue;
    const content = fs.readFileSync(path.join(LEARN_DIR, file), "utf8");
    // Strip comments to only check code
    const code = content.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

    assert.doesNotMatch(code, /["']user_id["']\s*:/, `${file} exposes user_id`);
    assert.doesNotMatch(code, /["']master_id["']\s*:/, `${file} exposes master_id`);
    assert.doesNotMatch(code, /currentUser\.id\b/, `${file} references internal user id`);
  }
});

test("safe money authority rule: money surfaces clearly state payment gateway is disconnected / records only", () => {
  const schoolPortal = fs.readFileSync(path.join(LEARN_DIR, "SchoolPortal.jsx"), "utf8");
  assert.match(schoolPortal, /payment gateway is not connected/i);
  assert.match(schoolPortal, /Records Only/i);

  const teacherWorkspace = fs.readFileSync(path.join(LEARN_DIR, "TeacherWorkspace.jsx"), "utf8");
  assert.match(teacherWorkspace, /Recorded HPay/i);
});

test("responsive design tokens: learn.css includes required breakpoints", () => {
  const css = fs.readFileSync(path.join(LEARN_DIR, "learn.css"), "utf8");
  assert.match(css, /@media\s*\(max-width:\s*600px\)/, "CSS must support mobile screens (~390px)");
  assert.match(css, /@media\s*\(min-width:\s*1280px\)/, "CSS must support desktop screens (1280px)");
  assert.match(css, /--v8l:/, "CSS must define Learn color tokens");
  assert.match(css, /--v8l-cobalt:/, "CSS must define Cobalt accent token");
});

test("accessibility: interactive elements and progress indicators include ARIA roles", () => {
  const v8Learn = fs.readFileSync(path.join(LEARN_DIR, "V8Learn.jsx"), "utf8");
  assert.match(v8Learn, /aria-label=/);

  const discovery = fs.readFileSync(path.join(LEARN_DIR, "LearnDiscovery.jsx"), "utf8");
  assert.match(discovery, /role="tablist"/);
  assert.match(discovery, /aria-selected=/);
  assert.match(discovery, /role="progressbar"/);

  const studentDash = fs.readFileSync(path.join(LEARN_DIR, "StudentDashboard.jsx"), "utf8");
  assert.match(studentDash, /role="progressbar"/);
  assert.match(studentDash, /aria-valuemin=/);
  assert.match(studentDash, /aria-valuemax=/);
});

test("School OS integration: EDU006 teacher assignment and SC02 attendance controls present", () => {
  const schoolPortal = fs.readFileSync(path.join(LEARN_DIR, "SchoolPortal.jsx"), "utf8");
  assert.match(schoolPortal, /classTeacherBody/);
  assert.match(schoolPortal, /groupAssignments/);
  assert.match(schoolPortal, /Attendance \(SC02\)/);
  assert.match(schoolPortal, /Timetable \(INS003\)/);
  assert.match(schoolPortal, /Homework \(EDU016\)/);
  assert.match(schoolPortal, /Notices \(SC04\)/);
});
