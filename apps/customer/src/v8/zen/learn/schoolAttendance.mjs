export const ATTENDANCE_OPTIONS = Object.freeze([
  Object.freeze({ value: "present", label: "Present" }),
  Object.freeze({ value: "absent", label: "Absent" }),
  Object.freeze({ value: "late", label: "Late" }),
  Object.freeze({ value: "excused", label: "Excused" }),
]);

const validStatuses = new Set(ATTENDANCE_OPTIONS.map(({ value }) => value));

const invalid = () => Object.assign(
  new Error("Attendance response is incomplete."),
  { code: "INVALID_RESPONSE" },
);

export function attendanceMarksPayload(marks) {
  if (!marks || typeof marks !== "object" || Array.isArray(marks)) throw invalid();
  const entries = Object.entries(marks);
  if (!entries.length) throw invalid();

  return entries.map(([student, status]) => {
    if (!student || student.trim() !== student || !validStatuses.has(status)) throw invalid();
    return { student, status };
  });
}

export function parseAttendanceReceipt(response, submitted) {
  if (!Array.isArray(submitted) || !submitted.length || !response || typeof response !== "object" || Array.isArray(response)) throw invalid();

  const submittedIds = new Set();
  for (const mark of submitted) {
    if (!mark || typeof mark.student !== "string" || !mark.student || mark.student.trim() !== mark.student || !validStatuses.has(mark.status) || submittedIds.has(mark.student)) {
      throw invalid();
    }
    submittedIds.add(mark.student);
  }

  const { saved, unknown } = response;
  if (!Number.isSafeInteger(saved) || saved < 1 || saved > submitted.length || !Array.isArray(unknown)) throw invalid();
  const unknownIds = new Set();
  for (const student of unknown) {
    if (typeof student !== "string" || !student || student.trim() !== student || !submittedIds.has(student) || unknownIds.has(student)) throw invalid();
    unknownIds.add(student);
  }
  if (saved + unknown.length !== submitted.length) throw invalid();

  return { saved, unknown };
}
