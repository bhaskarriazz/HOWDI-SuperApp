// Strict, frontend-side checks for the existing School Results API contract.
// The server remains authoritative for membership, class assignment and each
// workflow transition; these helpers keep the UI from claiming a write worked
// when its response does not account for the request.

const fail = () => { throw new Error("The results response was incomplete. Refresh results before trying again."); };
const nonEmpty = (value) => typeof value === "string" && value.trim().length > 0;
const sameNumber = (left, right) => typeof left === "number" && Number.isFinite(left) && left === Number(right);
const validAmount = (value, maximum) => typeof value === "number" && Number.isFinite(value)
  && value >= 0 && value <= Number(maximum) && Math.round(value * 100) / 100 === value;
const states = new Set(["draft", "submitted", "returned", "hod_approved", "principal_approved", "published"]);
const yearOrNull = (value) => nonEmpty(value) ? value.trim() : null;

export function parseAssessments(out) {
  if (!out || typeof out !== "object" || !Array.isArray(out.assessments)
    || !(out.next_cursor == null || typeof out.next_cursor === "string")) fail();
  const assessments = out.assessments.map((row) => {
    if (!row || typeof row !== "object" || !/^ASM-[A-Z2-7]{6}$/.test(row.code || "")
      || !nonEmpty(row.class) || !nonEmpty(row.section) || !nonEmpty(row.subject) || !nonEmpty(row.name)
      || !Number.isFinite(row.max_marks) || row.max_marks <= 0 || row.max_marks > 1000
      || !states.has(row.state)
      || !(row.published_at == null || (typeof row.published_at === "string" && Number.isFinite(Date.parse(row.published_at))))) fail();
    return { code: row.code, year: yearOrNull(row.year), class: row.class, section: row.section,
      subject: row.subject, name: row.name, max_marks: row.max_marks, state: row.state, published_at: row.published_at ?? null };
  });
  return { assessments, next_cursor: out.next_cursor ?? null };
}

export function assessmentYearMatches(assessment, detail) {
  return Boolean(nonEmpty(assessment?.year) && nonEmpty(detail?.year)
    && assessment.year.trim() === detail.year.trim());
}

export function parseAssessmentCreateReceipt(out, expected) {
  if (!out || typeof out !== "object"
    || !/^ASM-[A-Z2-7]{6}$/.test(out.code || "")
    || out.year !== expected.year || out.class !== expected.class || out.section !== expected.section
    || out.subject !== expected.subject || out.name !== expected.name
    || !sameNumber(out.max_marks, expected.max_marks) || out.state !== "draft") fail();
  return { code: out.code, year: out.year, class: out.class, section: out.section,
    subject: out.subject, name: out.name, max_marks: Number(out.max_marks), state: out.state };
}

export function parseResultsTransitionReceipt(out, code, state) {
  if (!out || typeof out !== "object" || out.code !== code || out.state !== state) fail();
  return { code, state };
}

export function parseMarksSnapshot(out, expected) {
  if (!out || typeof out !== "object" || out.code !== expected.code || out.name !== expected.name
    || !sameNumber(out.max_marks, expected.max_marks) || !Array.isArray(out.marks)
    || !(out.year == null || nonEmpty(out.year))) fail();
  const seen = new Set();
  const marks = out.marks.map((mark) => {
    if (!mark || !nonEmpty(mark.admission_no) || !nonEmpty(mark.name) || seen.has(mark.admission_no)
      || !(mark.score === null || validAmount(mark.score, expected.max_marks))) fail();
    seen.add(mark.admission_no);
    if (!Number.isSafeInteger(mark.version) || mark.version < 1) fail();
    return { admission_no: mark.admission_no, name: mark.name, score: mark.score === null ? null : mark.score, version: mark.version };
  });
  if (!states.has(out.state)) fail();
  return { code: out.code, year: yearOrNull(out.year), name: out.name, max_marks: Number(out.max_marks), state: out.state, marks };
}

/** Turn edited active-roster rows into a write containing only actual changes. */
export function changedMarksPayload(roster, edited, saved, maxMarks) {
  if (!Array.isArray(roster) || !edited || typeof edited !== "object" || !saved || typeof saved !== "object") fail();
  const rosterNos = new Set();
  const marks = [];
  for (const student of roster) {
    const no = student?.admission_no;
    if (!nonEmpty(no) || rosterNos.has(no)) fail();
    rosterNos.add(no);
    const draft = edited[no];
    if (!draft || draft.mode === "blank") {
      if (Object.prototype.hasOwnProperty.call(saved, no)) throw new Error(`${no} already has a saved mark. Enter a score or mark the student absent; saved marks cannot be cleared.`);
      continue;
    }
    const score = draft.mode === "absent" ? null : draft.mode === "score" ? Number(draft.value) : NaN;
    if (!(score === null || validAmount(score, maxMarks))) {
      throw new Error(`Enter a score from 0 to ${maxMarks}, or mark ${student.name || no} absent.`);
    }
    const previous = saved[no];
    if (previous && previous.score === score) continue;
    if (previous && score === null && previous.score === null) continue;
    marks.push({ student: no, score });
  }
  if (!marks.length) throw new Error("Change at least one mark before saving. Marks are kept as a version history.");
  return marks;
}

export function parseEnteredMarksReceipt(out, code, submitted, expectedState, maxMarks) {
  if (!out || typeof out !== "object" || out.code !== code || !Number.isSafeInteger(out.saved)
    || !Array.isArray(out.unknown) || !Array.isArray(submitted) || !submitted.length) fail();
  const submittedNos = new Set();
  for (const mark of submitted) {
    if (!mark || !nonEmpty(mark.student) || submittedNos.has(mark.student)
      || !(mark.score === null || validAmount(mark.score, maxMarks))) fail();
    submittedNos.add(mark.student);
  }
  const unknown = new Set();
  for (const no of out.unknown) {
    if (!nonEmpty(no) || !submittedNos.has(no) || unknown.has(no)) fail();
    unknown.add(no);
  }
  if (out.saved < 0 || out.saved + unknown.size !== submittedNos.size || unknown.size !== 0
    || out.saved !== submittedNos.size || out.state !== expectedState) fail();
  return { code, saved: out.saved, unknown: [], state: expectedState };
}

export function marksSnapshotMatches(snapshot, submitted, expectedState) {
  if (!snapshot || snapshot.state !== expectedState) return false;
  const byAdmission = new Map(snapshot.marks.map((mark) => [mark.admission_no, mark.score]));
  return submitted.every((mark) => byAdmission.has(mark.student) && byAdmission.get(mark.student) === mark.score);
}
