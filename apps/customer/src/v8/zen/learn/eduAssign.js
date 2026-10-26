// EDU006 teacher assignment — pure logic (no React, no network), unit-tested in tests/edu006-assign.test.mjs.
// Contract (Codex e9fdb6a, docs/school/API-CONTRACT.md §3.2):
//   GET  /classes             members.view      sections[].class_teacher: "@handle" | null
//   GET  /subjects/teachers   members.view      { year, assignments: [{ class, section, subject, teacher: "@handle" | null }] }
//   POST /sections/class-teacher  school.structure  { class, section, teacher? }   teacher omitted = remove
//   POST /subjects/teacher        school.structure  { class, section, subject, teacher? }
// The server is the only authority on who may read or change assignments. Nothing here hides or grants anything.

export const HANDLE_RE = /^@?[a-z0-9._-]{2,40}$/i;
export const normHandle = (h) => { const t = String(h || "").trim().replace(/^@/, "").toLowerCase(); return t ? `@${t}` : ""; };
const norm = (s) => String(s || "").trim();

// Field checks against what the SERVER listed for this school and year. Returns { field: message }.
export function checkAssign(form, { classes = [], subjects = null } = {}) {
  const e = {};
  const cls = classes.find((c) => c.label.toLowerCase() === norm(form.class).toLowerCase());
  if (!norm(form.class)) e.class = "Enter the class.";
  else if (!cls) e.class = "That class isn't in this year's list.";
  if (!norm(form.section)) e.section = "Enter the section.";
  else if (cls && !cls.sections.some((s) => s.name.toUpperCase() === norm(form.section).toUpperCase())) e.section = `${cls.label} has no section ${norm(form.section).toUpperCase()}.`;
  if (subjects) {
    if (!norm(form.subject)) e.subject = "Enter the subject code.";
    else if (!subjects.some((s) => s.code.toUpperCase() === norm(form.subject).toUpperCase())) e.subject = "That subject code isn't in this year's list.";
  }
  if (!norm(form.teacher)) e.teacher = "Enter the teacher's @handle.";
  else if (!HANDLE_RE.test(norm(form.teacher))) e.teacher = "A @handle uses 2–40 letters, numbers, dots, dashes or underscores.";
  return e;
}

// Request bodies. `remove` omits `teacher`, which the server treats as "no teacher".
export function classTeacherBody(form, { remove = false } = {}) {
  const b = { class: norm(form.class), section: norm(form.section).toUpperCase() };
  if (!remove) b.teacher = normHandle(form.teacher);
  return b;
}
export function subjectTeacherBody(form, { remove = false } = {}) {
  const b = { class: norm(form.class), section: norm(form.section).toUpperCase(), subject: norm(form.subject).toUpperCase() };
  if (!remove) b.teacher = normHandle(form.teacher);
  return b;
}

// Subject assignments grouped by class and section, in the server's order. Subject names come from GET /subjects.
export function groupAssignments(assignments = [], subjects = []) {
  const names = Object.fromEntries(subjects.map((s) => [s.code, s.name]));
  const groups = [];
  for (const a of assignments) {
    const key = `${a.class} · Section ${a.section}`;
    let g = groups.find((x) => x.key === key);
    if (!g) { g = { key, class: a.class, section: a.section, rows: [] }; groups.push(g); }
    g.rows.push({ ...a, name: names[a.subject] || a.subject, teacher: a.teacher || null });
  }
  return groups;
}

export const NOT_ASSIGNED = "Not assigned";
export const classTeacherText = (t) => (t ? `Class teacher ${t}` : "No class teacher yet"); // wording as approved in the EDU006 visual

// Server refusal -> words. The SELECTED TEACHER not being a member (404 NOT_A_MEMBER from the service) is different from the
// CURRENT USER not being a member of the school (403 NOT_A_MEMBER from the route): keep both messages distinct.
export function assignErrorText(e, fallback) {
  if (e && e.code === "NOT_A_MEMBER" && e.status === 404) return "That person isn't an active member of this school.";
  return fallback(e);
}
