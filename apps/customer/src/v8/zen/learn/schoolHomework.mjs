// Strict UI checks for the existing School Homework responses.
// These validate what the frontend claims; they do not grant permissions.
const fail = () => { throw Object.assign(new Error("The homework response was incomplete. Refresh the homework screen before retrying."), { code: "INVALID_RESPONSE" }); };
const nonEmpty = (value) => typeof value === "string" && value.trim().length > 0;
const isDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`))
  && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;

export const isHomeworkCode = (value) => /^HW-[A-Z2-7]{6}$/.test(String(value || ""));

export function parseHomeworkCreateReceipt(out, expected) {
  if (!out || typeof out !== "object" || !isHomeworkCode(out.code)
    || out.year !== expected.year || out.class !== expected.class || out.section !== expected.section
    || out.subject !== expected.subject || out.title !== expected.title || out.due_on !== expected.due_on) fail();
  return { code: out.code, year: out.year, class: out.class, section: out.section,
    subject: out.subject, title: out.title, due_on: out.due_on };
}

export function parseHomeworkSubmissions(out, code) {
  if (!out || typeof out !== "object" || out.homework !== code || !nonEmpty(out.title)
    || !isDate(out.due_on) || !Number.isSafeInteger(out.submitted)
    || !Number.isSafeInteger(out.students) || out.submitted < 0 || out.students < out.submitted
    || !Array.isArray(out.submissions) || out.submissions.length !== out.students) fail();
  const seen = new Set();
  const submissions = out.submissions.map((row) => {
    if (!row || !nonEmpty(row.admission_no) || !nonEmpty(row.name) || seen.has(row.admission_no)
      || !["not_submitted", "submitted", "returned", "reviewed"].includes(row.status)
      || typeof row.late !== "boolean" || !(row.body === null || (typeof row.body === "string" && row.body.length <= 2000))
      || typeof row.feedback !== "string" || row.feedback.length > 500
      || !(row.submitted_at === null || (typeof row.submitted_at === "string" && Number.isFinite(Date.parse(row.submitted_at))))) fail();
    seen.add(row.admission_no);
    return { admission_no: row.admission_no, name: row.name, status: row.status, late: row.late,
      body: row.body, feedback: row.feedback, submitted_at: row.submitted_at };
  });
  if (submissions.filter((row) => row.status !== "not_submitted").length !== out.submitted) fail();
  return { homework: code, title: out.title, due_on: out.due_on, submitted: out.submitted, students: out.students, submissions };
}

export function parseHomeworkReviewReceipt(out, code, student, decision) {
  if (!out || typeof out !== "object" || out.homework !== code || out.student !== student || out.status !== decision) fail();
  return { homework: code, student, status: decision };
}

export function parseHomeworkSubmitReceipt(out, code) {
  if (!out || typeof out !== "object" || out.homework !== code || out.status !== "submitted"
    || typeof out.late !== "boolean" || typeof out.resubmitted !== "boolean") fail();
  return { homework: code, status: "submitted", late: out.late, resubmitted: out.resubmitted };
}
